/**
 * Calcul d'itinéraires dans le pavillon : plus court chemin sur le graphe de
 * circulation, en tenant compte des escaliers, des ascenseurs et du mode sans
 * marches, puis lissage du tracé étage par étage.
 */
import type { Building, FloorId } from '../../shared/types.ts'
import { ObstacleGrid, densify, distance, pathLength, pullString, type Point } from './geometry.ts'
import { MinHeap } from './heap.ts'

export interface RouteLeg {
  type: 'walk'
  floor: FloorId
  points: Point[]
  length: number
}

export interface RouteLift {
  type: 'elevator' | 'stairs'
  connector: string
  from: FloorId
  to: FloorId
  start: Point
  end: Point
}

export interface Route {
  parts: (RouteLeg | RouteLift)[]
  /** Distance de marche, en mètres. */
  length: number
  /** Durée estimée, en secondes. */
  duration: number
  /** Nœud atteint (utile quand plusieurs destinations étaient possibles). */
  target: number
  usesStairs: boolean
  usesSteps: boolean
  goesOutside: boolean
  /** Vrai si aucun trajet ouvert à tous n'existe : celui-ci passe par une zone à accès restreint. */
  usesRestricted: boolean
}

interface Edge {
  to: number
  cost: number
  kind: number
  connector?: string
  restricted: boolean
}

const WALK_SPEED = 1.2
const EDGE_ROOM = 1
const EDGE_STEPS = 2
const EDGE_OUTSIDE = 3
const EDGE_LIFT = 4
/** Pénalité (en mètres équivalents) par étage franchi à pied. */
const STAIRS_COST = 16
/** Attente de l'ascenseur, puis coût par étage. */
const ELEVATOR_WAIT = 45
const ELEVATOR_COST = 6
/** Traverser un local (classe, bureau) n'est acceptable qu'en dernier recours. */
const ROOM_FACTOR = 4
const OUTSIDE_FACTOR = 2
/** Quand une zone restreinte est inévitable, en traverser le moins possible. */
const RESTRICTED_FACTOR = 20

/** Calculateur d'itinéraires ; se construit une fois par bâtiment. */
export class Router {
  private readonly building: Building
  private readonly adjacency: Edge[][]
  private readonly hasRestricted: boolean
  private readonly grids = new Map<string, ObstacleGrid>()

  constructor(building: Building) {
    this.building = building
    const { nodes, edges } = building.nav
    this.adjacency = nodes.map(() => [])
    this.hasRestricted = Boolean(building.nav.restricted?.length || building.connectors.some((item) => item.stops.some((stop) => stop.restricted)))
    const link = (a: number, b: number, edge: Omit<Edge, 'to'>) => {
      this.adjacency[a].push({ to: b, ...edge })
      this.adjacency[b].push({ to: a, ...edge })
    }
    const closed = new Set(building.nav.restricted)
    edges.forEach(([a, b, kind], index) => {
      const length = distance(this.point(a), this.point(b))
      const factor = kind === EDGE_ROOM ? ROOM_FACTOR : kind === EDGE_OUTSIDE ? OUTSIDE_FACTOR : 1
      link(a, b, { kind, cost: length * factor, restricted: closed.has(index) })
    })
    for (const connector of building.connectors) {
      connector.stops.forEach((a, i) =>
        connector.stops.slice(i + 1).forEach((b, j) => {
          const levels = j + 1
          const restricted = Boolean(a.restricted || b.restricted)
          if (connector.kind === 'elevator') link(a.node, b.node, { kind: EDGE_LIFT, cost: ELEVATOR_WAIT + ELEVATOR_COST * levels, connector: connector.id, restricted })
          else if (levels === 1) link(a.node, b.node, { kind: EDGE_LIFT, cost: STAIRS_COST, connector: connector.id, restricted })
        }),
      )
    }
  }

  private point(node: number): Point {
    const [, x, y] = this.building.nav.nodes[node]
    return [x, y]
  }

  private grid(level: number, stepFree: boolean): ObstacleGrid {
    const key = `${level}${stepFree}`
    let grid = this.grids.get(key)
    if (!grid) {
      const floor = this.building.floors[level]
      grid = new ObstacleGrid(stepFree ? [...floor.walls, ...floor.steps.map((ring) => [ring])] : floor.walls)
      this.grids.set(key, grid)
    }
    return grid
  }

