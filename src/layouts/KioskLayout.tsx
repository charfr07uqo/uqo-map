/**
 * Interface pour grande borne tactile en portrait : carte en haut, grandes
 * touches en bas, « Vous êtes ici », code QR et remise à zéro automatique.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Floor, Kiosk } from '../../shared/types.ts'
import { Icon } from '../components/Icon.tsx'
import { FloorSwitch, LangToggle, Logo, SectorLegend, ViewSwitch, ZoomControls } from '../components/MapControls.tsx'
import { MapView, type MapHandle } from '../components/MapView.tsx'
import { QrCode } from '../components/QrCode.tsx'
import { QuickPicks } from '../components/QuickPicks.tsx'
import { ResultList } from '../components/SearchBox.tsx'
import { RouteSummary, Steps } from '../components/Steps.tsx'
import { TouchKeyboard } from '../components/TouchKeyboard.tsx'
import { useIdle } from '../hooks/useIdle.ts'
import { NEAREST_WASHROOM, useApp, type AppState } from '../state/AppContext.tsx'
import { placeLine } from '../utils/format.ts'
import { searchPlaces, type Place } from '../utils/search.ts'
import { toQuery } from '../utils/url.ts'

type Bounds = [number, number, number, number]

const IDLE_SECONDS = 60
const WARNING_SECONDS = 15
const PADDING = { left: 20, right: 130, top: 110, bottom: 90 }

/** Taille du texte de la carte selon la taille réelle de l'écran. */
const screenScale = () => Math.max(1.2, (Math.min(innerWidth, innerHeight * 0.62) / 1080) * 1.75)

/** Cadre autour de la borne, ramené vers le bâtiment pour ne pas montrer de vide. */
function surroundings(kiosk: Kiosk, floor: Floor): Bounds {
  const outline = floor.outline.flat(2)
  const window = ([axis, half]: [0 | 1, number]): [number, number] => {
    const values = outline.filter((_, i) => i % 2 === axis)
    const [low, high] = values.reduce(([a, b], value) => [Math.min(a, value), Math.max(b, value)], [Infinity, -Infinity])
    const start = Math.max(low, Math.min(kiosk.p[axis] - half, high - 2 * half))
    return [start, Math.min(start + 2 * half, high)]
  }
  const [[x0, x1], [y0, y1]] = [window([0, 52]), window([1, 42])]
  return [x0, y0, x1, y1]
}

