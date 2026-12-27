/** Fiche du lieu sélectionné, avec les actions d'itinéraire. */
import { useState } from 'react'
import { useApp } from '../state/AppContext.tsx'
import { floorName, placeTitle } from '../utils/format.ts'
import type { Place } from '../utils/search.ts'
import { toQuery } from '../utils/url.ts'
import { Icon } from './Icon.tsx'
import { SectorBadge } from './PlaceRow.tsx'

export function PlaceCard({ place }: { place: Place }) {
  const { state, dispatch, campus, t } = useApp()
  const [copied, setCopied] = useState(false)
  const title = placeTitle(place, state.lang)
  const name = place.name?.[state.lang]
  const door = campus.building.entrances.find((item) => `porte:${item.number}` === place.id)
  const kind = place.type === 'entrance' ? (door?.automatic ? t.automaticDoor : t.door) : place.kind === 'kiosk' || place.kind === 'entrance' ? '' : t[place.kind]

  const copy = async () => {
    const url = location.origin + location.pathname + toQuery({ ...state, selected: place.id, routing: false })
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      prompt(t.share, url)
    }
  }

  return (
    <article className="card">
      <button type="button" className="icon-button card__close" aria-label={t.close} onClick={() => dispatch({ type: 'select', place: null })}>
        <Icon name="close" />
      </button>
      <h2>{title}</h2>
      {name && name !== title && <p className="card__name">{name}</p>}
      <p className="card__where">
        <SectorBadge sector={place.sector} />
        <span>
          {[place.sector && (place.sector === 'R' ? t.rotunda : `${t.sector} ${place.sector}`), floorName(campus, place.floor, state.lang), name && name !== title ? '' : kind].filter(Boolean).join(', ')}
        </span>
      </p>
      {campus.spaces.get(place.id)?.restricted && <p className="notice-restricted card__restricted">{t.restrictedPlace}</p>}
      <div className="card__actions">
        <button type="button" className="button button--primary" onClick={() => dispatch({ type: 'route', to: place.id })}>
          <Icon name="route" /> {t.directionsTo}
        </button>
        <button type="button" className="button" onClick={() => dispatch({ type: 'route', from: place.id })}>
          {t.directionsFrom}
        </button>
      </div>
      <button type="button" className="link-button" onClick={() => void copy()}>
        <Icon name={copied ? 'check' : 'share'} size={18} /> <span role="status">{copied ? t.shared : t.share}</span>
      </button>
    </article>
  )
}
