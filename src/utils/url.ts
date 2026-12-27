/**
 * Adresses partageables : un pavillon, un lieu, un itinéraire, une langue.
 */
import { DEFAULT_BUILDING, pavilionOf } from '../../shared/sites.ts'
import type { AppState } from '../state/AppContext.tsx'

type Shared = Pick<AppState, 'lang' | 'building' | 'selected' | 'routing' | 'from' | 'to' | 'stepFree'>

/**
 * Écrit l'état partageable dans une chaîne de requête.
 *
 * @param state État (ou portion d'état) de l'application.
 * @returns Chaîne commençant par « ? », ou vide.
 * @example toQuery({ lang: "en", building: "tache", selected: "RDC:B-0250", routing: false, from: null, to: null, stepFree: false }) // "?lieu=RDC%3AB-0250&lang=en"
 */
export function toQuery(state: Shared): string {
  const query = new URLSearchParams()
  if (state.building !== DEFAULT_BUILDING) query.set('pavillon', state.building)
  if (state.routing) {
    if (state.from) query.set('de', state.from)
    if (state.to) query.set('vers', state.to)
    if (state.stepFree) query.set('sansmarches', '1')
  } else if (state.selected) query.set('lieu', state.selected)
  if (state.lang === 'en') query.set('lang', 'en')
  const text = query.toString()
  return text && `?${text}`
}

/**
 * Relit une chaîne de requête produite par toQuery.
 *
 * @param search Chaîne de requête de l'adresse.
 * @param browserLang Langue du navigateur, si l'adresse n'en précise pas.
 * @returns Portion d'état initiale.
 * @example fromQuery("?de=porte:6&vers=RDC:B-0280", "fr-CA").routing // true
 */
export function fromQuery(search: string, browserLang: string): Shared {
  const query = new URLSearchParams(search)
  const [from, to] = [query.get('de'), query.get('vers')]
  const lang = query.get('lang') ?? (browserLang.toLowerCase().startsWith('en') ? 'en' : 'fr')
  return {
    lang: lang === 'en' ? 'en' : 'fr',
    building: pavilionOf(query.get('pavillon')).id,
    selected: from || to ? null : query.get('lieu'),
    routing: Boolean(from || to),
    from,
    to,
    stepFree: query.get('sansmarches') === '1',
  }
}
