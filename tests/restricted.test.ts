/** Accès restreint : itinéraires, portes doubles et enregistrement. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { doorKey, EMPTY_LAYOUT, type Building, type FloorLayout } from '../shared/types.ts'
import { crossesSegment } from '../src/utils/geometry.ts'
import { applyLayouts, doorSides, isEmptyLayout, layoutFloor } from '../src/utils/layout.ts'
import { mergeRooms, removeDoor, restrictDoor, restrictSpace, splitRoom, type Plan } from '../src/utils/planEdits.ts'
import { Router } from '../src/utils/routing.ts'

const building = JSON.parse(readFileSync(new URL('../src/data/buildings/tache.json', import.meta.url), 'utf8')) as Building
const plan: Plan = { building, floor: '1', layout: EMPTY_LAYOUT }
const corridors = building.spaces.filter((item) => item.floor === '1' && item.kind === 'corridor').sort((a, b) => b.area - a.area)
const rooms = building.spaces.filter((item) => item.floor === '1' && item.kind === 'room' && item.code)
const routerFor = (layout: FloorLayout) => new Router(applyLayouts(building, { 1: layout }))

test('un corridor restreint est évité tant qu’un autre chemin existe', () => {
  const free = new Router(building)
  const closed = corridors[1]
  const router = routerFor(restrictSpace(plan, closed.id, true).layout)
  let detours = 0
  let forced = 0
  for (let i = 0; i < rooms.length; i += 5) {
    const [from, to] = [rooms[i].node, rooms[(i * 7 + 3) % rooms.length].node]
    const before = free.find(from, [to])
    const after = router.find(from, [to])
    assert.equal(Boolean(before), Boolean(after), 'fermer un corridor ne rend aucun local introuvable')
    if (!before || !after) continue
    assert.equal(before.usesRestricted, false)
    if (after.usesRestricted) forced++
    else if (after.length > before.length + 1) detours++
  }
  assert.ok(detours + forced > 0, 'le corridor fermé change des trajets')
})

test('une porte restreinte prévient quand elle est le seul accès', () => {
  const doors = layoutFloor(building, '1', EMPTY_LAYOUT).floor.doors
  const all = building.spaces.filter((item) => item.floor === '1')
  const owned = new Map<string, typeof doors>()
  for (const door of doors) for (const side of doorSides(door, all)) if (side.space) owned.set(side.space.id, [...(owned.get(side.space.id) ?? []), door])
  const single = rooms.filter((room) => owned.get(room.id)?.length === 1).slice(0, 25)
  assert.ok(single.length > 10)
  const start = building.entrances.find((item) => item.floor === 'RDC')!.node
  let warned = 0
  for (const room of single) {
    const route = routerFor(restrictDoor(plan, owned.get(room.id)![0], true).layout).find(start, [room.node])
    if (route?.usesRestricted) {
      warned++
      continue
    }
    // sinon le trajet passe par une ouverture avec le local voisin, jamais par la porte fermée
    const [a, b, c, d] = owned.get(room.id)![0]
    for (const part of route?.parts ?? [])
      if (part.type === 'walk' && part.floor === '1') part.points.slice(1).forEach((q, i) => assert.ok(!crossesSegment(part.points[i], q, [a, b], [c, d]), room.id))
  }
  assert.ok(warned > single.length * 0.7)
})

test('rouvrir, retirer ou réunir nettoie les restrictions', () => {
  const door = layoutFloor(building, '1', EMPTY_LAYOUT).floor.doors[10]
  const locked = restrictDoor(plan, door, true)
  assert.ok(locked.layout.restrictedDoors.includes(doorKey(door)))
  assert.ok(!isEmptyLayout(locked.layout))
  assert.ok(isEmptyLayout(restrictDoor(locked, door, false).layout))
  assert.ok(!removeDoor(locked, door).layout.restrictedDoors.includes(doorKey(door)))
  assert.equal(applyLayouts(building, { 1: locked.layout }).spaces.length, building.spaces.length)
})

test('couper un local restreint garde les deux moitiés restreintes', () => {
  const room = rooms.find((item) => item.rings[0].length === 8 && item.area > 20)!
  const xs = room.rings[0].filter((_, i) => i % 2 === 0)
  const [x0, x1, y] = [Math.min(...xs) - 0.5, Math.max(...xs) + 0.5, room.center[1]]
  const cut = splitRoom(restrictSpace(plan, room.id, true), room.id, [x0, y], [x1, y])
  assert.deepEqual([...cut.plan.layout.restrictedSpaces].sort(), [room.id, ...cut.ids].sort())
  const merged = mergeRooms(cut.plan, room.id, cut.ids[0])
  assert.deepEqual(merged.layout.restrictedSpaces, [room.id])
})
