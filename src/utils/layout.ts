/**
 * Applique au bâtiment les modifications faites dans l'éditeur de plan : les
 * murs autour des locaux touchés sont recalculés, puis le réseau de
 * circulation est réparé pour que les itinéraires suivent le nouveau plan.
 */
import { doorKey, type Building, type Door, type Floor, type FloorId, type FloorLayout, type BuildingOverrides, type Ring, type Space } from '../../shared/types.ts'
import { insideRings, type Point } from './geometry.ts'
import { markRestricted, repairNavigation } from './layoutNav.ts'
import { areaOf, band, common, grow, labelPoint, ringsArea, subtract, toArea, toPolygons, unite, type Area } from './shapes.ts'

/** Épaisseur d'une cloison créée dans l'éditeur, puis d'un mur extérieur. */
export const PARTITION = 0.1
const OUTER_WALL = 0.3
/** Demi-épaisseur de mur ouverte par une porte du plan. */
const DOOR_DEPTH = 0.2
const DEEPEST_WALL = 0.9

/** Étage tel que modifié : de quoi le dessiner. */
export interface FloorPlan {
  floor: Floor
  spaces: Space[]
}

const middle = (door: Door): Point => [(door[0] + door[2]) / 2, (door[1] + door[3]) / 2]

/**
 * Vrai si un plan d'étage enregistré ne change rien.
 *
 * @param layout Modifications de l'étage.
 * @returns true si l'étage est celui des plans.
 * @example isEmptyLayout(EMPTY_LAYOUT) // true
 */
export function isEmptyLayout(layout: FloorLayout | undefined): boolean {
  return !layout || !(changesShape(layout) || layout.restrictedSpaces.length || layout.restrictedDoors.length)
}

/** Vrai si les murs ou les portes changent, et pas seulement les accès. */
const changesShape = (layout: FloorLayout): boolean => Boolean(Object.keys(layout.spaces).length || layout.removed.length || layout.addedDoors.length || layout.removedDoors.length)

const measured = new WeakMap<Ring[], Pick<Space, 'rings' | 'center' | 'radius' | 'area'>>()

/** Étiquette et superficie d'une forme, calculées une seule fois. */
function measure(rings: Ring[]) {
  let result = measured.get(rings)
  if (!result) measured.set(rings, (result = { rings, ...labelPoint(rings), area: Math.round(ringsArea(rings) * 10) / 10 }))
  return result
}

/**
 * Espaces d'un étage après modification.
 *
 * @param building Bâtiment tiré des plans.
 * @param floor Étage.
 * @param layout Modifications de l'étage.
 * @returns Espaces ; ceux qui ont changé ont une étiquette et une superficie à jour, et un nœud à revoir (-1 s'ils sont nouveaux).
 */
export function layoutSpaces(building: Building, floor: FloorId, layout: FloorLayout): Space[] {
  const removed = new Set(layout.removed)
  const known = new Set<string>()
  const out: Space[] = []
  for (const space of building.spaces) {
    if (space.floor !== floor) continue
    known.add(space.id)
    if (removed.has(space.id)) continue
    const shape = layout.spaces[space.id]
    out.push(shape ? { ...space, ...measure(shape.rings), kind: shape.kind, sector: shape.sector } : space)
  }
  for (const [id, shape] of Object.entries(layout.spaces))
    if (!known.has(id)) out.push({ id, floor, code: shape.code || null, kind: shape.kind, sector: shape.sector, node: -1, ...measure(shape.rings) })
  return out
}

/** Espaces de part et d'autre d'une porte, avec la distance du seuil à chacun. */
export function doorSides(door: Door, spaces: Space[]): { space: Space | null; depth: number }[] {
  const [mx, my] = middle(door)
  const length = Math.hypot(door[2] - door[0], door[3] - door[1]) || 1
  const n: Point = [-(door[3] - door[1]) / length, (door[2] - door[0]) / length]
  const near = spaces.filter((space) => {
    const ring = space.rings[0]
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
    for (let i = 0; i < ring.length; i += 2) {
      x0 = Math.min(x0, ring[i])
      x1 = Math.max(x1, ring[i])
      y0 = Math.min(y0, ring[i + 1])
      y1 = Math.max(y1, ring[i + 1])
    }
    return mx > x0 - 1 && mx < x1 + 1 && my > y0 - 1 && my < y1 + 1
  })
  return [-1, 1].map((side) => {
    for (let d = 0.03; d <= DEEPEST_WALL; d += 0.04) {
      const space = near.find((item) => insideRings([mx + n[0] * d * side, my + n[1] * d * side], item.rings))
      if (space) return { space, depth: d }
    }
    return { space: null, depth: DEEPEST_WALL }
  })
}

