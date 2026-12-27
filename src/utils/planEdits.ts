/**
 * Opérations de l'éditeur de plan. Chacune reçoit le plan d'un étage et en
 * renvoie un nouveau, ce qui rend l'annulation immédiate. Deux règles valent
 * partout : deux locaux ne se chevauchent jamais, et un local gardé reste
 * d'un seul tenant.
 */
import { isSimpleRing } from '../../shared/shape.ts'
import { doorKey, type Building, type Door, type FloorId, type FloorLayout, type Ring, type SectorId, type Space, type SpaceKind, type SpaceShape } from '../../shared/types.ts'
import { distance, insideRings, type Point } from './geometry.ts'
import { doorSides, layoutSpaces, PARTITION } from './layout.ts'
import { areaOf, band, common, grow, ringsArea, subtract, toArea, toPolygons, unite, type Area } from './shapes.ts'

/** Opération impossible ; le message est un code traduit par l'interface. */
export class EditError extends Error {}

/** Plan en cours de modification. */
export interface Plan {
  building: Building
  floor: FloorId
  layout: FloorLayout
}

/** Épaisseur maximale d'un mur que deux locaux partagent. */
const SHARED_WALL = 0.6
const SMALLEST_ROOM = 0.3

/** Escaliers et ascenseurs relient les étages : on les ajuste sans pouvoir les retirer. */
export const isFixed = (space: Space): boolean => space.kind === 'stair' || space.kind === 'elevator'

export const vertex = (ring: Ring, i: number): Point => {
  const n = ring.length / 2
  const at = (((i % n) + n) % n) * 2
  return [ring[at], ring[at + 1]]
}

/** Sommets d'un anneau. */
export const cornersOf = (ring: Ring): Point[] => Array.from({ length: ring.length / 2 }, (_, i) => vertex(ring, i))

/** Portes de l'étage après modification. */
export function planDoors({ building, floor, layout }: Plan): Door[] {
  const gone = new Set(layout.removedDoors)
  return [...building.floors.find((item) => item.id === floor)!.doors.filter((door) => !gone.has(doorKey(door))), ...layout.addedDoors]
}

const planSpaces = ({ building, floor, layout }: Plan): Space[] => layoutSpaces(building, floor, layout)

function findSpace(spaces: Space[], id: string): Space {
  const space = spaces.find((item) => item.id === id)
  if (!space) throw new EditError('space_unknown')
  return space
}

const shapeOf = (space: Space, plan: Plan): SpaceShape => {
  const shape: SpaceShape = { rings: space.rings, kind: space.kind, sector: space.sector }
  const code = plan.layout.spaces[space.id]?.code
  return code ? { ...shape, code } : shape
}

/** Enregistre une forme ; un local revenu à l'identique ne compte plus comme modifié. */
function put(plan: Plan, id: string, shape: SpaceShape): Plan {
  if (!shape.rings.every(isSimpleRing)) throw new EditError('shape_invalid')
  const spaces = { ...plan.layout.spaces, [id]: shape }
  const original = plan.building.spaces.find((space) => space.id === id)
  if (original && original.kind === shape.kind && original.sector === shape.sector && JSON.stringify(original.rings) === JSON.stringify(shape.rings)) delete spaces[id]
  return { ...plan, layout: { ...plan.layout, spaces, removed: plan.layout.removed.filter((item) => item !== id) } }
}

function drop(plan: Plan, id: string): Plan {
  const { [id]: _, ...spaces } = plan.layout.spaces
  const original = plan.building.spaces.some((space) => space.id === id)
  return { ...plan, layout: { ...plan.layout, spaces, removed: original ? [...plan.layout.removed, id] : plan.layout.removed, restrictedSpaces: plan.layout.restrictedSpaces.filter((item) => item !== id) } }
}

function newId({ floor, layout }: Plan): string {
  const used = Object.keys(layout.spaces).map((id) => Number(/:n(\d+)$/.exec(id)?.[1] ?? 0))
  return `${floor}:n${Math.max(0, ...used) + 1}`
}

