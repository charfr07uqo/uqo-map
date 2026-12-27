/**
 * État global de l'application : langue, vue, étage, sélection et itinéraire.
 * L'itinéraire et l'index de recherche sont déduits de cet état.
 */
import { createContext, useContext, useEffect, useMemo, useReducer, type Dispatch, type ReactNode } from 'react'
import type { FloorId, Kiosk, SectorId } from '../../shared/types.ts'
import type { ViewMode } from '../map/MapEngine.ts'
import { STRINGS, type Lang, type Strings } from '../i18n/strings.ts'
import { buildDirections, type Direction } from '../utils/directions.ts'
import { kioskPlace, type CampusMap } from '../utils/campus.ts'
import type { Point } from '../utils/geometry.ts'
import type { Route, Router } from '../utils/routing.ts'
import { buildSearchIndex, type Place, type SearchIndex } from '../utils/search.ts'

/** Destination spéciale : les toilettes les plus proches du départ. */
export const NEAREST_WASHROOM = 'proche:toilettes'

export type Focus =
  | { kind: 'home' }
  | { kind: 'space'; id: string }
  | { kind: 'point'; p: Point; radius?: number }
  | { kind: 'bounds'; bounds: [number, number, number, number] }

export interface AppState {
  lang: Lang
  view: ViewMode
  floor: FloorId
  spread: boolean
  sector: SectorId | null
  satellite: boolean
  selected: string | null
  routing: boolean
  from: string | null
  to: string | null
  stepFree: boolean
  /** Cadrage demandé à la carte ; un nouvel objet déclenche un mouvement. */
  focus: Focus | null
}

export type AppAction =
  | { type: 'lang'; lang: Lang }
  | { type: 'view'; view: ViewMode }
  | { type: 'floor'; floor: FloorId }
  | { type: 'dive'; floor: FloorId }
  | { type: 'spread' }
  | { type: 'satellite' }
  | { type: 'sector'; sector: SectorId | null }
  | { type: 'select'; place: Place | null; focus?: boolean }
  | { type: 'route'; from?: string | null; to?: string | null }
  | { type: 'swap' }
  | { type: 'stepFree'; value: boolean }
  | { type: 'closeRoute' }
  | { type: 'show'; floor: FloorId; focus: Focus }
  | { type: 'reset'; state: Partial<AppState> }

export const INITIAL_STATE: AppState = {
  lang: 'fr', view: '25d', floor: 'RDC', spread: true, sector: null, satellite: false, selected: null,
  routing: false, from: null, to: null, stepFree: false, focus: null,
}

function reducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'lang':
      return { ...state, lang: action.lang }
    case 'view':
      return { ...state, view: action.view }
    case 'floor':
      return { ...state, floor: action.floor, focus: null }
    case 'dive':
      return { ...state, floor: action.floor, view: '25d', focus: null }
    case 'spread':
      return { ...state, spread: !state.spread }
    case 'satellite':
      return { ...state, satellite: !state.satellite }
    case 'sector':
      return { ...state, sector: action.sector }
    case 'select': {
      const { place } = action
      if (!place) return { ...state, selected: null }
      const focus: Focus | null = action.focus === false ? null : place.type === 'space' ? { kind: 'space', id: place.id } : { kind: 'point', p: place.p }
      return { ...state, selected: place.id, routing: false, floor: place.floor, view: state.view === '3d' ? '25d' : state.view, focus }
    }
    case 'route':
      return {
        ...state,
        routing: true,
        selected: null,
        sector: null,
        from: action.from === undefined ? state.from : action.from,
        to: action.to === undefined ? state.to : action.to,
      }
    case 'swap':
      return { ...state, from: state.to === NEAREST_WASHROOM ? null : state.to, to: state.from }
    case 'stepFree':
      return { ...state, stepFree: action.value }
    case 'closeRoute':
      return { ...state, routing: false, from: null, to: null }
    case 'show':
      return { ...state, floor: action.floor, view: state.view === '3d' ? '25d' : state.view, focus: action.focus }
    case 'reset':
      return { ...INITIAL_STATE, lang: state.lang, focus: { kind: 'home' }, ...action.state }
  }
}

export interface RouteInfo {
  route: Route | null
  from: Place | null
  to: Place | null
  directions: Direction[]
  /** Vrai si les deux extrémités sont choisies. */
  ready: boolean
}

interface AppValue {
  state: AppState
  dispatch: Dispatch<AppAction>
  campus: CampusMap
  index: SearchIndex
  router: Router
  t: Strings
  route: RouteInfo
  kiosk: Kiosk | null
  /** Retrouve un lieu, une borne ou une porte par identifiant. */
  findPlace: (id: string | null) => Place | null
}

const AppContext = createContext<AppValue | null>(null)

/** Donne accès à l'état global ; à utiliser sous AppProvider. */
export function useApp(): AppValue {
  const value = useContext(AppContext)
  if (!value) throw new Error('useApp doit être utilisé dans AppProvider')
  return value
}

interface ProviderProps {
  campus: CampusMap
  router: Router
  initial: Partial<AppState>
  kiosk: Kiosk | null
  children: ReactNode
}

export function AppProvider({ campus, router, initial, kiosk, children }: ProviderProps) {
  const [state, dispatch] = useReducer(reducer, { ...INITIAL_STATE, ...initial })
  const index = useMemo(() => buildSearchIndex(campus), [campus])
  const findPlace = useMemo(() => {
    return (id: string | null): Place | null => {
      if (!id) return null
      const known = campus.kiosks.get(id.replace(/^borne:/, ''))
      if (id.startsWith('borne:') && known) return kioskPlace(campus.building, known)
      return campus.places.get(id) ?? null
    }
  }, [campus])

  const route = useMemo<RouteInfo>(() => {
    const from = findPlace(state.from)
    const nearest = state.to === NEAREST_WASHROOM
    let to = findPlace(state.to)
    const empty = { route: null, from, to, directions: [], ready: false }
    if (!state.routing || !from || !(to || nearest)) return empty
    const washrooms = nearest ? [...campus.places.values()].filter((place) => place.kind === 'washroom') : []
    const found = router.find(from.node, nearest ? washrooms.map((place) => place.node) : [to!.node], state.stepFree)
    if (nearest && found) to = washrooms.find((place) => place.node === found.target) ?? null
    return { route: found, from, to, directions: found ? buildDirections(campus, found, from, to) : [], ready: true }
  }, [campus, router, findPlace, state.routing, state.from, state.to, state.stepFree])

  // à chaque nouvel itinéraire, montrer l'étage de départ et le premier tronçon
  useEffect(() => {
    const part = route.route?.parts[0]
    if (part?.type !== 'walk') return
    const xs = part.points.map((p) => p[0])
    const ys = part.points.map((p) => p[1])
    const margin = 9
    const bounds: [number, number, number, number] = [Math.min(...xs) - margin, Math.min(...ys) - margin, Math.max(...xs) + margin, Math.max(...ys) + margin]
    dispatch({ type: 'show', floor: part.floor, focus: { kind: 'bounds', bounds } })
  }, [route.route])

  useEffect(() => {
    document.documentElement.lang = state.lang === 'fr' ? 'fr-CA' : 'en-CA'
    document.title = `${STRINGS[state.lang].title} | UQO`
  }, [state.lang])

  const value = useMemo<AppValue>(
    () => ({ state, dispatch, campus, index, router, t: STRINGS[state.lang], route, kiosk, findPlace }),
    [state, campus, index, router, route, kiosk, findPlace],
  )
  return <AppContext value={value}>{children}</AppContext>
}