const originalDoors = (door: Door): Area => band([door[0], door[1]], [door[2], door[3]], DOOR_DEPTH, DOOR_DEPTH)

/**
 * Plan complet d'un étage modifié : contour, murs, portes et espaces.
 *
 * @param building Bâtiment tiré des plans.
 * @param id Étage.
 * @param layout Modifications de l'étage.
 * @returns Étage et espaces à dessiner, et zone touchée par les changements.
 */
export function layoutFloor(building: Building, id: FloorId, layout: FloorLayout): FloorPlan & { zone: Area } {
  const base = building.floors.find((item) => item.id === id)!
  const spaces = layoutSpaces(building, id, layout)
  const gone = new Set(layout.removedDoors)
  const kept = base.doors.filter((door) => !gone.has(doorKey(door)))
  const doors = [...kept, ...layout.addedDoors]

  const touched = new Set([...Object.keys(layout.spaces), ...layout.removed])
  const before = building.spaces.filter((space) => touched.has(space.id)).map((space) => toArea(space.rings))
  const after = spaces.filter((space) => touched.has(space.id)).map((space) => toArea(space.rings))
  const opening = (door: Door): Area => {
    const [left, right] = doorSides(door, spaces).map((side) => (side.space ? Math.max(DOOR_DEPTH, side.depth + 0.03) : DOOR_DEPTH))
    return band([door[0], door[1]], [door[2], door[3]], left, right)
  }
  const openings = layout.addedDoors.map(opening)
  const closedDoors = base.doors.filter((door) => gone.has(doorKey(door))).map(originalDoors)
  const zone = unite(...before, ...after.map((area) => grow(area, PARTITION)), ...closedDoors)

  // un local peut dépasser le contour du bâtiment : on ajoute alors un mur extérieur
  let outline = unite(...base.outline.map(toArea))
  const beyond = after.filter((area) => areaOf(subtract(area, outline)) > 0.05)
  if (beyond.length) outline = unite(outline, ...beyond.map((area) => grow(area, OUTER_WALL)))
  const grown = beyond.length ? unite(zone, ...beyond.map((area) => grow(area, OUTER_WALL))) : zone

  const floors = unite(...spaces.map((space) => toArea(space.rings)))
  const reach = toPolygons(grow(grown, 1))
  const around = (door: Door): boolean => reach.some((rings) => insideRings(middle(door), rings))
  const free = unite(floors, ...kept.map((door) => (around(door) ? opening(door) : originalDoors(door))), ...openings)
  const old = unite(...base.walls.map(toArea))
  const solid = subtract(unite(old, common(grown, outline)), free)
  // loin des changements, les murs d'origine restent tels quels ; près d'eux, les éclats trop minces sont effacés
  const nearby = grow(unite(grown, ...openings), 0.3)
  const clean = grow(grow(common(solid, grow(nearby, 0.2)), -0.02), 0.02)
  const walls = toPolygons(unite(subtract(old, nearby), common(clean, nearby)), 0.02)
  const closed = new Set(layout.restrictedSpaces)
  return {
    floor: { ...base, outline: toPolygons(outline), walls, doors, restrictedDoors: layout.restrictedDoors },
    spaces: closed.size ? spaces.map((space) => (closed.has(space.id) ? { ...space, restricted: true } : space)) : spaces,
    zone: grown,
  }
}

let cache: { base: Building; key: string; result: Building } | null = null

/**
 * Bâtiment après toutes les modifications de plan.
 *
 * @param building Bâtiment tiré des plans.
 * @param layouts Modifications par étage.
 * @returns Nouveau bâtiment, ou celui d'origine si rien n'a changé.
 * @example applyLayouts(building, {}) === building // true
 */
export function applyLayouts(building: Building, layouts: BuildingOverrides['layouts'] | undefined): Building {
  const active = building.floors.filter((floor) => !isEmptyLayout(layouts?.[floor.id]))
  if (!active.length) return building
  const key = active.map((floor) => JSON.stringify(layouts![floor.id])).join()
  if (cache?.base === building && cache.key === key) return cache.result
  const result = active.reduce((current, { id }) => {
    const layout = layouts![id]!
    if (!changesShape(layout)) return markRestricted(current, id, layout)
    const plan = layoutFloor(building, id, layout)
    const next: Building = {
      ...current,
      floors: current.floors.map((floor) => (floor.id === id ? plan.floor : floor)),
      spaces: [...current.spaces.filter((space) => space.floor !== id), ...plan.spaces],
    }
    return markRestricted(repairNavigation(building, next, id, layout, plan.zone), id, layout)
  }, building)
  cache = { base: building, key, result }
  return result
}