function segments(rings: Ring[]): [Point, Point][] {
  return rings.flatMap((ring) => Array.from({ length: ring.length / 2 }, (_, i): [Point, Point] => [vertex(ring, i), vertex(ring, i + 1)]))
}

function toSegment(p: Point, [a, b]: [Point, Point]): { d: number; t: number; q: Point } {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)))
  const q: Point = [a[0] + dx * t, a[1] + dy * t]
  return { d: distance(p, q), t, q }
}

/** Plus petit écart entre deux polygones disjoints. */
function gapBetween(a: Ring[], b: Ring[]): number {
  const [left, right] = [segments(a), segments(b)]
  let best = Infinity
  for (const s of left) for (const r of right) best = Math.min(best, toSegment(s[0], r).d, toSegment(r[0], s).d)
  return best
}

const boxOf = (ring: Ring): [number, number, number, number] => {
  const xs = ring.filter((_, i) => i % 2 === 0)
  const ys = ring.filter((_, i) => i % 2 === 1)
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}

const closeTo = (a: Ring, b: Ring, margin: number): boolean => {
  const [p, q] = [boxOf(a), boxOf(b)]
  return p[0] < q[2] + margin && q[0] < p[2] + margin && p[1] < q[3] + margin && q[1] < p[3] + margin
}

/**
 * Pose une forme et repousse les voisins qu'elle recouvre.
 * `gaps` donne l'épaisseur de mur à garder avec certains voisins.
 */
function place(plan: Plan, id: string, shape: SpaceShape, before: Ring[] | null, gaps = new Map<string, number>()): Plan {
  if (shape.rings.some((ring) => !isSimpleRing(ring)) || ringsArea(shape.rings) < SMALLEST_ROOM) throw new EditError('shape_invalid')
  const area = toArea(shape.rings)
  let next = put(plan, id, shape)
  for (const other of planSpaces(plan)) {
    if (other.id === id || !closeTo(other.rings[0], shape.rings[0], 1)) continue
    const own = toArea(other.rings)
    const gap = gaps.get(other.id) ?? Math.min(PARTITION, before ? gapBetween(before, other.rings) : PARTITION)
    if (areaOf(common(grow(area, Math.max(0, gap - 0.005)), own)) < 0.004) continue
    const covered = areaOf(common(area, own))
    if (isFixed(other) && covered > 0.05) throw new EditError('covers_stairs')
    const left = toPolygons(grow(grow(subtract(own, gap > 0.001 ? grow(area, gap) : area), -0.02), 0.02), SMALLEST_ROOM)
    if (!left.length) throw new EditError('covers_room')
    const kept = shapeOf(other, next)
    next = put(next, other.id, { ...kept, rings: left[0] })
    // un corridor coupé en deux donne deux corridors
    for (const rings of left.slice(1)) if (ringsArea(rings) > 1) next = put(next, newId(next), { rings, kind: kept.kind, sector: kept.sector })
  }
  return next
}

/** Retire les portes qui ne séparent plus deux espaces après une modification. */
function pruneDoors(before: Plan, after: Plan): Plan {
  const [old, now] = [planSpaces(before), planSpaces(after)]
  const known = new Map(old.map((space) => [space.id, space]))
  const changed = [...old.filter((space) => !now.some((item) => item.id === space.id)), ...now.filter((space) => JSON.stringify(known.get(space.id)?.rings) !== JSON.stringify(space.rings))]
  const kept = new Set(planDoors(before).map(doorKey))
  let next = after
  for (const door of planDoors(after)) {
    if (!kept.has(doorKey(door))) continue
    const p: Point = [(door[0] + door[2]) / 2, (door[1] + door[3]) / 2]
    if (!changed.some((space) => closeTo(space.rings[0], [p[0], p[1], p[0], p[1]], 1))) continue
    const was = doorSides(door, old).map((side) => side.space)
    const is = doorSides(door, now).map((side) => side.space)
    const separated = was[0]?.id !== was[1]?.id
    if (separated && (is[0]?.id === is[1]?.id || (was[0] && was[1] && !(is[0] && is[1])))) next = removeDoor(next, door)
  }
  return next
}

