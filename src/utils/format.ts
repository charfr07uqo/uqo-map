/**
 * Mise en forme des noms, distances et durées selon la langue.
 */
import type { FloorId } from '../../shared/types.ts'
import { STRINGS, type Lang } from '../i18n/strings.ts'
import type { CampusMap } from './campus.ts'
import type { Place } from './search.ts'

/**
 * Titre principal d'un lieu : son numéro s'il en a un, sinon son nom.
 *
 * @param place Lieu.
 * @param lang Langue d'affichage.
 * @returns Texte court.
 * @example placeTitle(gymnase, "fr") // "B-0250"
 * @example placeTitle(porte6, "en") // "Door 6"
 */
export function placeTitle(place: Place, lang: Lang): string {
  if (place.type === 'space' && place.code) return place.code
  return place.name?.[lang] ?? place.code
}

/**
 * Nom complet sur une ligne.
 *
 * @param place Lieu.
 * @param lang Langue d'affichage.
 * @returns Nom suivi du numéro, ou l'un des deux.
 * @example placeLine(gymnase, "fr") // "Gymnase, B-0250"
 */
export function placeLine(place: Place, lang: Lang): string {
  const name = place.name?.[lang]
  return place.type === 'space' && name && place.code ? `${name}, ${place.code}` : (name ?? place.code)
}

/**
 * Nom d'un étage.
 *
 * @param campus Carte.
 * @param floor Identifiant de l'étage.
 * @param lang Langue d'affichage.
 * @param inSentence Vrai pour une minuscule initiale en milieu de phrase.
 * @returns Nom de l'étage.
 * @example floorName(campus, "RDC", "fr", true) // "rez-de-chaussée"
 */
export function floorName(campus: CampusMap, floor: FloorId, lang: Lang, inSentence = false): string {
  const name = campus.floors.get(floor)?.name[lang] ?? floor
  return inSentence ? name.charAt(0).toLowerCase() + name.slice(1) : name
}

/**
 * Distance arrondie pour être facile à estimer.
 *
 * @param meters Distance en mètres.
 * @returns Texte avec unité et espace insécable.
 * @example formatDistance(43.2) // "45 m"
 */
export function formatDistance(meters: number): string {
  const step = meters < 10 ? 1 : meters < 100 ? 5 : 10
  return `${Math.max(1, Math.round(meters / step) * step)}\u00a0m`
}

/**
 * Durée en minutes, arrondie vers le haut.
 *
 * @param seconds Durée en secondes.
 * @param lang Langue d'affichage.
 * @returns Texte, au moins une minute.
 * @example formatDuration(95, "fr") // "2 min"
 */
export function formatDuration(seconds: number, lang: Lang): string {
  return STRINGS[lang].minutes(Math.max(1, Math.ceil(seconds / 60)))
}
