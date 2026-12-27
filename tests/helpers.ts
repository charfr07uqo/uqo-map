/** Chargement du bâtiment réel pour les tests. */
import { readFileSync } from 'node:fs'
import { EMPTY_OVERRIDES, type Building } from '../shared/types.ts'
import { buildCampus } from '../src/utils/campus.ts'
import { buildSearchIndex } from '../src/utils/search.ts'

export const building = JSON.parse(readFileSync(new URL('../src/data/buildings/tache.json', import.meta.url), 'utf8')) as Building
export const campus = buildCampus('tache', building, EMPTY_OVERRIDES)
export const index = buildSearchIndex(campus)
export const place = (id: string) => {
  const found = campus.places.get(id)
  if (!found) throw new Error(`lieu absent : ${id}`)
  return found
}
