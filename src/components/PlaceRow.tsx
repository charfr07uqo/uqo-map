/** Ligne d'un lieu dans une liste : numéro, nom, étage et secteur. */
import { SECTORS } from '../map/palette.ts'
import { useApp } from '../state/AppContext.tsx'
import { floorName, placeTitle } from '../utils/format.ts'
import type { Place } from '../utils/search.ts'
import { Icon } from './Icon.tsx'

export function SectorBadge({ sector }: { sector: Place['sector'] }) {
  if (!sector) return null
  const { strong, ink } = SECTORS[sector]
  return (
    <span className="sector-badge" style={{ background: strong, color: ink }}>
      {sector}
    </span>
  )
}

export function PlaceSummary({ place }: { place: Place }) {
  const { state, campus } = useApp()
  const title = placeTitle(place, state.lang)
  const name = place.name?.[state.lang]
  return (
    <>
      {place.type === 'entrance' ? <span className="door-badge">{place.code}</span> : place.sector ? <SectorBadge sector={place.sector} /> : <span className="here-badge"><Icon name="pin" size={18} /></span>}
      <span className="place-row__text">
        <strong>{title}</strong>
        {name && name !== title && <span>{name}</span>}
      </span>
      <span className="place-row__floor">{floorName(campus, place.floor, state.lang)}</span>
    </>
  )
}
