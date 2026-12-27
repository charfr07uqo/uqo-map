/**
 * Géométrie plane : visibilité entre deux points, simplification de tracés et
 * appartenance à un polygone. Coordonnées en mètres, y vers le bas du plan.
 */
import type { Ring } from '../../shared/types.ts'

export type Point = [number, number]

/**
 * Distance entre deux points.
 *
 * @param a Premier point.
 * @param b Second point.
 * @returns Distance en mètres.
 * @example distance([0, 0], [3, 4]) // 5
 */
export function distance(a: Point, b: Point): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1])
}

/**
 * Indique si un point est dans un polygone à trous.
 *
 * @param p Point testé.
 * @param rings Contour puis trous, sous forme aplatie.
 * @returns true si le point est à l'intérieur (règle pair-impair).
 * @example insideRings([1, 1], [[0, 0, 2, 0, 2, 2, 0, 2]]) // true
 */
export function insideRings(p: Point, rings: Ring[]): boolean {
  let inside = false
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const yi = ring[i + 1]
      const yj = ring[j + 1]
      if (yi > p[1] !== yj > p[1] && p[0] < ((ring[j] - ring[i]) * (p[1] - yi)) / (yj - yi) + ring[i]) inside = !inside
    }
  }
  return inside
}

/**
 * Indique si deux segments se touchent ou se croisent.
 *
 * @param a Début du premier segment.
 * @param b Fin du premier segment.
 * @param c Début du second segment.
 * @param d Fin du second segment.
 * @returns true si les segments ont un point commun ; false s'ils sont parallèles.
 * @example crossesSegment([0, 0], [2, 2], [0, 2], [2, 0]) // true
 */
export function crossesSegment(a: Point, b: Point, c: Point, d: Point): boolean {
  const det = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0])
  if (Math.abs(det) < 1e-9) return false
  const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / det
  const u = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / det
  return t >= 0 && t <= 1 && u >= 0 && u <= 1
}

const CELL = 3

/** Grille d'obstacles d'un étage, pour savoir vite si un trajet droit est libre. */
export class ObstacleGrid {
  private readonly cells = new Map<number, number[]>()
  private readonly segments: number[] = []

  constructor(polygons: Ring[][]) {
    for (const polygon of polygons) for (const ring of polygon) this.addRing(ring)
  }

  private addRing(ring: Ring): void {
    for (let i = 0; i < ring.length; i += 2) {
      const j = (i + 2) % ring.length
      const id = this.segments.length
      this.segments.push(ring[i], ring[i + 1], ring[j], ring[j + 1])
      this.visit(ring[i], ring[i + 1], ring[j], ring[j + 1], (key) => {
        const list = this.cells.get(key)
        if (list) list.push(id)
        else this.cells.set(key, [id])
        return false
      })
    }
  }

  /** Parcourt les cases couvertes par la boîte de chaque tronçon d'un segment. */
  private visit(x0: number, y0: number, x1: number, y1: number, use: (key: number) => boolean): boolean {
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / CELL))
    const seen = new Set<number>()
    for (let s = 0; s < steps; s++) {
      const ax = x0 + ((x1 - x0) * s) / steps
      const ay = y0 + ((y1 - y0) * s) / steps
      const bx = x0 + ((x1 - x0) * (s + 1)) / steps
      const by = y0 + ((y1 - y0) * (s + 1)) / steps
      for (let cx = Math.floor(Math.min(ax, bx) / CELL); cx <= Math.floor(Math.max(ax, bx) / CELL); cx++)
        for (let cy = Math.floor(Math.min(ay, by) / CELL); cy <= Math.floor(Math.max(ay, by) / CELL); cy++) {
          const key = (cx + 500) * 1000 + cy + 500
          if (seen.has(key)) continue
          seen.add(key)
          if (use(key)) return true
        }
    }
    return false
  }

  private crosses(a: Point, b: Point): boolean {
    return this.visit(a[0], a[1], b[0], b[1], (key) =>
      (this.cells.get(key) ?? []).some((id) => crossesSegment(a, b, [this.segments[id], this.segments[id + 1]], [this.segments[id + 2], this.segments[id + 3]])),
    )
  }

  /** Vrai si une personne peut marcher droit de a à b en gardant une marge de chaque côté. */
  isClear(a: Point, b: Point, margin: number): boolean {
    const length = distance(a, b)
    if (length < 1e-6) return true
    const nx = (-(b[1] - a[1]) / length) * margin
    const ny = ((b[0] - a[0]) / length) * margin
    return ![-1, 0, 1].some((side) => this.crosses([a[0] + nx * side, a[1] + ny * side], [b[0] + nx * side, b[1] + ny * side]))
  }
}

/**
 * Tend un tracé comme une corde : supprime les points inutiles tant que la
 * ligne droite reste libre d'obstacles.
 *
 * @param points Tracé d'origine.
 * @param grid Obstacles de l'étage.
 * @param margin Marge latérale à conserver, en mètres.
 * @returns Tracé raccourci, mêmes extrémités.
 * @example pullString([[0,0],[1,1],[2,0]], new ObstacleGrid([]), 0.3) // [[0,0],[2,0]]
 */
export function pullString(points: Point[], grid: ObstacleGrid, margin: number): Point[] {
  const out = [points[0]]
  let i = 0
  while (i < points.length - 1) {
    let next = i + 1
    let misses = 0
    for (let j = i + 2; j < points.length && misses < 12; j++) {
      if (grid.isClear(points[i], points[j], margin)) {
        next = j
        misses = 0
      } else misses++
    }
    out.push(points[next])
    i = next
  }
  return out
}

/**
 * Longueur d'un tracé.
 *
 * @param points Sommets successifs.
 * @returns Longueur totale en mètres.
 * @example pathLength([[0,0],[3,4],[3,5]]) // 6
 */
export function pathLength(points: Point[]): number {
  let total = 0
  for (let i = 1; i < points.length; i++) total += distance(points[i - 1], points[i])
  return total
}

/**
 * Densifie un tracé pour que deux sommets voisins soient toujours proches.
 *
 * @param points Tracé d'origine.
 * @param step Écart maximal voulu, en mètres.
 * @returns Tracé passant par les mêmes points.
 * @example densify([[0,0],[2,0]], 1) // [[0,0],[1,0],[2,0]]
 */
export function densify(points: Point[], step: number): Point[] {
  const out: Point[] = [points[0]]
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]]
    const n = Math.max(1, Math.ceil(distance(a, b) / step))
    for (let s = 1; s <= n; s++) out.push([a[0] + ((b[0] - a[0]) * s) / n, a[1] + ((b[1] - a[1]) * s) / n])
  }
  return out
}
