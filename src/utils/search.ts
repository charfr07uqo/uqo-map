/**
 * Recherche de destinations : locaux (par numéro ou par nom), portes
 * extérieures numérotées. Classe les résultats du plus au moins pertinent.
 */
import type { Bilingual, FloorId, SectorId, SpaceKind } from '../../shared/types.ts'
import type { CampusMap } from './campus.ts'
import { codeKey, foldText, isNearlyEqual, shortCodeKey } from './text.ts'

/** Lieu sélectionnable : local, porte ou borne. */
export interface Place {
  id: string
  type: 'space' | 'entrance' | 'kiosk'
  code: string
  name: Bilingual | null
  floor: FloorId
  sector: SectorId | ''
  kind: SpaceKind | 'entrance' | 'kiosk'
  p: [number, number]
  node: number
}

interface Entry {
  place: Place
  key: string
  short: string
  words: string[]
  text: string
  weight: number
}

export type SearchIndex = Entry[]

/**
 * Prépare l'index de recherche.
 *
 * @param campus Carte déjà fusionnée avec les modifications de l'administration.
 * @returns Une entrée par local visible et par porte extérieure.
 * @example buildSearchIndex(campus).length // environ 930
 */
export function buildSearchIndex(campus: CampusMap): SearchIndex {
  return [...campus.places.values()].map((place) => {
    const space = campus.spaces.get(place.id)
    const names = place.name ? `${place.name.fr} ${place.name.en}` : ''
    const extra = place.type === 'entrance' ? `porte entree door entrance ${place.code}` : (space?.keywords ?? '')
    const text = foldText(`${names} ${extra}`)
    const key = codeKey(place.code)
    // à pertinence égale, un lieu nommé et vaste passe avant un petit local
    const weight = (place.name ? 4 : 0) + Math.min((space?.area ?? 20) / 80, 4) - (place.kind === 'corridor' ? 5 : 0)
    return { place, key, short: shortCodeKey(key), words: text.split(' ').filter(Boolean), text, weight }
  })
}

/** Note la correspondance d'un mot de la requête avec les mots d'une entrée. */
function scoreWord(word: string, words: string[]): number {
  let best = 0
  for (const candidate of words) {
    if (candidate === word) return 30
    if (candidate.startsWith(word)) best = Math.max(best, 22)
    else if (word.length > 3 && candidate.includes(word)) best = Math.max(best, 10)
    else if (word.length > 4 && isNearlyEqual(word, candidate.slice(0, Math.max(word.length, candidate.length > word.length + 1 ? word.length : candidate.length))))
      best = Math.max(best, 12)
  }
  return best
}

/**
 * Cherche des lieux.
 *
 * @param index Index produit par buildSearchIndex.
 * @param query Texte saisi, en français ou en anglais.
 * @param limit Nombre maximal de résultats.
 * @returns Lieux triés par pertinence.
 * @example searchPlaces(index, "c424")[0].code // "C0424"
 * @example searchPlaces(index, "pool")[0].code // "B-0280"
 */
export function searchPlaces(index: SearchIndex, query: string, limit = 40): Place[] {
  const text = foldText(query)
  if (!text) return []
  const key = codeKey(query)
  const looksLikeCode = /\d/.test(key)
  const words = text.split(' ')
  const scored: { entry: Entry; score: number }[] = []
  for (const entry of index) {
    let score = 0
    if (looksLikeCode && entry.place.type === 'space') {
      if (entry.key === key || entry.short === key) score = 200
      else if (entry.key.startsWith(key)) score = 120
      else if (entry.short.startsWith(key)) score = 110
      else if (/^\d+$/.test(key) && key.length > 1 && entry.key.slice(1).includes(key)) score = entry.key.endsWith(key) ? 80 : 60
    }
    const wordScores = words.map((word) => scoreWord(word, entry.words))
    if (wordScores.every((value) => value > 0)) {
      const total = wordScores.reduce((sum, value) => sum + value, 0) / words.length
      score = Math.max(score, total + 40 + (entry.text.startsWith(text) ? 15 : 0))
    }
    if (score > 0) scored.push({ entry, score: score + entry.weight })
  }
  scored.sort((a, b) => b.score - a.score || a.entry.key.localeCompare(b.entry.key))
  return scored.slice(0, limit).map((item) => item.entry.place)
}
