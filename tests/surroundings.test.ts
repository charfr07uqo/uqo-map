/** Alentours du pavillon : données complètes, et rien par-dessus le bâtiment. */
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import type { Building } from '../shared/types.ts'
import type { SurroundingsData } from '../src/map/surroundings.ts'
import { insideRings } from '../src/utils/geometry.ts'

const read = <T,>(path: string): T => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as T
const data = read<SurroundingsData>('../src/data/surroundings.json')
const building = read<Building>('../src/data/building.json')

test('le boulevard Alexandre-Taché longe la façade, au bas du plan', () => {
  const labels = data.streets.filter(([name]) => name === 'Boulevard Alexandre-Taché')
  assert.ok(labels.some(([, x, y]) => Math.abs(x) < 120 && y > 80 && y < 130))
  assert.ok(new Set(data.streets.map(([name]) => name)).size > 20)
})

test('aucune rue ni aucun bâtiment voisin ne recouvre le pavillon', () => {
  const ground = building.floors.find((floor) => floor.id === 'RDC')!
  const areas = [...data.roads, ...data.paths, ...data.buildings]
  for (const space of building.spaces)
    if (space.floor === 'RDC' && ground.outline.some((rings) => insideRings(space.center, rings))) assert.ok(!areas.some((rings) => insideRings(space.center, rings)), space.id)
})

test('les photos sont livrées avec l’application', () => {
  for (const name of Object.keys(data.photos)) assert.ok(existsSync(new URL(`../public/surroundings/${name}.webp`, import.meta.url)))
})
