/** Vérifie l'éditeur de plan : formes, voisins, portes et itinéraires réparés. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isSimpleRing } from '../shared/shape.ts'
import { EMPTY_LAYOUT, type FloorId, type Space } from '../shared/types.ts'
import { applyLayouts, layoutFloor, layoutSpaces } from '../src/utils/layout.ts'
import { isolatedSpaces } from '../src/utils/layoutNav.ts'
import { addDoor, addRoom, EditError, mergeRooms, moveCorner, moveWall, planDoors, removeRoom, splitRoom, squareRing, wallOf, type Plan } from '../src/utils/planEdits.ts'
import { Router } from '../src/utils/routing.ts'
import { areaOf, common, ringsArea, toArea } from '../src/utils/shapes.ts'
import { building } from './helpers.ts'

const start = (floor: FloorId): Plan => ({ building, floor, layout: EMPTY_LAYOUT })
const spacesOf = (plan: Plan): Space[] => layoutSpaces(building, plan.floor, plan.layout)
const get = (plan: Plan, id: string): Space => spacesOf(plan).find((space) => space.id === id)!
const apply = (plan: Plan) => applyLayouts(building, { [plan.floor]: plan.layout })

/** Mur d'un local dont la normale va dans la direction voulue, le plus long. */
function wallTowards(space: Space, dx: number, dy: number): number {
  const walls = Array.from({ length: space.rings[0].length / 2 }, (_, i) => ({ i, ...wallOf(space.rings, 0, i) }))
  return walls.filter(({ normal }) => normal[0] * dx + normal[1] * dy > 0.98).sort((a, b) => b.length - a.length)[0].i
}

/** Aucun recouvrement nouveau et des contours valides. */
function checkSound(plan: Plan): void {
  const spaces = spacesOf(plan)
  for (const id of Object.keys(plan.layout.spaces)) {
    const space = spaces.find((item) => item.id === id)!
    assert.ok(space.rings.every(isSimpleRing), `${id} : contour valide`)
    for (const other of spaces) if (other.id !== id) assert.ok(areaOf(common(toArea(space.rings), toArea(other.rings))) < 0.01, `${id} chevauche ${other.id}`)
  }
}

test('déplacer un mur : le voisin suit et la surface totale est conservée', () => {
  const plan = start('RDC')
  const before = get(plan, 'RDC:B-0234')
  const neighbour = get(plan, 'RDC:B-0233')
  const inward = moveWall(plan, before.id, 0, wallTowards(before, 1, 0), -0.8, true)
  checkSound(inward)
  const [small, large] = [get(inward, before.id), get(inward, neighbour.id)]
  assert.ok(small.area < before.area - 2)
  assert.ok(Math.abs(small.area + large.area - before.area - neighbour.area) < 0.4)
  const outward = moveWall(plan, before.id, 0, wallTowards(before, 1, 0), 0.8, true)
  checkSound(outward)
  assert.ok(Math.abs(get(outward, before.id).area + get(outward, neighbour.id).area - before.area - neighbour.area) < 0.4)
  // sans lien, le voisin ne bouge pas et le mur épaissit
  assert.equal(get(moveWall(plan, before.id, 0, wallTowards(before, 1, 0), -0.8, false), neighbour.id).area, neighbour.area)
})

test('les portes suivent leur mur et les itinéraires restent possibles', () => {
  const plan = start('RDC')
  const room = get(plan, 'RDC:B-0234')
  const next = moveWall(plan, room.id, 0, wallTowards(room, 0, 1), -0.6, true)
  checkSound(next)
  assert.equal(planDoors(next).length, planDoors(plan).length)
  assert.ok(next.layout.addedDoors.length >= 1)
  const changed = apply(next)
  assert.deepEqual([...isolatedSpaces(changed)].sort(), [...isolatedSpaces(building)].sort())
  const node = (id: string) => changed.spaces.find((space) => space.id === id)!.node
  assert.ok(new Router(changed).find(node('RDC:B-0227'), [node(room.id)]))
})