/** Remplace la forme d'un local, en repoussant ses voisins. */
function reshape(plan: Plan, id: string, rings: Ring[], gaps?: Map<string, number>): Plan {
  const space = findSpace(planSpaces(plan), id)
  const tidy = rings.map((ring) => ring.map((v) => Math.round(v * 1000) / 1000))
  return pruneDoors(plan, place(plan, id, { ...shapeOf(space, plan), rings: tidy }, space.rings, gaps))
}

const withRing = (rings: Ring[], at: number, ring: Ring): Ring[] => rings.map((item, i) => (i === at ? ring : item))

/**
 * Déplace un coin.
 *
 * @param plan Plan en cours.
 * @param id Local.
 * @param ring Anneau (0 : contour).
 * @param corner Sommet déplacé.
 * @param to Nouvelle position.
 * @returns Plan modifié.
 */
export function moveCorner(plan: Plan, id: string, ring: number, corner: number, to: Point): Plan {
  const { rings } = findSpace(planSpaces(plan), id)
  const next = [...rings[ring]]
  next[corner * 2] = to[0]
  next[corner * 2 + 1] = to[1]
  return reshape(plan, id, withRing(rings, ring, next))
}

/**
 * Ajoute un coin sur un mur.
 *
 * @param plan Plan en cours.
 * @param id Local.
 * @param ring Anneau touché.
 * @param edge Mur, désigné par son premier sommet.
 * @param at Position du nouveau coin.
 * @returns Plan modifié.
 */
export function addCorner(plan: Plan, id: string, ring: number, edge: number, at: Point): Plan {
  const { rings } = findSpace(planSpaces(plan), id)
  const next = [...rings[ring]]
  next.splice(edge * 2 + 2, 0, at[0], at[1])
  const space = findSpace(planSpaces(plan), id)
  return put(plan, id, { ...shapeOf(space, plan), rings: withRing(rings, ring, next) })
}

/**
 * Retire un coin ; ses voisins sont reliés en ligne droite.
 *
 * @param plan Plan en cours.
 * @param id Local.
 * @param ring Anneau touché.
 * @param corner Sommet retiré.
 * @returns Plan modifié.
 */
export function removeCorner(plan: Plan, id: string, ring: number, corner: number): Plan {
  const { rings } = findSpace(planSpaces(plan), id)
  if (rings[ring].length <= 6) throw new EditError('shape_invalid')
  const next = [...rings[ring]]
  next.splice(corner * 2, 2)
  return reshape(plan, id, withRing(rings, ring, next))
}

/** Mur d'un local, avec sa normale tournée vers l'extérieur du local. */
export function wallOf(rings: Ring[], ring: number, edge: number): { a: Point; b: Point; length: number; normal: Point } {
  const a = vertex(rings[ring], edge)
  const b = vertex(rings[ring], edge + 1)
  const length = distance(a, b) || 1e-9
  let normal: Point = [(b[1] - a[1]) / length, -(b[0] - a[0]) / length]
  const probe: Point = [(a[0] + b[0]) / 2 + normal[0] * 0.01, (a[1] + b[1]) / 2 + normal[1] * 0.01]
  if (insideRings(probe, rings)) normal = [-normal[0], -normal[1]]
  return { a, b, length, normal }
}

