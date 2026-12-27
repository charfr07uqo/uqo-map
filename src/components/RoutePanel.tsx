/** Panneau d'itinéraire : choix du départ et de l'arrivée, options, consignes. */
import { useState } from 'react'
import { NEAREST_WASHROOM, useApp } from '../state/AppContext.tsx'
import { placeLine } from '../utils/format.ts'
import { Icon } from './Icon.tsx'
import { SearchBox } from './SearchBox.tsx'
import { RouteSummary, Steps } from './Steps.tsx'

type End = 'from' | 'to'

export function RoutePanel({ onShow, onType }: { onShow?: () => void; onType?: () => void }) {
  const { state, dispatch, route, findPlace, t } = useApp()
  const [editing, setEditing] = useState<End | null>(null)
  const active: End | null = editing ?? (!state.from ? 'from' : !state.to ? 'to' : null)

  const text = (end: End): string => {
    if (state[end] === NEAREST_WASHROOM) return t.nearestWashroom
    const place = findPlace(state[end])
    return place ? placeLine(place, state.lang) : ''
  }

  const field = (end: End) =>
    active === end ? (
      <SearchBox
        key={end}
        label={end === 'from' ? t.chooseFrom : t.chooseTo}
        autoFocus={editing === end}
        onFocus={onType}
        onCancel={editing && state[end] ? () => setEditing(null) : undefined}
        onSelect={(place) => {
          dispatch({ type: 'route', [end]: place.id })
          setEditing(null)
        }}
      >
        {!state[end] && <p className="hint">{t.pickOnMap}</p>}
      </SearchBox>
    ) : (
      <button type="button" className="route__end" onClick={() => setEditing(end)}>
        <span>{end === 'from' ? t.from : t.to}</span>
        <strong>{text(end) || '…'}</strong>
      </button>
    )

  return (
    <section className="route" aria-label={t.route}>
      <header className="route__header">
        <h2>{t.route}</h2>
        <button type="button" className="icon-button" aria-label={t.close} onClick={() => dispatch({ type: 'closeRoute' })}>
          <Icon name="close" />
        </button>
      </header>
      <div className="route__ends">
        <div className="route__fields">
          {field('from')}
          {field('to')}
        </div>
        {state.from && state.to && !editing && state.to !== NEAREST_WASHROOM && (
          <button type="button" className="icon-button" aria-label={t.swap} onClick={() => dispatch({ type: 'swap' })}>
            <Icon name="swap" />
          </button>
        )}
      </div>
      <label className="check">
        <input type="checkbox" checked={state.stepFree} onChange={(event) => dispatch({ type: 'stepFree', value: event.target.checked })} />
        <Icon name="stepfree" /> {t.stepFree}
      </label>
      {!editing && (
        <>
          <RouteSummary route={route} />
          {route.route && <Steps route={route} onShow={onShow} />}
        </>
      )}
    </section>
  )
}
