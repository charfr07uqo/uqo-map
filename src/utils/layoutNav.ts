/**
 * Répare le réseau de circulation d'un étage après une modification du plan :
 * coupe les trajets qui traversent un nouveau mur, cherche un contournement,
 * puis relie les portes et les locaux ajoutés ou déplacés.
 */
import type { Building, Door, FloorId, FloorLayout, Space } from '../../shared/types.ts'
import { distance, insideRings, ObstacleGrid, pullString, type Point } from './geometry.ts'
import { MinHeap } from './heap.ts'
import { doorSides } from './layout.ts'
import type { Area } from './shapes.ts'

const STEP = 0.25
const MARGIN = 0.12
const WALK = 0
const ROOM = 1
const OUTSIDE = 3

interface Found {
  node: number
  /** Tracé du départ au nœud, extrémités comprises. */
  path: Point[]
}

/** Exploration d'un étage case par case, à partir d'un point. */
class Walker {
  private readonly grid: ObstacleGrid
  private readonly spaces: { space: Space; box: [number, number, number, number] }[]
  private readonly nodes = new Map<string, number[]>()
  private readonly points: Building['nav']['nodes']
  private readonly owner = new Map<string, Space | null>()

  constructor(grid: ObstacleGrid, spaces: Space[], points: Building['nav']['nodes']) {
    this.grid = grid
    this.points = points
    this.spaces = spaces.map((space) => {
      const xs = space.rings[0].filter((_, i) => i % 2 === 0)
      const ys = space.rings[0].filter((_, i) => i % 2 === 1)
      return { space, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }
    })
  }

  addNode(node: number): void {
    const key = this.key(this.points[node][1], this.points[node][2])
    this.nodes.set(key, [...(this.nodes.get(key) ?? []), node])
  }

  spaceAt(p: Point): Space | null {
    return this.spaces.find(({ box, space }) => p[0] > box[0] && p[0] < box[2] && p[1] > box[1] && p[1] < box[3] && insideRings(p, space.rings))?.space ?? null
  }

  private key(x: number, y: number): string {
    return `${Math.round(x / STEP)},${Math.round(y / STEP)}`
  }

  private cellSpace(key: string, p: Point): Space | null {
    let space = this.owner.get(key)
    if (space === undefined) this.owner.set(key, (space = this.spaceAt(p)))
    return space
  }

  /**
   * Nœuds les plus proches à pied.
   *
   * @param from Point de départ.
   * @param options Nombre de nœuds voulus, portée, espaces permis (les seuils le sont toujours), nœuds acceptés.
   */
  reach(from: Point, { count, range, spaces, accept }: { count: number; range: number; spaces: (space: Space) => boolean; accept: (node: number) => boolean }): Found[] {
    const found: Found[] = []
    const cost = new Map<string, number>()
    const parent = new Map<string, string>()
    const place = new Map<string, Point>()
    const ids: string[] = []
    const heap = new MinHeap()
    const done = new Set<string>()
    const seen = new Set<number>()
    const push = (cx: number, cy: number, value: number, previous: string | null, origin: Point) => {
      const p: Point = [cx * STEP, cy * STEP]
      const key = `${cx},${cy}`
      if (value > range || value >= (cost.get(key) ?? Infinity)) return
      const space = this.cellSpace(key, p)
      if ((space && !spaces(space)) || !this.grid.isClear(origin, p, previous === null ? 0 : MARGIN)) return
      cost.set(key, value)
      place.set(key, p)
      if (previous) parent.set(key, previous)
      ids.push(key)
      heap.push(value, ids.length - 1)
    }
    const [sx, sy] = [Math.round(from[0] / STEP), Math.round(from[1] / STEP)]
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) push(sx + dx, sy + dy, distance(from, [(sx + dx) * STEP, (sy + dy) * STEP]), null, from)
    while (heap.size && found.length < count) {
      const [value, index] = heap.pop()
      const key = ids[index]
      if (done.has(key) || value > cost.get(key)!) continue
      done.add(key)
      const p = place.get(key)!
      const [cx, cy] = key.split(',').map(Number)
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++) {
          for (const node of this.nodes.get(`${cx + dx},${cy + dy}`) ?? []) {
            const q: Point = [this.points[node][1], this.points[node][2]]
            if (seen.has(node) || !accept(node) || !this.grid.isClear(p, q, 0)) continue
            seen.add(node)
            const path = [q]
            for (let at: string | undefined = key; at; at = parent.get(at)) path.push(place.get(at)!)
            path.push(from)
            found.push({ node, path: pullString(path.reverse(), this.grid, 0.25) })
          }
          if (dx || dy) push(cx + dx, cy + dy, value + STEP * Math.hypot(dx, dy), key, p)
        }
    }
    return found.slice(0, count)
  }
}

