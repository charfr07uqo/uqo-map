/** Vérifie que les numéros et les noms se trouvent quelle que soit la façon de les écrire. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { EMPTY_OVERRIDES } from '../shared/types.ts'
import { buildCampus } from '../src/utils/campus.ts'
import { buildSearchIndex, searchPlaces } from '../src/utils/search.ts'
import { building, index } from './helpers.ts'

const first = (query: string) => searchPlaces(index, query)[0]?.code

for (const [query, expected] of [
  ['C0424', 'C0424'], ['c424', 'C0424'], ['CO424', 'C0424'], ['b-0250', 'B-0250'], ['B 250', 'B-0250'], ['b0280', 'B-0280'],
  ['gymnase', 'B-0250'], ['gym', 'B-0250'], ['piscine', 'B-0280'], ['pisicne', 'B-0280'], ['pool', 'B-0280'], ['cafeteria', 'B-0226'],
  ['Cafétéria', 'B-0226'], ['porte 6', '6'], ['door 13', '13'], ['auditorium', 'D-0443'], ['F1066', 'F1066'],
] as const)
  test(`« ${query} » trouve ${expected}`, () => assert.equal(first(query), expected))

test('une requête vide ou absurde ne renvoie rien', () => {
  assert.deepEqual(searchPlaces(index, '  '), [])
  assert.deepEqual(searchPlaces(index, 'zzzzqq'), [])
})

test('les modifications de l’administration sont cherchables et un local masqué disparaît', () => {
  const campus = buildCampus('tache', building, {
    ...EMPTY_OVERRIDES,
    buildings: { tache: { layouts: {}, spaces: { 'RDC:A-0108': { code: 'A-0999', label: { fr: 'Studio balado', en: 'Podcast studio' } }, 'RDC:B-0250': { hidden: true } } } },
  })
  const changed = buildSearchIndex(campus)
  assert.equal(searchPlaces(changed, 'podcast')[0].id, 'RDC:A-0108')
  assert.equal(searchPlaces(changed, 'A999')[0].id, 'RDC:A-0108')
  assert.ok(!searchPlaces(changed, 'B-0250').some((item) => item.id === 'RDC:B-0250'))
})