/** Contour après glissement d'un mur : les murs voisins s'allongent ou raccourcissent dans leur axe. */
function slide(ring: Ring, edge: number, shift: Point): Ring {
  const n = ring.length / 2
  const [a, b] = [vertex(ring, edge), vertex(ring, edge + 1)]
  const u: Point = [b[0] - a[0], b[1] - a[1]]
  const moveEnd = (end: Point, beyond: Point): Point[] => {
    const moved: Point = [end[0] + shift[0], end[1] + shift[1]]
    const v: Point = [end[0] - beyond[0], end[1] - beyond[1]]
    const det = u[0] * v[1] - u[1] * v[0]
    // mur voisin presque dans le même axe : on crée un décrochement
    if (Math.abs(det) < 0.35 * Math.hypot(...u) * Math.hypot(...v)) return [end, moved]
    const t = (u[0] * (moved[1] - beyond[1]) - u[1] * (moved[0] - beyond[0])) / det
    if (t < 0) throw new EditError('shape_invalid')
    return [[beyond[0] + v[0] * t, beyond[1] + v[1] * t]]
  }
  const first = moveEnd(a, vertex(ring, edge - 1))
  const second = moveEnd(b, vertex(ring, edge + 2)).reverse()
  const out: Point[] = []
  for (let i = 0; i < n; i++) out.push(...(i === edge % n ? first : i === (edge + 1) % n ? second : [vertex(ring, i)]))
  return tidyRing(out.flat())
}

/** Retire les sommets confondus ou alignés. */
export function tidyRing(ring: Ring): Ring {
  const points = cornersOf(ring)
  for (let i = 0; i < points.length && points.length > 3; ) {
    const [a, b, c] = [points[(i + points.length - 1) % points.length], points[i], points[(i + 1) % points.length]]
    const flat = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) < 0.003 * Math.max(distance(a, c), 0.01)
    if (distance(a, b) < 0.005 || flat) {
      points.splice(i, 1)
      i = Math.max(0, i - 1)
    } else i++
  }
  return points.flat()
}

interface Facing {
  space: Space
  gap: number
  /** Partie commune, le long du mur, depuis son premier sommet. */
  from: number
  to: number
}

/** Murs des autres locaux situés juste derrière un mur donné. */
function facingWalls(spaces: Space[], id: string, wall: ReturnType<typeof wallOf>): Facing[] {
  const { a, b, length, normal } = wall
  const u: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
  const found: Facing[] = []
  for (const space of spaces) {
    if (space.id === id || !closeTo(space.rings[0], [...a, ...b], 1)) continue
    for (const [p, q] of segments(space.rings)) {
      const size = distance(p, q)
      if (size < 0.05 || Math.abs((q[0] - p[0]) * normal[0] + (q[1] - p[1]) * normal[1]) > 0.06 * size) continue
      const gap = ((p[0] + q[0]) / 2 - a[0]) * normal[0] + ((p[1] + q[1]) / 2 - a[1]) * normal[1]
      if (gap < -0.02 || gap > SHARED_WALL) continue
      const ends = [p, q].map((r) => (r[0] - a[0]) * u[0] + (r[1] - a[1]) * u[1]).sort((x, y) => x - y)
      const [from, to] = [Math.max(0, ends[0]), Math.min(length, ends[1])]
      if (to - from < 0.2) continue
      // le mur voisin finit un peu plus loin : le suivre jusqu'à son coin
      found.push({ space, gap: Math.max(0, gap), from: ends[0] > -0.4 ? ends[0] : from, to: ends[1] < length + 0.4 ? ends[1] : to })
    }
  }
  return found
}

/**
 * Déplace un mur, parallèlement à lui-même.
 *
 * @param plan Plan en cours.
 * @param id Local.
 * @param ring Anneau.
 * @param edge Mur, désigné par son premier sommet.
 * @param by Déplacement en mètres, positif vers l'extérieur du local.
 * @param linked Vrai pour que les locaux derrière le mur prennent la place libérée.
 * @returns Plan modifié ; les portes posées sur le mur suivent.
 */