/** Boîte englobante d'une zone, élargie d'un mètre. */
function bounds(area: Area): (p: Point) => boolean {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const path of area)
    for (const { x, y } of path) {
      x0 = Math.min(x0, x)
      y0 = Math.min(y0, y)
      x1 = Math.max(x1, x)
      y1 = Math.max(y1, y)
    }
  const unit = 10_000
  return ([x, y]) => x * unit > x0 - unit && x * unit < x1 + unit && y * unit > y0 - unit && y * unit < y1 + unit
}

/**
 * Met à jour le graphe de circulation d'un étage modifié.
 *
 * @param base Bâtiment tiré des plans.
 * @param next Bâtiment avec les nouveaux murs et espaces.
 * @param id Étage modifié.
 * @param layout Modifications de l'étage.
 * @param zone Surface touchée.
 * @returns Bâtiment au graphe réparé ; chaque espace a un nœud valable.
 */
export function repairNavigation(base: Building, next: Building, id: FloorId, layout: FloorLayout, zone: Area): Building {
  const level = base.floors.findIndex((floor) => floor.id === id)
  const nodes = [...next.nav.nodes]
  const oldWalls = new ObstacleGrid(base.floors[level].walls)
  const newWalls = new ObstacleGrid(next.floors[level].walls)
  const own = next.spaces.filter((space) => space.floor === id)
  const walker = new Walker(newWalls, own, nodes)
  const near = bounds(zone)
  const at = (node: number): Point => [nodes[node][1], nodes[node][2]]
  const buried = (p: Point) => near(p) && next.floors[level].walls.some((rings) => insideRings(p, rings)) && !base.floors[level].walls.some((rings) => insideRings(p, rings))

  // trajets coupés par un nouveau mur
  const edges: Building['nav']['edges'] = []
  const broken: Building['nav']['edges'] = []
  for (const edge of next.nav.edges) {
    const [a, b, kind] = edge
    const local = nodes[a][0] === level && nodes[b][0] === level && kind !== OUTSIDE && (near(at(a)) || near(at(b)))
    if (local && !newWalls.isClear(at(a), at(b), 0) && oldWalls.isClear(at(a), at(b), 0)) broken.push(edge)
    else edges.push(edge)
  }
  const dead = new Set<number>()
  nodes.forEach((node, index) => {
    if (node[0] !== level) return
    if (buried(at(index))) dead.add(index)
    else walker.addNode(index)
  })

  const addNode = (p: Point): number => {
    nodes.push([level, Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100])
    return nodes.length - 1
  }
  const link = (from: number, { node, path }: Found, kind: number) => {
    let previous = from
    for (const p of path.slice(1, -1)) {
      const step = addNode(p)
      edges.push([previous, step, kind])
      previous = step
    }
    edges.push([previous, node, kind])
  }

  const live = (node: number) => !dead.has(node)
  for (const [a, b, kind] of broken) {
    if (dead.has(a) || dead.has(b)) continue
    const ends = [walker.spaceAt(at(a))?.id, walker.spaceAt(at(b))?.id]
    const range = distance(at(a), at(b)) * 2.5 + 4
    const [way] = walker.reach(at(a), { count: 1, range, accept: (node) => node === b, spaces: (space) => space.kind === 'corridor' || ends.includes(space.id) })
    if (way) link(a, way, kind)
  }

  // nœud de chaque espace redessiné, ajouté ou redevenu accessible
  const moved: Space[] = []
  const spaces = next.spaces.map((space) => {
    if (space.floor !== id || space.kind === 'elevator' || space.kind === 'stair') return space
    const changed = layout.spaces[space.id]
    const lost = space.node < 0 || dead.has(space.node) || (changed && !insideRings(at(space.node), space.rings))
    if (!lost) return space
    const fixed = { ...space, node: addNode(space.center) }
    moved.push(fixed)
    return fixed
  })
  moved.forEach((space) => walker.addNode(space.node))
  const inner = (space: Space | null) => (space?.kind === 'corridor' ? WALK : ROOM)

  const doors: { door: Door; node: number }[] = layout.addedDoors.map((door) => ({ door, node: addNode([(door[0] + door[2]) / 2, (door[1] + door[3]) / 2]) }))
  for (const { door, node } of doors) {
    for (const { space } of doorSides(door, own)) {
      if (!space) continue
      const ways = walker.reach(at(node), { count: 2, range: 40, accept: (other) => live(other) && walker.spaceAt(at(other))?.id === space.id, spaces: (item) => item.id === space.id })
      ways.forEach((way) => link(node, way, inner(space)))
    }
  }
  doors.forEach(({ node }) => walker.addNode(node))
  for (const space of moved) {
    const ways = walker.reach(space.center, { count: 8, range: 60, accept: (node) => node !== space.node && live(node), spaces: (item) => item.id === space.id })
    ways.forEach((way) => link(space.node, way, inner(space)))
  }

  // toilettes : le pictogramme suit la nature du local
  const kindBefore = new Map(base.spaces.map((space) => [space.id, space.kind]))
  const current = new Map(spaces.map((space) => [space.id, space]))
  const amenities = next.amenities.filter((item) => {
    if (item.floor !== id || item.kind !== 'washroom') return true
    const owner = base.spaces.find((space) => space.floor === id && space.kind === 'washroom' && (space.node === item.node || insideRings(item.p, space.rings)))
    return !owner || current.get(owner.id)?.kind === 'washroom'
  })
  for (const space of spaces)
    if (space.floor === id && space.kind === 'washroom' && layout.spaces[space.id] && kindBefore.get(space.id) !== 'washroom') amenities.push({ kind: 'washroom', floor: id, p: space.center, node: space.node })
  // un pictogramme rattaché à un nœud disparu suit son local
  const relinked = amenities.map((item) => {
    if (item.floor !== id || !dead.has(item.node)) return item
    const owner = spaces.find((space) => space.floor === id && insideRings(item.p, space.rings))
    return owner ? { ...item, node: owner.node } : item
  })
  return { ...next, spaces, amenities: relinked, nav: { nodes, edges } }
}

/**
 * Espaces qu'aucun trajet ne relie au reste du bâtiment.
 *
 * @param building Bâtiment vérifié.
 * @returns Identifiants des espaces isolés.
 */
export function isolatedSpaces(building: Building): Set<string> {
  const parent = building.nav.nodes.map((_, i) => i)
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }
  for (const [a, b] of building.nav.edges) parent[find(a)] = find(b)
  for (const { stops } of building.connectors) for (const stop of stops.slice(1)) parent[find(stop.node)] = find(stops[0].node)
  const sizes = new Map<number, number>()
  for (let i = 0; i < parent.length; i++) sizes.set(find(i), (sizes.get(find(i)) ?? 0) + 1)
  const main = [...sizes].reduce((best, item) => (item[1] > best[1] ? item : best))[0]
  return new Set(building.spaces.filter((space) => find(space.node) !== main).map((space) => space.id))
}