  /**
   * Trouve le meilleur trajet vers la plus proche des destinations. Les zones à
   * accès restreint ne servent que si aucun trajet ouvert à tous n'existe.
   *
   * @param from Nœud de départ.
   * @param targets Nœuds d'arrivée possibles.
   * @param stepFree Vrai pour n'emprunter ni marches ni escaliers.
   * @returns Itinéraire, ou null si aucune destination n'est atteignable.
   */
  find(from: number, targets: number[], stepFree = false): Route | null {
    return this.search(from, targets, stepFree, false) ?? (this.hasRestricted ? this.search(from, targets, stepFree, true) : null)
  }

  private search(from: number, targets: number[], stepFree: boolean, everywhere: boolean): Route | null {
    const goals = new Set(targets)
    const cost = new Float64Array(this.adjacency.length).fill(Infinity)
    const previous: ({ node: number; edge: Edge } | undefined)[] = []
    const stairs = new Set(this.building.connectors.filter((item) => item.kind === 'stairs').map((item) => item.id))
    const heap = new MinHeap()
    cost[from] = 0
    heap.push(0, from)
    let end = -1
    while (heap.size) {
      const [value, node] = heap.pop()
      if (value > cost[node]) continue
      if (goals.has(node)) {
        end = node
        break
      }
      for (const edge of this.adjacency[node]) {
        if (stepFree && (edge.kind === EDGE_STEPS || (edge.connector && stairs.has(edge.connector)))) continue
        if (edge.restricted && !everywhere) continue
        const next = value + edge.cost * (edge.restricted ? RESTRICTED_FACTOR : 1)
        if (next < cost[edge.to]) {
          cost[edge.to] = next
          previous[edge.to] = { node, edge }
          heap.push(next, edge.to)
        }
      }
    }
    if (end < 0) return null
    const hops: { node: number; edge: Edge }[] = []
    for (let node = end; node !== from; ) {
      const step = previous[node]!
      hops.unshift(step)
      node = step.node
    }
    return this.assemble(from, end, hops, stairs, stepFree)
  }

  /** Transforme la suite d'arêtes en tronçons par étage. */
  private assemble(from: number, end: number, hops: { node: number; edge: Edge }[], stairs: Set<string>, stepFree: boolean): Route {
    const parts: Route['parts'] = []
    let points: Point[] = [this.point(from)]
    let level = this.building.nav.nodes[from][0]
    const floorId = (index: number) => this.building.floors[index].id
    const flush = () => {
      const smooth = points.length > 2 ? pullString(densify(points, 1.2), this.grid(level, stepFree), 0.32) : points
      parts.push({ type: 'walk', floor: floorId(level), points: smooth, length: pathLength(smooth) })
    }
    for (const { node, edge } of hops) {
      if (edge.connector) {
        flush()
        const next = this.building.nav.nodes[edge.to][0]
        const type = stairs.has(edge.connector) ? 'stairs' : 'elevator'
        const last = parts.at(-2)
        const walked = parts.at(-1) as RouteLeg
        // plusieurs étages dans le même escalier : un seul tronçon
        if (type === 'stairs' && last?.type === 'stairs' && last.connector === edge.connector && walked.length < 0.1) {
          parts.pop()
          last.to = floorId(next)
          last.end = this.point(edge.to)
        } else {
          parts.push({ type, connector: edge.connector, from: floorId(level), to: floorId(next), start: this.point(node), end: this.point(edge.to) })
        }
        level = next
        points = [this.point(edge.to)]
      } else points.push(this.point(edge.to))
    }
    flush()
    const length = parts.reduce((sum, part) => sum + (part.type === 'walk' ? part.length : 0), 0)
    const levels = (id: FloorId) => this.building.floors.findIndex((floor) => floor.id === id)
    const vertical = parts.reduce((sum, part) => {
      if (part.type === 'walk') return sum
      const count = Math.abs(levels(part.from) - levels(part.to))
      return sum + (part.type === 'stairs' ? 18 * count : 35 + 5 * count)
    }, 0)
    return {
      parts,
      length,
      duration: length / WALK_SPEED + vertical,
      target: end,
      usesStairs: parts.some((part) => part.type === 'stairs'),
      usesSteps: hops.some((hop) => hop.edge.kind === EDGE_STEPS),
      goesOutside: hops.some((hop) => hop.edge.kind === EDGE_OUTSIDE),
      usesRestricted: hops.some((hop) => hop.edge.restricted),
    }
  }
}