test('couper un local, poser une porte : la nouvelle pièce est accessible', () => {
  const plan = start('RDC')
  const { center } = get(plan, 'RDC:A-0108')
  const { plan: cut, ids } = splitRoom(plan, 'RDC:A-0108', [center[0] - 0.5, center[1]], [center[0] + 0.5, center[1]])
  assert.equal(ids.length, 1)
  checkSound(cut)
  const before = building.spaces.find((space) => space.id === 'RDC:A-0108')!.area
  assert.ok(Math.abs(get(cut, 'RDC:A-0108').area + get(cut, ids[0]).area - before) < 1.5)
  const alone = [...isolatedSpaces(apply(cut))].filter((id) => id === ids[0] || id === 'RDC:A-0108')
  assert.equal(alone.length, 1, 'une des deux parties n’a pas de porte')
  // porte dans la nouvelle cloison
  const { plan: open } = addDoor(cut, center, 0.9)
  assert.deepEqual([...isolatedSpaces(apply(open))].filter((id) => id === ids[0] || id === 'RDC:A-0108'), [])
})

test('réunir deux locaux retire le mur et le local absorbé', () => {
  const plan = start('RDC')
  const [a, b] = [get(plan, 'RDC:B-0234'), get(plan, 'RDC:B-0233')]
  const next = mergeRooms(plan, a.id, b.id)
  checkSound(next)
  assert.equal(get(next, b.id), undefined)
  assert.ok(get(next, a.id).area > a.area + b.area)
  assert.ok(!isolatedSpaces(apply(next)).has(a.id))
  assert.throws(() => mergeRooms(plan, a.id, 'RDC:C0424'), EditError)
})

test('dessiner un local dans un corridor : murs créés, passage contourné', () => {
  const plan = start('RDC')
  const hall = get(plan, 'RDC:B-0227')
  const [x, y] = hall.center
  const { plan: next, id } = addRoom(plan, [x - 1.2, y - 1], [x + 1.2, y + 1])
  checkSound(next)
  assert.equal(get(next, id).sector, 'B')
  assert.ok(get(next, hall.id).area < hall.area - 4.8)
  const wallArea = (walls: number[][][]) => walls.reduce((sum, rings) => sum + ringsArea(rings), 0)
  assert.ok(wallArea(layoutFloor(building, 'RDC', next.layout).floor.walls) > wallArea(building.floors[1].walls) + 0.6)
  const changed = apply(next)
  assert.ok(isolatedSpaces(changed).has(id), 'sans porte, le local est signalé')
  assert.equal(isolatedSpaces(changed).size, isolatedSpaces(building).size + 1)
  const opened = apply(addDoor(next, [x - 1.2, y], 0.9).plan)
  assert.equal(isolatedSpaces(opened).size, isolatedSpaces(building).size)
})

test('formes impossibles et espaces protégés refusés', () => {
  const plan = start('RDC')
  const room = get(plan, 'RDC:B-0234')
  assert.throws(() => moveWall(plan, room.id, 0, wallTowards(room, 1, 0), -50, true), EditError)
  // le coin passe de l'autre côté du mur opposé : le contour se croiserait
  const [ax, ay, bx, by, cx, cy] = room.rings[0]
  assert.throws(() => moveCorner(plan, room.id, 0, 0, [(bx + cx) / 2 + (bx - ax) * 0.3, (by + cy) / 2 + (by - ay) * 0.3]), EditError)
  const stairs = building.spaces.find((space) => space.floor === 'RDC' && space.kind === 'stair')!
  assert.throws(() => removeRoom(plan, stairs.id), EditError)
  assert.throws(() => addDoor(plan, [300, 300], 0.9), EditError)
})

test('mise à angles droits', () => {
  assert.deepEqual(squareRing([0, 0, 4, 0.2, 4, 3, 0, 3]), [0, 0.1, 4, 0.1, 4, 3, 0, 3])
  // petit décrochement effacé au profit du long mur
  assert.equal(squareRing([0, 0, 3, 0, 3, 0.2, 4, 0.2, 4, 3, 0, 3]).length, 8)
  // un vrai pan coupé reste
  assert.equal(squareRing([0, 0, 3, 0, 4, 1, 4, 3, 0, 3]).length, 10)
})
