/**
 * Transforme un itinéraire en consignes : départ, virages avec repères,
 * changements d'étage, arrivée. Les textes sont composés par l'interface.
 */
import type { FloorId } from '../../shared/types.ts'
import type { CampusMap } from './campus.ts'
import { distance, type Point } from './geometry.ts'
import type { Route } from './routing.ts'
import type { Place } from './search.ts'

export interface Direction {
  kind: 'start' | 'left' | 'right' | 'elevator' | 'stairs' | 'arrive'
  floor: FloorId
  p: Point
  /** Distance à parcourir après cette consigne, en mètres. */
  distance: number
  toFloor?: FloorId
  goingUp?: boolean
  near?: Place
}

const TURN_ANGLE = (38 * Math.PI) / 180
const MERGE_DISTANCE = 3.5
const LANDMARK_RADIUS = 9

/** Angle signé entre deux directions ; positif vers la droite (y vers le bas). */
function turnAngle(a: Point, b: Point, c: Point): number {
  const u = [b[0] - a[0], b[1] - a[1]]
  const v = [c[0] - b[0], c[1] - b[1]]
  return Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])
}

/**
 * Lieu nommé le plus proche d'un point, pour servir de repère.
 *
 * @param campus Carte.
 * @param floor Étage du point.
 * @param p Position.
 * @param exclude Identifiants à ignorer (départ et arrivée).
 * @returns Lieu à moins de 9 mètres, ou undefined.
 * @example findLandmark(campus, "RDC", [35, -5], new Set())?.code // "B-0226"
 */
export function findLandmark(campus: CampusMap, floor: FloorId, p: Point, exclude: Set<string>): Place | undefined {
  let best: Place | undefined
  let bestScore = LANDMARK_RADIUS
  for (const place of campus.places.values()) {
    if (place.floor !== floor || !place.name || exclude.has(place.id) || place.kind === 'corridor') continue
    const reach = Math.max(0, distance(place.p, p) - (campus.spaces.get(place.id)?.radius ?? 0))
    if (reach < bestScore) {
      best = place
      bestScore = reach
    }
  }
  return best
}

/**
 * Produit la liste des consignes d'un itinéraire.
 *
 * @param campus Carte (pour les repères et le niveau des étages).
 * @param route Itinéraire calculé.
 * @param from Lieu de départ.
 * @param to Lieu d'arrivée.
 * @returns Consignes dans l'ordre, la première étant « start » et la dernière « arrive ».
 * @example buildDirections(campus, route, cafe, piscine).at(-1)?.kind // "arrive"
 */
export function buildDirections(campus: CampusMap, route: Route, from: Place | null, to: Place | null): Direction[] {
  const exclude = new Set([from?.id ?? '', to?.id ?? ''])
  const out: Direction[] = []
  const push = (item: Omit<Direction, 'distance'>) => out.push({ ...item, distance: 0 })
  const walk = (meters: number) => {
    const last = out.at(-1)
    if (last) last.distance += meters
  }
  route.parts.forEach((part, index) => {
    if (part.type !== 'walk') {
      const level = (id: FloorId) => campus.floors.get(id)!.level
      push({ kind: part.type, floor: part.from, p: part.start, toFloor: part.to, goingUp: level(part.to) > level(part.from) })
      return
    }
    const { points, floor } = part
    if (index === 0) push({ kind: 'start', floor, p: points[0] })
    for (let i = 1; i < points.length; i++) {
      walk(distance(points[i - 1], points[i]))
      if (i === points.length - 1) break
      let angle = turnAngle(points[i - 1], points[i], points[i + 1])
      const corner = points[i]
      // plusieurs petits virages rapprochés comptent pour un seul
      while (i + 2 < points.length && distance(points[i], points[i + 1]) < MERGE_DISTANCE) {
        walk(distance(points[i], points[i + 1]))
        i++
        angle += turnAngle(points[i - 1], points[i], points[i + 1])
      }
      if (Math.abs(angle) >= TURN_ANGLE) push({ kind: angle > 0 ? 'right' : 'left', floor, p: corner, near: findLandmark(campus, floor, corner, exclude) })
    }
    if (index === route.parts.length - 1) push({ kind: 'arrive', floor, p: points.at(-1)! })
  })
  return out
}
