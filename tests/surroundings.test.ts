/** Campus et alentours : données complètes, rien par-dessus les pavillons, adresses partageables. */
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { BUILDINGS, DEFAULT_BUILDING, shellBuilding, SITES, type SiteMap } from '../shared/sites.ts'
import { EMPTY_OVERRIDES, type Ring } from '../shared/types.ts'
import { buildCampus } from '../src/utils/campus.ts'
import { insideRings } from '../src/utils/geometry.ts'
import { Router } from '../src/utils/routing.ts'
import { buildSearchIndex } from '../src/utils/search.ts'
import { fromQuery, toQuery } from '../src/utils/url.ts'
import { building } from './helpers.ts'

const root = new URL('../', import.meta.url)
const maps = new Map([...SITES.keys()].map((id) => [id, JSON.parse(readFileSync(new URL(`src/data/sites/${id}.json`, root), 'utf8')) as SiteMap]))
const has = (id: string, street: string) => maps.get(id)!.streets.some(([name]) => name === street)

test('chaque pavillon est placé dans son campus, avec des rues autour', () => {
  assert.equal(BUILDINGS.size, 4)
  for (const { id, site } of BUILDINGS.values()) {
    const map = maps.get(site)!
    const [ring] = map.pavilions[id][0]
    const [x0, y0, x1, y1] = map.zone
    // au moins 300 m de carte dans toutes les directions
    for (let i = 0; i < ring.length; i += 2) assert.ok(Math.min(ring[i] - x0, x1 - ring[i], ring[i + 1] - y0, y1 - ring[i + 1]) > 300, id)
    assert.ok(new Set(map.streets.map(([name]) => name)).size >= 5, site)
  }
})

test('les rues attendues bordent les pavillons', () => {
  const near = maps.get('gatineau')!.streets.filter(([name]) => name === 'Boulevard Alexandre-Taché')
  assert.ok(near.some(([, x, y]) => Math.abs(x) < 120 && y > 80 && y < 130))
  assert.ok(has('gatineau', 'Rue Saint-Jean-Bosco'))
  assert.ok(has('saint-jerome', 'Rue Saint-Joseph'))
  assert.ok(has('ripon', 'Rue Principale'))
})

test('aucune rue ni aucun bâtiment voisin ne recouvre un pavillon', () => {
  const map = maps.get('gatineau')!
  const areas = [...map.roads, ...map.paths, ...map.buildings]
  const ground = building.floors.find((floor) => floor.id === 'RDC')!
  for (const space of building.spaces)
    if (space.floor === 'RDC' && ground.outline.some((rings) => insideRings(space.center, rings))) assert.ok(!areas.some((rings) => insideRings(space.center, rings)), space.id)
  for (const { pavilions, buildings } of maps.values())
    for (const [ring] of Object.values(pavilions).flat() as Ring[][])
      for (const neighbour of buildings) assert.ok(!insideRings([neighbour[0][0], neighbour[0][1]], [ring]))
})

test('les photos sont livrées avec l’application', () => {
  const names = [...maps.values()].flatMap(({ photos }) => photos.map(({ name }) => name))
  assert.equal(new Set(names).size, SITES.size + BUILDINGS.size)
  for (const { photos } of maps.values()) for (const { name } of photos) assert.ok(existsSync(new URL(`public/surroundings/${name}.webp`, root)), name)
})

test('chaque plan correspond à un pavillon connu', () => {
  for (const file of readdirSync(new URL('src/data/buildings/', root))) assert.ok(BUILDINGS.has(file.replace('.json', '')), file)
})

test('un pavillon sans plan s’affiche sans local ni itinéraire', () => {
  const pavilion = BUILDINGS.get('lucien-brault')!
  const campus = buildCampus(pavilion.id, shellBuilding(pavilion, maps.get(pavilion.site)!.pavilions[pavilion.id]), EMPTY_OVERRIDES)
  assert.equal(campus.hasPlan, false)
  assert.equal(campus.building.floors.length, 1)
  assert.equal(buildSearchIndex(campus).length, 0)
  assert.doesNotThrow(() => new Router(campus.building))
})

test('l’adresse garde le pavillon, sauf celui par défaut', () => {
  const state = { lang: 'fr' as const, building: 'lucien-brault', selected: null, routing: false, from: null, to: null, stepFree: false }
  assert.equal(toQuery(state), '?pavillon=lucien-brault')
  assert.equal(fromQuery(toQuery(state), 'fr').building, 'lucien-brault')
  assert.equal(toQuery({ ...state, building: DEFAULT_BUILDING }), '')
  assert.equal(fromQuery('?pavillon=inconnu', 'fr').building, DEFAULT_BUILDING)
})
