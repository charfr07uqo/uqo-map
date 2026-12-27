/**
 * Opérations sur les surfaces du plan (union, différence, épaississement),
 * appuyées sur Clipper2, et point d'étiquette d'un local. Mètres en entrée et
 * en sortie ; les calculs se font en entiers, au dixième de millimètre.
 */
import { areaPaths, ClipType, booleanOpWithPolyTree, difference, EndType, FillRule, inflatePaths, intersect, JoinType, PolyPath64, PolyTree64, union, type Path64, type Paths64 } from 'clipper2-ts'
import type { Ring } from '../../shared/types.ts'
import { insideRings, type Point } from './geometry.ts'

const SCALE = 10_000

/** Surface quelconque : contours dans un sens, trous dans l'autre. */
export type Area = Paths64

const signedArea = (ring: Ring): number => {
  let total = 0
  for (let i = 0; i < ring.length; i += 2) {
    const j = (i + 2) % ring.length
    total += ring[i] * ring[j + 1] - ring[j] * ring[i + 1]
  }
  return total / 2
}

const toPath = (ring: Ring, positive: boolean): Path64 => {
  const path: Path64 = []
  for (let i = 0; i < ring.length; i += 2) path.push({ x: Math.round(ring[i] * SCALE), y: Math.round(ring[i + 1] * SCALE) })
  return signedArea(ring) > 0 === positive ? path : path.reverse()
}

/**
 * Convertit un polygone (contour puis trous) en surface.
 *
 * @param rings Contour, puis trous éventuels.
 * @returns Surface prête pour les opérations de ce module.
 * @example areaOf(toArea([[0, 0, 2, 0, 2, 1, 0, 1]])) // 2
 */
export const toArea = (rings: Ring[]): Area => rings.map((ring, i) => toPath(ring, i === 0))

/**
 * Réunit plusieurs surfaces, qui peuvent se chevaucher.
 *
 * @param areas Surfaces à réunir.
 * @returns Surface totale.
 * @example areaOf(unite(toArea([[0,0,2,0,2,1,0,1]]), toArea([[1,0,3,0,3,1,1,1]]))) // 3
 */
export const unite = (...areas: Area[]): Area => union(areas.flat(), FillRule.NonZero)

/**
 * Retire une surface d'une autre.
 *
 * @param from Surface de départ.
 * @param cut Surface retirée.
 * @returns Ce qui reste.
 * @example areaOf(subtract(toArea([[0,0,2,0,2,1,0,1]]), toArea([[1,0,3,0,3,1,1,1]]))) // 1
 */
export const subtract = (from: Area, cut: Area): Area => difference(from, cut, FillRule.NonZero)

/**
 * Partie commune à deux surfaces.
 *
 * @param a Première surface.
 * @param b Seconde surface.
 * @returns Intersection.
 * @example areaOf(common(toArea([[0,0,2,0,2,1,0,1]]), toArea([[1,0,3,0,3,1,1,1]]))) // 1
 */
export const common = (a: Area, b: Area): Area => intersect(a, b, FillRule.NonZero)

/**
 * Agrandit (ou rétrécit) une surface en gardant ses angles vifs.
 *
 * @param area Surface de départ.
 * @param by Distance en mètres ; négative pour rétrécir.
 * @returns Nouvelle surface.
 * @example areaOf(grow(toArea([[0,0,1,0,1,1,0,1]]), 0.5)) // 4
 */
export const grow = (area: Area, by: number): Area => inflatePaths(area, by * SCALE, JoinType.Miter, EndType.Polygon, 2.5)

/**
 * Superficie d'une surface, trous déduits.
 *
 * @param area Surface mesurée.
 * @returns Mètres carrés.
 * @example areaOf(toArea([[0,0,2,0,2,1,0,1]])) // 2
 */
export const areaOf = (area: Area): number => Math.abs(areaPaths(area)) / SCALE ** 2

const round = (value: number): number => Math.round(value / (SCALE / 1000)) / 1000

/**
 * Sépare une surface en polygones simples, chacun avec ses trous.
 *
 * @param area Surface à découper.
 * @param smallest Superficie minimale conservée, en mètres carrés.
 * @returns Polygones, du plus grand au plus petit.
 * @example toPolygons(toArea([[0,0,2,0,2,1,0,1]])).length // 1
 */
