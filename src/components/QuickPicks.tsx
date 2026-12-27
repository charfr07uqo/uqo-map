/** Raccourcis vers les destinations les plus demandées. */
import { NEAREST_WASHROOM, useApp } from '../state/AppContext.tsx'
import { floorName, placeTitle } from '../utils/format.ts'
import type { Place } from '../utils/search.ts'
import { Icon } from './Icon.tsx'
import type { IconName } from './iconPaths.ts'

/** Raccourcis de chaque pavillon. */
const PICKS: Record<string, { id: string; icon: IconName }[]> = {
  tache: [
    { id: 'RDC:B-0226', icon: 'food' },
    { id: '1:B-1220', icon: 'book' },
    { id: 'RDC:B-0250', icon: 'sport' },
    { id: 'RDC:B-0280', icon: 'water' },
    { id: 'RDC:D-0443', icon: 'stage' },
    { id: 'RDC:B-0240', icon: 'pin' },
    { id: 'RDC:B-0224', icon: 'food' },
  ],
}

export function QuickPicks({ onSelect }: { onSelect: (place: Place) => void }) {
  const { state, dispatch, campus, t } = useApp()
  return (
    <section className="picks" aria-label={t.quick}>
      <h2>{t.quick}</h2>
      <ul>
        <li>
          <button type="button" onClick={() => dispatch({ type: 'route', to: NEAREST_WASHROOM })}>
            <Icon name="washroom" size={24} />
            <span>{t.nearestWashroom}</span>
          </button>
        </li>
        {(PICKS[campus.pavilion.id] ?? []).map(({ id, icon }) => {
          const place = campus.places.get(id)
          if (!place) return null
          const name = place.name?.[state.lang]
          return (
            <li key={id}>
              <button type="button" onClick={() => onSelect(place)}>
                <Icon name={icon} size={24} />
                <span>{name ?? placeTitle(place, state.lang)}</span>
                <small>{name ? `${place.code}, ${floorName(campus, place.floor, state.lang, true)}` : floorName(campus, place.floor, state.lang)}</small>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
