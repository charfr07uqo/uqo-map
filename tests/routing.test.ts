/** Vérifie les itinéraires sur le bâtiment réel : connexité, étages, mode sans marches. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildDirections } from '../src/utils/directions.ts'
import { ObstacleGrid, distance } from '../src/utils/geometry.ts'
import { Router } from '../src/utils/routing.ts'
import { building, campus, place } from './helpers.ts'

const router = new Router(building)
const go = (from: string, to: string, stepFree = false) => router.find(place(from).node, [place(to).node], stepFree)

test('tous les lieux sont atteignables depuis la porte 6, sauf la terrasse du 2e étage', () => {
  const lost = [...campus.places.values()].filter((item) => !router.find(place('porte:6').node, [item.node])).map((item) => item.code)
  assert.deepEqual(lost, ['B-2209'])
})

test('la cafétéria et la piscine sont au même étage : aucun changement de niveau', () => {
  const route = go('RDC:B-0226', 'RDC:B-0280')!
  assert.equal(route.parts.length, 1)
  assert.ok(route.length > 50 && route.length < 160, `${route.length}`)
})

test('les marches et rampes entre secteurs évitent les détours par les locaux ou un autre étage', () => {
  // hall B vers le couloir de la piscine, puis hall D vers l'auditorium et la piscine
  assert.ok(go('porte:6', '2:E-2300')!.length < 185)
  for (const stepFree of [false, true]) {
    const route = go('porte:13', 'porte:10', stepFree)!
    assert.equal(route.parts.length, 1)
    assert.ok(route.length < 115, `${route.length}`)
  }
})

test('un trajet du rez-de-chaussée au 3e étage enchaîne les étages', () => {
  const route = go('porte:6', '3:C3801')!
  const lifts = route.parts.filter((part) => part.type !== 'walk')
  assert.equal(lifts[0].from, 'RDC')
  assert.equal(lifts.at(-1)!.to, '3')
  const steps = buildDirections(campus, route, place('porte:6'), place('3:C3801'))
  assert.equal(steps[0].kind, 'start')
  assert.equal(steps.at(-1)!.kind, 'arrive')
})

test('le mode sans marches évite tous les escaliers', () => {
  for (const target of ['3:C3801', '2:E-2300', '1:D1400', 'SS:C0071', '2:F2018', '1:B-1220', '2:B2200']) {
    const route = go('porte:6', target, true)
    assert.ok(route, target)
    assert.ok(!route.usesStairs && !route.usesSteps, target)
  }
})

test('la mezzanine du gymnase n’a pas de trajet sans marches', () => assert.equal(go('porte:6', '1:B-1266', true), null))

test('aucun tracé ne traverse un mur (hors frôlement de moins de 1,5 m au droit d’une porte)', () => {
  const grids = new Map(building.floors.map((floor) => [floor.id, new ObstacleGrid(floor.walls)]))
  const crossings = new Set<string>()
  for (const target of campus.places.values()) {
    const route = router.find(place('porte:13').node, [target.node])
    for (const part of route?.parts ?? []) {
      if (part.type !== 'walk') continue
      part.points.slice(1).forEach((p, i) => {
        const a = part.points[i]
        if (distance(a, p) > 1.5 && !grids.get(part.floor)!.isClear(a, p, 0)) crossings.add(`${part.floor} ${a} → ${p} (${target.code})`)
      })
    }
  }
  assert.deepEqual([...crossings], [])
})