export function toPolygons(area: Area, smallest = 0): Ring[][] {
  const tree = new PolyTree64()
  booleanOpWithPolyTree(ClipType.Union, area, null, tree, FillRule.NonZero)
  const found: Ring[][] = []
  const ringOf = (node: PolyPath64): Ring => (node.poly ?? []).flatMap((p) => [round(p.x), round(p.y)])
  const visit = (parent: PolyPath64) => {
    for (let i = 0; i < parent.count; i++) {
      const outer = parent.child(i)
      const rings = [ringOf(outer)]
      for (let j = 0; j < outer.count; j++) {
        rings.push(ringOf(outer.child(j)))
        visit(outer.child(j))
      }
      if (rings[0].length >= 6) found.push(rings)
    }
  }
  visit(tree)
  return found
    .map((rings) => ({ rings, size: ringsArea(rings) }))
    .filter((item) => item.size >= smallest)
    .sort((a, b) => b.size - a.size)
    .map((item) => item.rings)
}

/**
 * Superficie d'un polygone.
 *
 * @param rings Contour, puis trous.
 * @returns Mètres carrés.
 * @example ringsArea([[0, 0, 2, 0, 2, 1, 0, 1]]) // 2
 */
export const ringsArea = (rings: Ring[]): number => rings.reduce((sum, ring, i) => sum + (i ? -1 : 1) * Math.abs(signedArea(ring)), 0)

/**
 * Rectangle autour d'un segment, coupé net à ses extrémités.
 *
 * @param a Début du segment.
 * @param b Fin du segment.
 * @param before Débord du côté gauche (normale négative), en mètres.
 * @param after Débord de l'autre côté.
 * @returns Surface du rectangle ; vide si le segment est nul.
 * @example areaOf(band([0, 0], [2, 0], 0.5, 0.5)) // 2
 */
export function band(a: Point, b: Point, before: number, after: number): Area {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1])
  if (length < 1e-6) return []
  const nx = -(b[1] - a[1]) / length
  const ny = (b[0] - a[0]) / length
  return toArea([[a[0] - nx * before, a[1] - ny * before, b[0] - nx * before, b[1] - ny * before, b[0] + nx * after, b[1] + ny * after, a[0] + nx * after, a[1] + ny * after]])
}

/** Distance d'un point au bord d'un polygone, négative à l'extérieur. */
function depth(p: Point, rings: Ring[]): number {
  let best = Infinity
  for (const ring of rings)
    for (let i = 0; i < ring.length; i += 2) {
      const j = (i + 2) % ring.length
      const [ax, ay, dx, dy] = [ring[i], ring[i + 1], ring[j] - ring[i], ring[j + 1] - ring[i + 1]]
      const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (dx * dx + dy * dy || 1)))
      best = Math.min(best, Math.hypot(p[0] - ax - dx * t, p[1] - ay - dy * t))
    }
  return insideRings(p, rings) ? best : -best
}

/**
 * Centre du plus grand cercle tenant dans un local : c'est là que va l'étiquette.
 *
 * @param rings Contour, puis trous.
 * @returns Centre et rayon, en mètres.
 * @example labelPoint([[0, 0, 4, 0, 4, 2, 0, 2]]).radius // 1
 */
export function labelPoint(rings: Ring[]): { center: Point; radius: number } {
  const xs = rings[0].filter((_, i) => i % 2 === 0)
  const ys = rings[0].filter((_, i) => i % 2 === 1)
  const [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
  let center: Point = [(x0 + x1) / 2, (y0 + y1) / 2]
  let radius = depth(center, rings)
  // recherche par quadrillages de plus en plus fins autour du meilleur point
  let step = Math.max(x1 - x0, y1 - y0) / 16
  const scan = (cx0: number, cy0: number, cx1: number, cy1: number) => {
    for (let x = cx0; x <= cx1; x += step)
      for (let y = cy0; y <= cy1; y += step) {
        const d = depth([x, y], rings)
        if (d > radius + 1e-3) {
          radius = d
          center = [x, y]
        }
      }
  }
  scan(x0 + step / 2, y0 + step / 2, x1, y1)
  while (step > 0.05) {
    const reach = step
    step /= 3
    scan(center[0] - reach, center[1] - reach, center[0] + reach, center[1] + reach)
  }
  return { center: [Math.round(center[0] * 100) / 100, Math.round(center[1] * 100) / 100], radius: Math.round(radius * 100) / 100 }
}