export function moveWall(plan: Plan, id: string, ring: number, edge: number, by: number, linked: boolean): Plan {
  const spaces = planSpaces(plan)
  const space = findSpace(spaces, id)
  const wall = wallOf(space.rings, ring, edge)
  const { a, b, length, normal } = wall
  const shift: Point = [normal[0] * by, normal[1] * by]
  const facing = facingWalls(spaces, id, wall)
  const gaps = new Map(facing.map((item) => [item.space.id, item.gap]))
  let next = place(plan, id, { ...shapeOf(space, plan), rings: withRing(space.rings, ring, slide(space.rings[ring], edge, shift)).map((item) => item.map((v) => Math.round(v * 1000) / 1000)) }, space.rings, gaps)

  if (linked && by < 0) {
    const u: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
    const others = planSpaces(next)
    const gained = new Map<string, Area[]>()
    const own = toArea(findSpace(others, id).rings)
    for (const { space: other, gap, from, to } of facing) {
      if (isFixed(other)) continue
      const on = (t: number): Point => [a[0] + u[0] * t + normal[0] * gap, a[1] + u[1] * t + normal[1] * gap]
      // du mur voisin jusqu'à sa nouvelle position, avec un léger recouvrement
      const strip = band(on(from), on(to), 0.01, 0.01)
      const swept = unite(strip, toArea([[...on(from), ...on(to), on(to)[0] + shift[0], on(to)[1] + shift[1], on(from)[0] + shift[0], on(from)[1] + shift[1]]]))
      gained.set(other.id, [...(gained.get(other.id) ?? []), swept])
    }
    for (const [other, areas] of gained) {
      const neighbour = findSpace(others, other)
      const rest = unite(...others.filter((item) => item.id !== other && item.id !== id && closeTo(item.rings[0], neighbour.rings[0], 2)).map((item) => grow(toArea(item.rings), 0.03)))
      const limit = unite(rest, grow(own, Math.max(0, gaps.get(other)! - 0.002)))
      const [best] = toPolygons(unite(toArea(neighbour.rings), subtract(unite(...areas), limit)))
      next = put(next, other, { ...shapeOf(neighbour, next), rings: best.map(tidyRing) })
    }
  }

  // les portes du mur le suivent
  const deepest = Math.max(0.1, ...facing.map((item) => item.gap))
  for (const door of planDoors(plan)) {
    const p: Point = [(door[0] + door[2]) / 2, (door[1] + door[3]) / 2]
    const along = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / length
    const across = (p[0] - a[0]) * normal[0] + (p[1] - a[1]) * normal[1]
    const parallel = Math.abs((door[2] - door[0]) * normal[0] + (door[3] - door[1]) * normal[1]) < 0.3 * distance([door[0], door[1]], [door[2], door[3]])
    if (!parallel || along < 0 || along > length || across < -0.25 || across > deepest + 0.25) continue
    const locked = next.layout.restrictedDoors.includes(doorKey(door))
    next = removeDoor(next, door)
    next = { ...next, layout: { ...next.layout, addedDoors: [...next.layout.addedDoors, [door[0] + shift[0], door[1] + shift[1], door[2] + shift[0], door[3] + shift[1], door[4]].map((v) => Math.round(v * 1000) / 1000) as Door] } }
    if (locked) next = restrictDoor(next, next.layout.addedDoors.at(-1)!, true)
  }
  return pruneDoors(plan, next)
}

/**
 * Ajoute un local rectangulaire ; ce qu'il recouvre lui cède la place.
 *
 * @param plan Plan en cours.
 * @param from Premier coin.
 * @param to Coin opposé.
 * @returns Plan modifié et identifiant du nouveau local.
 */
export function addRoom(plan: Plan, from: Point, to: Point): { plan: Plan; id: string } {
  const [x0, x1] = [Math.min(from[0], to[0]), Math.max(from[0], to[0])]
  const [y0, y1] = [Math.min(from[1], to[1]), Math.max(from[1], to[1])]
  if (x1 - x0 < 0.6 || y1 - y0 < 0.6) throw new EditError('room_small')
  const ring = [x0, y0, x1, y0, x1, y1, x0, y1].map((v) => Math.round(v * 1000) / 1000)
  const spaces = planSpaces(plan)
  const center: Point = [(x0 + x1) / 2, (y0 + y1) / 2]
  const nearest = spaces.filter((space) => space.sector).sort((p, q) => distance(p.center, center) - distance(q.center, center))
  const under = nearest.find((space) => insideRings(center, space.rings))
  const id = newId(plan)
  const next = place(plan, id, { rings: [ring], kind: 'room', sector: (under ?? nearest[0])?.sector ?? '' }, null)
  return { plan: pruneDoors(plan, next), id }
}