export function KioskLayout() {
  const { state, dispatch, campus, index, kiosk, route, findPlace, t } = useApp()
  const map = useRef<MapHandle>(null)
  const [yaw, setYaw] = useState(0)
  const [searching, setSearching] = useState<'from' | 'to' | null>(null)
  const [query, setQuery] = useState('')
  const [scale] = useState(screenScale)
  const results = useMemo(() => searchPlaces(index, query, 30), [index, query])
  const origin = kiosk ? `borne:${kiosk.id}` : null

  const rest = useMemo<Partial<AppState>>(
    () => (kiosk ? { floor: kiosk.floor, from: origin, focus: { kind: 'bounds', bounds: surroundings(kiosk, campus.floors.get(kiosk.floor)!) } } : {}),
    [kiosk, origin, campus.floors],
  )
  const reset = useCallback(() => {
    dispatch({ type: 'reset', state: { ...rest, focus: rest.focus ? { ...rest.focus } : { kind: 'home' } } })
    setSearching(null)
    setQuery('')
  }, [dispatch, rest])
  useEffect(reset, [reset])

  // la personne suivante retrouve le français, langue de l'établissement
  const left = useIdle(true, IDLE_SECONDS, WARNING_SECONDS, () => {
    reset()
    dispatch({ type: 'lang', lang: 'fr' })
  })
  const busy = state.routing || searching !== null || query !== ''

  const go = useCallback(
    (place: Place) => {
      setQuery('')
      if (searching === 'from') {
        dispatch({ type: 'route', from: place.id })
        setSearching(null)
        return
      }
      dispatch({ type: 'route', from: state.from ?? origin, to: place.id })
      // sans position fixe, il faut demander le point de départ
      setSearching(state.from ?? origin ? null : 'from')
    },
    [dispatch, origin, searching, state.from],
  )

  const here = useMemo(() => (kiosk ? { floor: kiosk.floor, p: kiosk.p, text: t.here } : null), [kiosk, t])
  const destination = state.to === NEAREST_WASHROOM ? t.nearestWashroom : route.to ? placeLine(route.to, state.lang) : ''
  const phoneUrl = location.origin + import.meta.env.BASE_URL + toQuery(state)
  const reachable = !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
  const askingFrom = state.routing && !state.from

  return (
    <div className="kiosk" onContextMenu={(event) => event.preventDefault()}>
      <header className="bar">
        <Logo />
        <h1>{campus.pavilion.name[state.lang]}</h1>
        <LangToggle />
      </header>
      <main className="stage">
        <MapView
          ref={map}
          padding={PADDING}
          textScale={scale}
          heading={kiosk?.heading ?? 0}
          here={here}
          onYaw={setYaw}
          onPick={(space) => {
            const place = space && findPlace(space.id)
            if (place) go(place)
          }}
        />
        <div className="stage__view">
          <ViewSwitch />
        </div>
        <div className="stage__floors">
          <FloorSwitch />
        </div>
        <div className="stage__zoom">
          <ZoomControls map={map} yaw={yaw} />
        </div>
        <div className="stage__legend">
          <SectorLegend />
        </div>
      </main>
      <section className="kiosk__panel">
        {searching || askingFrom ? (
          <>
            <div className="kiosk__field" role="status">
              <Icon name="search" size={38} />
              <span className={query ? '' : 'placeholder'}>{query || (searching === 'from' || askingFrom ? t.chooseFrom : t.search)}</span>
              <button type="button" className="icon-button" aria-label={t.close} onClick={reset}>
                <Icon name="close" size={38} />
              </button>
            </div>
            <div className="kiosk__results">{query.trim() ? <ResultList query={query} results={results} onSelect={go} /> : <p className="hint">{t.searchHint}</p>}</div>
            <TouchKeyboard value={query} onChange={setQuery} />
          </>
        ) : state.routing ? (
          <>
            <header className="kiosk__route">
              <h2>{destination}</h2>
              <button type="button" className="button button--primary" onClick={reset}>
                <Icon name="search" size={30} /> {t.newSearch}
              </button>
            </header>
            <div className="kiosk__columns">
              <div className="kiosk__steps">
                <RouteSummary route={route} />
                {route.route && <Steps route={route} />}
              </div>
              <div className="kiosk__side">
                <button type="button" className="toggle" aria-pressed={state.stepFree} onClick={() => dispatch({ type: 'stepFree', value: !state.stepFree })}>
                  <Icon name={state.stepFree ? 'check' : 'stepfree'} size={34} /> {t.stepFree}
                </button>
                {reachable && route.route && (
                  <figure>
                    <QrCode url={phoneUrl} label={t.continueOnPhone} />
                    <figcaption>
                      <strong>{t.continueOnPhone}</strong> {t.scan}
                    </figcaption>
                  </figure>
                )}
              </div>
            </div>
          </>
        ) : (
          <>
            <button type="button" className="kiosk__search" onClick={() => setSearching('to')}>
              <Icon name="search" size={44} /> {t.touchToSearch}
            </button>
            <QuickPicks onSelect={go} />
          </>
        )}
      </section>
      {left !== null && busy && (
        <div className="kiosk__idle" role="alertdialog" aria-label={t.stillThere}>
          <div>
            <h2>{t.stillThere}</h2>
            <p>{t.resetIn(left)}</p>
            <button type="button" className="button button--primary">
              {t.continue}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
