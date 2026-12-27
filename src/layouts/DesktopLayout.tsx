/** Interface pour ordinateur : panneau de recherche à gauche, carte à droite. */
import { useRef, useState } from 'react'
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

const PADDING = { left: 24, right: 84, top: 24, bottom: 64 }

export function DesktopLayout() {
  const { state, dispatch, openBuilding, campus, findPlace, t } = useApp()
  const map = useRef<MapHandle>(null)
  const [yaw, setYaw] = useState(0)
  const onPick = usePick()
  const selected = findPlace(state.selected)
  const select = (place: Place) => dispatch({ type: 'select', place })

  return (
    <div className="desktop">
      <header className="bar">
        <Logo />
        <h1>{t.title}</h1>
        <BuildingSelect />
        <LangToggle />
      </header>
      <aside className="panel">
        {!campus.hasPlan ? (
          <BuildingCard />
        ) : state.routing ? (
          <RoutePanel />
        ) : (
          <SearchBox label={t.search} onSelect={select} autoFocus>
            {selected ? (
              <PlaceCard key={selected.id} place={selected} />
            ) : (
              <>
                <p className="hint">{t.searchHint}</p>
                <QuickPicks onSelect={select} />
              </>
            )}
          </SearchBox>
        )}
      </aside>
      <main className="stage">
        <MapView ref={map} padding={PADDING} onYaw={setYaw} onPick={onPick} onBuilding={openBuilding} />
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
    </div>
  )
}