/** Prolonge un trait jusqu'aux murs du local qu'il traverse. */
function extend(a: Point, b: Point, rings: Ring[]): [Point, Point] {
  const length = distance(a, b)
  const u: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
  const hits: number[] = []
  for (const [p, q] of segments(rings)) {
    const v: Point = [q[0] - p[0], q[1] - p[1]]
    const det = u[0] * v[1] - u[1] * v[0]
    if (Math.abs(det) < 1e-9) continue
    const t = ((p[0] - a[0]) * v[1] - (p[1] - a[1]) * v[0]) / det
    const s = ((p[0] - a[0]) * u[1] - (p[1] - a[1]) * u[0]) / det
    if (s >= -1e-6 && s <= 1 + 1e-6) hits.push(t)
  }
  const start = insideRings(a, rings) ? Math.max(...hits.filter((t) => t <= 0)) - 0.05 : 0
  const end = insideRings(b, rings) ? Math.min(...hits.filter((t) => t >= length)) + 0.05 : length
  return [[a[0] + u[0] * start, a[1] + u[1] * start], [a[0] + u[0] * end, a[1] + u[1] * end]]
}

/**
 * Coupe un local en deux par une cloison.
 *
 * @param plan Plan en cours.
 * @param id Local coupé.
 * @param from Début du trait.
 * @param to Fin du trait ; il est prolongé jusqu'aux murs.
 * @returns Plan modifié ; la plus grande partie garde l'identité du local.
 */
export function splitRoom(plan: Plan, id: string, from: Point, to: Point): { plan: Plan; ids: string[] } {
  const space = findSpace(planSpaces(plan), id)
  if (isFixed(space)) throw new EditError('fixed_space')
  if (distance(from, to) < 0.2) throw new EditError('split_missed')
  const [a, b] = extend(from, to, space.rings)
  const parts = toPolygons(subtract(toArea(space.rings), band(a, b, PARTITION / 2, PARTITION / 2)), SMALLEST_ROOM)
  if (parts.length < 2) throw new EditError('split_missed')
  const shape = shapeOf(space, plan)
  let next = put(plan, id, { ...shape, rings: parts[0] })
  const ids: string[] = []
  for (const rings of parts.slice(1)) {
    const extra = newId(next)
    ids.push(extra)
    next = put(next, extra, { rings, kind: space.kind, sector: space.sector })
    if (plan.layout.restrictedSpaces.includes(id)) next = restrictSpace(next, extra, true)
  }
  return { plan: next, ids }
}

/**
 * Réunit deux locaux voisins en abattant le mur qui les sépare.
 *
 * @param plan Plan en cours.
 * @param id Local qui garde son identité.
 * @param otherId Local absorbé.
 * @returns Plan modifié.
 */
export function mergeRooms(plan: Plan, id: string, otherId: string): Plan {
  const spaces = planSpaces(plan)
  const [first, second] = [findSpace(spaces, id), findSpace(spaces, otherId)]
  if (isFixed(first) || isFixed(second)) throw new EditError('fixed_space')
  const gap = gapBetween(first.rings, second.rings)
  if (id === otherId || gap > 1) throw new EditError('not_adjacent')
  const [a, b] = [toArea(first.rings), toArea(second.rings)]
  const both = unite(a, b)
  const reach = Math.max(gap, 0.02) + 0.06
  // seulement le mur mitoyen, sans combler les autres creux des deux locaux
  const wall = common(common(grow(grow(both, reach / 2 + 0.01), -(reach / 2 + 0.01)), grow(a, reach)), grow(b, reach))
  const others = spaces.filter((space) => space.id !== id && space.id !== otherId && closeTo(space.rings[0], first.rings[0], 2)).map((space) => grow(toArea(space.rings), 0.05))
  const parts = toPolygons(unite(both, subtract(wall, unite(...others))), SMALLEST_ROOM)
  if (parts.length !== 1) throw new EditError('not_adjacent')
  const next = put(drop(plan, otherId), id, { ...shapeOf(first, plan), rings: parts[0].map(tidyRing) })
  return pruneDoors(plan, next)
}

