/** Commandes posées sur la carte : vue, étages, zoom, boussole et secteurs. */
import type { RefObject } from 'react'
import { SITES } from '../../shared/sites.ts'
import type { SectorId } from '../../shared/types.ts'
import { FLOOR_SHORT } from '../i18n/strings.ts'
import type { ViewMode } from '../map/MapEngine.ts'
import { SECTORS } from '../map/palette.ts'
import { useApp } from '../state/AppContext.tsx'
import { floorName } from '../utils/format.ts'
import { Icon } from './Icon.tsx'
import type { MapHandle } from './MapView.tsx'

export function ViewSwitch() {
  const { state, dispatch, campus, t } = useApp()
  const views: [ViewMode, string][] = [['2d', t.view2d], ['25d', t.view25d]]
  if (campus.building.floors.length > 1) views.push(['3d', t.view3d])
  return (
    <div className="views">
      <button type="button" className="views__photo" aria-pressed={state.satellite} onClick={() => dispatch({ type: 'satellite' })}>
        {t.satellite}
      </button>
      <div className="segmented" role="group" aria-label={t.view}>
        {views.map(([view, label]) => (
          <button key={view} type="button" aria-pressed={state.view === view} onClick={() => dispatch({ type: 'view', view })}>
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}

export function FloorSwitch() {
  const { state, dispatch, campus, route, t } = useApp()
  if (campus.building.floors.length < 2) return null
  const visited = new Set(route.route?.parts.flatMap((part) => (part.type === 'walk' ? [part.floor] : [part.from, part.to])))
  return (
    <div className="floors" role="group" aria-label={t.floors}>
      <button type="button" className="floors__all" aria-pressed={state.view === '3d'} aria-label={t.wholeBuilding} title={t.wholeBuilding} onClick={() => dispatch({ type: 'view', view: state.view === '3d' ? '25d' : '3d' })}>
        <Icon name="layers" />
      </button>
      {[...campus.building.floors].reverse().map((floor) => (
        <button
          key={floor.id}
          type="button"
          aria-pressed={state.view !== '3d' && state.floor === floor.id}
          aria-label={floorName(campus, floor.id, state.lang)}
          title={floorName(campus, floor.id, state.lang)}
          className={visited.has(floor.id) ? 'floors__visited' : undefined}
          onClick={() => dispatch(state.view === '3d' ? { type: 'dive', floor: floor.id } : { type: 'floor', floor: floor.id })}
        >
          {FLOOR_SHORT[state.lang][floor.id]}
        </button>
      ))}
    </div>
  )
}

export function ZoomControls({ map, yaw }: { map: RefObject<MapHandle | null>; yaw: number }) {
  const { state, dispatch, campus, t } = useApp()
  const { north } = SITES.get(campus.pavilion.site)!
  return (
    <div className="zoom">
      {state.view === '3d' && (
        <button type="button" className="zoom__spread" onClick={() => dispatch({ type: 'spread' })}>
          {state.spread ? t.stack : t.spread}
        </button>
      )}
      <div className="stack">
        <button type="button" aria-label={t.north} title={t.north} onClick={() => map.current?.resetNorth()}>
          <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true" style={{ transform: `rotate(${north - yaw}deg)` }}>
            <path d="M12 2.500 16 12H8Z" fill="#E8462B" />
            <path d="M12 21.500 8 12h8Z" fill="#9FB1BB" />
          </svg>
        </button>
        <button type="button" aria-label={t.zoomIn} title={t.zoomIn} onClick={() => map.current?.zoomBy(1.5)}>
          <Icon name="plus" />
        </button>
        <button type="button" aria-label={t.zoomOut} title={t.zoomOut} onClick={() => map.current?.zoomBy(1 / 1.5)}>
          <Icon name="minus" />
        </button>
      </div>
    </div>
  )
}

export function SectorLegend() {
  const { state, dispatch, campus, t } = useApp()
  if (!campus.hasPlan) return null
  const known = new Set(campus.building.spaces.map((space) => space.sector))
  const present = new Set([...campus.spaces.values()].filter((space) => state.view === '3d' || space.floor === state.floor).map((space) => space.sector))
  return (
    <div className="legend" role="group" aria-label={t.sectors}>
      <span className="legend__title">{t.sectors}</span>
      {(Object.keys(SECTORS) as SectorId[]).filter((sector) => known.has(sector)).map((sector) => (
        <button
          key={sector}
          type="button"
          aria-pressed={state.sector === sector}
          aria-label={sector === 'R' ? t.rotunda : `${t.sector} ${sector}`}
          title={sector === 'R' ? t.rotunda : `${t.sector} ${sector}`}
          disabled={!present.has(sector)}
          style={{ background: SECTORS[sector].strong, color: SECTORS[sector].ink }}
          onClick={() => dispatch({ type: 'sector', sector: state.sector === sector ? null : sector })}
        >
          {sector}
        </button>
      ))}
    </div>
  )
}

export function LangToggle() {
  const { state, dispatch, t } = useApp()
  return (
    <button type="button" className="lang" lang={state.lang === 'fr' ? 'en' : 'fr'} aria-label={t.switchLangLabel} onClick={() => dispatch({ type: 'lang', lang: state.lang === 'fr' ? 'en' : 'fr' })}>
      {t.switchLang}
    </button>
  )
}

export function Logo() {
  return <img className="logo" src={`${import.meta.env.BASE_URL}brand/uqo-blanc.svg`} alt="Université du Québec en Outaouais" width="958" height="216" />
}
