/**
 * Interface pour téléphone : carte plein écran et panneau glissant en bas,
 * à trois hauteurs (aperçu, moitié, plein).
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { BuildingCard } from '../components/BuildingCard.tsx'
import { BuildingSelect } from '../components/BuildingSelect.tsx'
import { FloorSwitch, LangToggle, Logo, SectorLegend, ViewSwitch, ZoomControls } from '../components/MapControls.tsx'
import { MapView, type MapHandle } from '../components/MapView.tsx'
import { PlaceCard } from '../components/PlaceCard.tsx'
import { QuickPicks } from '../components/QuickPicks.tsx'
import { RoutePanel } from '../components/RoutePanel.tsx'
import { SearchBox } from '../components/SearchBox.tsx'
import { usePick } from '../hooks/usePick.ts'
import { useApp } from '../state/AppContext.tsx'
import type { Place } from '../utils/search.ts'

type Snap = 'peek' | 'half' | 'full'
const HEADER = 52
const PEEK = 116

export function MobileLayout() {
  const { state, dispatch, openBuilding, campus, findPlace, route, t } = useApp()
  const map = useRef<MapHandle>(null)
  const [yaw, setYaw] = useState(0)
  const [snap, setSnap] = useState<Snap>('peek')
  const [viewport, setViewport] = useState(innerHeight)
  const [drag, setDrag] = useState<number | null>(null)
  const start = useRef({ y: 0, height: 0 })
  const pick = usePick()
  const selected = findPlace(state.selected)

  useEffect(() => {
    const update = () => setViewport(innerHeight)
    addEventListener('resize', update)
    return () => removeEventListener('resize', update)
  }, [])

  // la hauteur du panneau suit ce qu'il contient
  useEffect(() => {
    if (state.routing) setSnap('half')
    else setSnap(state.selected || !campus.hasPlan ? 'half' : 'peek')
  }, [state.routing, route.ready, state.selected, campus.hasPlan])

  const heights = useMemo<Record<Snap, number>>(
    () => ({ peek: PEEK, half: Math.round(Math.min(viewport * 0.42, state.routing ? 420 : 300)), full: viewport - HEADER - 12 }),
    [viewport, state.routing],
  )
  const height = drag ?? heights[snap]
  const settled = Math.min(heights[snap], heights.half)
  const padding = useMemo(() => ({ left: 10, right: 62, top: HEADER + 56, bottom: settled + 14 }), [settled])

  const release = () => {
    if (drag === null) return
    const nearest = (Object.keys(heights) as Snap[]).reduce((a, b) => (Math.abs(heights[b] - drag) < Math.abs(heights[a] - drag) ? b : a))
    setSnap(nearest)
    setDrag(null)
  }
  const handle = {
    onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId)
      start.current = { y: event.clientY, height }
    },
    onPointerMove: (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
      const moved = start.current.y - event.clientY
      if (drag !== null || Math.abs(moved) > 6) setDrag(Math.min(Math.max(start.current.height + moved, PEEK), heights.full))
    },
    onPointerUp: release,
    onPointerCancel: release,
    onClick: () => {
      if (Math.abs(height - start.current.height) < 6) setSnap(snap === 'peek' ? 'half' : snap === 'half' ? 'full' : 'peek')
    },
  }

  const select = (place: Place) => {
    dispatch({ type: 'select', place })
    setSnap('half')
  }

  return (
    <div className="mobile">
      <header className="bar">
        <Logo />
        <h1 className="visually-hidden">{t.title}</h1>
        <BuildingSelect />
        <LangToggle />
      </header>
      <main className="stage">
        <MapView ref={map} padding={padding} covered={settled} onYaw={setYaw} onPick={pick} onBuilding={openBuilding} />
        <div className="stage__view">
          <ViewSwitch />
        </div>
        <div className="stage__floors">
          <FloorSwitch />
        </div>
        {snap !== 'full' && (
          <div className="stage__zoom" style={{ bottom: height + 14 }}>
            <ZoomControls map={map} yaw={yaw} />
          </div>
        )}
      </main>
      <section className={`sheet${drag === null ? ' sheet--settled' : ''}`} style={{ height }}>
        <button type="button" className="sheet__handle" aria-label={t.title} aria-expanded={snap !== 'peek'} {...handle} />
        <div className="sheet__content">
          {!campus.hasPlan ? (
            <BuildingCard />
          ) : state.routing ? (
            <RoutePanel onShow={() => setSnap('peek')} onType={() => setSnap('full')} />
          ) : (
            <SearchBox label={t.search} onSelect={select} onFocus={() => setSnap('full')}>
              {selected ? (
                <PlaceCard key={selected.id} place={selected} />
              ) : (
                <>
                  <SectorLegend />
                  <QuickPicks onSelect={select} />
                </>
              )}
            </SearchBox>
          )}
        </div>
      </section>
    </div>
  )
}