/**
 * Retire un local ; son emplacement devient un espace plein.
 *
 * @param plan Plan en cours.
 * @param id Local retiré.
 * @returns Plan modifié.
 */
export function removeRoom(plan: Plan, id: string): Plan {
  if (isFixed(findSpace(planSpaces(plan), id))) throw new EditError('fixed_space')
  return pruneDoors(plan, drop(plan, id))
}

/** Change la nature, le secteur ou le numéro d'un local ajouté. */
export function describeRoom(plan: Plan, id: string, change: { kind?: SpaceKind; sector?: SectorId | ''; code?: string }): Plan {
  const space = findSpace(planSpaces(plan), id)
  const { code, ...shape } = { ...shapeOf(space, plan), ...change }
  return put(plan, id, code ? { ...shape, code } : shape)
}

/**
 * Remet un local à angles droits : redresse les murs presque droits et efface
 * les petits décrochements. Les murs franchement obliques restent en place.
 *
 * @param plan Plan en cours.
 * @param id Local.
 * @returns Plan modifié.
 */
export function squareRoom(plan: Plan, id: string): Plan {
  const { rings } = findSpace(planSpaces(plan), id)
  return reshape(plan, id, rings.map(squareRing))
}

/**
 * Redresse un contour.
 *
 * @param ring Contour à redresser.
 * @returns Contour aux murs droits et sans décrochement de moins de 40 cm.
 * @example squareRing([0, 0, 4, 0.2, 4, 3, 0, 3]) // [0, 0.1, 4, 0.1, 4, 3, 0, 3]
 */
export function squareRing(ring: Ring): Ring {
  let points = cornersOf(tidyRing(ring))
  const axis = (a: Point, b: Point): 0 | 1 | null => {
    const [dx, dy] = [Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])]
    return dy <= dx * 0.27 ? 1 : dx <= dy * 0.27 ? 0 : null
  }
  for (let turn = 0; turn < 60; turn++) {
    // chaque mur presque droit prend une seule coordonnée
    const next = points.map((p): Point => [p[0], p[1]])
    points.forEach((a, i) => {
      const j = (i + 1) % points.length
      const k = axis(a, points[j])
      if (k === null) return
      const value = (next[i][k] + next[j][k]) / 2
      next[i][k] = value
      next[j][k] = value
    })
    points = next
    const n = points.length
    if (n <= 4) break
    const short = points
      .map((a, i) => ({ i, size: distance(a, points[(i + 1) % n]) }))
      .filter(({ i, size }) => size < 0.4 && axis(points[(i + n - 1) % n], points[i]) !== null && axis(points[(i + n - 1) % n], points[i]) === axis(points[(i + 1) % n], points[(i + 2) % n]))
      .sort((p, q) => p.size - q.size)[0]
    if (!short) break
    // le plus long des deux murs décalés l'emporte
    const [p, a, b, q] = [-1, 0, 1, 2].map((k) => (short.i + k + n) % n)
    const k = axis(points[p], points[a])!
    const keep = distance(points[p], points[a]) >= distance(points[b], points[q]) ? points[a][k] : points[b][k]
    for (const v of [p, a, b, q]) points[v] = k ? [points[v][0], keep] : [keep, points[v][1]]
    points = cornersOf(tidyRing(points.flat()))
  }
  return tidyRing(points.flat()).map((v) => Math.round(v * 1000) / 1000)
}

/**
 * Pose une porte sur le mur le plus proche.
 *
 * @param plan Plan en cours.
 * @param at Endroit touché.
 * @param width Largeur, en mètres.
 * @returns Plan modifié et porte posée.
 */
export function addDoor(plan: Plan, at: Point, width: number): { plan: Plan; door: Door } {
  const spaces = planSpaces(plan)
  let best: { d: number; q: Point; wall: [Point, Point] } | null = null
  for (const space of spaces) {
    if (!closeTo(space.rings[0], [...at, ...at], 1)) continue
    for (const wall of segments(space.rings)) {
      if (distance(...wall) < width + 0.05) continue
      const { d, q } = toSegment(at, wall)
      if (d < 0.8 && d < (best?.d ?? Infinity)) best = { d, q, wall }
    }
  }
  if (!best) throw new EditError('door_no_wall')
  const [a, b] = best.wall
  const length = distance(a, b)
  const u: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
  const t = Math.max(width / 2, Math.min(length - width / 2, distance(a, best.q)))
  const middle: Point = [a[0] + u[0] * t, a[1] + u[1] * t]
  const build = (p: Point, outside: number): Door => [p[0] - (u[0] * width) / 2, p[1] - (u[1] * width) / 2, p[0] + (u[0] * width) / 2, p[1] + (u[1] * width) / 2, outside].map((v) => Math.round(v * 1000) / 1000) as Door
  const sides = doorSides(build(middle, 0), spaces)
  const outside = sides.some((side) => !side.space)
  if (sides[0].space?.id === sides[1].space?.id) throw new EditError('door_no_wall')
  // au centre du mur
  const offset = outside ? 0 : (sides[1].depth - sides[0].depth) / 2
  const door = build([middle[0] - u[1] * offset, middle[1] + u[0] * offset], Number(outside))
  return { plan: { ...plan, layout: { ...plan.layout, addedDoors: [...plan.layout.addedDoors, door] } }, door }
}

/** Retire une porte, du plan ou ajoutée. */
export function removeDoor(plan: Plan, door: Door): Plan {
  const key = doorKey(door)
  const { addedDoors, removedDoors } = plan.layout
  const layout = { ...plan.layout, restrictedDoors: plan.layout.restrictedDoors.filter((item) => item !== key) }
  if (addedDoors.some((item) => doorKey(item) === key)) return { ...plan, layout: { ...layout, addedDoors: addedDoors.filter((item) => doorKey(item) !== key) } }
  return { ...plan, layout: { ...layout, removedDoors: [...removedDoors, key] } }
}

const toggle = (list: string[], key: string, on: boolean): string[] => [...list.filter((item) => item !== key), ...(on ? [key] : [])]

/**
 * Réserve un espace aux personnes autorisées, ou le rouvre à tous.
 *
 * @param plan Plan en cours.
 * @param id Espace.
 * @param restricted Vrai pour en restreindre l'accès.
 * @returns Plan modifié.
 */
export function restrictSpace(plan: Plan, id: string, restricted: boolean): Plan {
  return { ...plan, layout: { ...plan.layout, restrictedSpaces: toggle(plan.layout.restrictedSpaces, id, restricted) } }
}

/** Battants d'une même porte double : alignés et presque bout à bout. */
function leavesOf(plan: Plan, door: Door): Door[] {
  const ends = (item: Door): Point[] => [[item[0], item[1]], [item[2], item[3]]]
  const [a, b] = ends(door)
  return planDoors(plan).filter((other) => {
    if (doorKey(other) === doorKey(door)) return true
    const [c, d] = ends(other)
    const parallel = Math.abs((b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0])) < 0.2 * distance(a, b) * distance(c, d)
    return parallel && [a, b].some((p) => [c, d].some((q) => distance(p, q) < 0.35))
  })
}

/**
 * Réserve une porte aux personnes autorisées, ou la rouvre à tous. Les deux
 * battants d'une porte double changent ensemble.
 *
 * @param plan Plan en cours.
 * @param door Porte.
 * @param restricted Vrai pour en restreindre l'accès.
 * @returns Plan modifié.
 */
export function restrictDoor(plan: Plan, door: Door, restricted: boolean): Plan {
  const restrictedDoors = leavesOf(plan, door).reduce((list, leaf) => toggle(list, doorKey(leaf), restricted), plan.layout.restrictedDoors)
  return { ...plan, layout: { ...plan.layout, restrictedDoors } }
}
