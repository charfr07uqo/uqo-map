/** Liste et formulaire des bornes : nom, position sur la carte et orientation. */
import { useState, type FormEvent } from 'react'
import type { FloorId, Kiosk, Overrides } from '../../shared/types.ts'
import { Icon } from '../components/Icon.tsx'
import { useApp } from '../state/AppContext.tsx'
import { floorName } from '../utils/format.ts'
import type { Point } from '../utils/geometry.ts'
import { foldText } from '../utils/text.ts'
import { api } from './api.ts'

export interface KioskDraft {
  id: string
  name: string
  floor: FloorId | null
  p: Point | null
  heading: number
  isNew: boolean
}

interface KioskEditorProps {
  draft: KioskDraft | null
  /** Bornes de tous les pavillons : leurs identifiants sont uniques. */
  taken: Kiosk[]
  onDraft: (draft: KioskDraft | null) => void
  onSaved: (overrides: Overrides) => void
  onError: (error: unknown) => void
}

export function KioskEditor({ draft, taken, onDraft, onSaved, onError }: KioskEditorProps) {
  const { state, dispatch, campus, t } = useApp()
  const [saving, setSaving] = useState(false)
  const kiosks = [...campus.kiosks.values()]

  const open = (kiosk: Kiosk) => {
    onDraft({ ...kiosk, isNew: false })
    dispatch({ type: 'show', floor: kiosk.floor, focus: { kind: 'point', p: kiosk.p } })
  }

  const run = async (task: () => Promise<Overrides>) => {
    setSaving(true)
    try {
      onSaved(await task())
      onDraft(null)
    } catch (error) {
      onError(error)
    } finally {
      setSaving(false)
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!draft) return
    if (!draft.floor || !draft.p) return onError(new Error('position_invalid'))
    if (draft.isNew && taken.some((kiosk) => kiosk.id === draft.id)) return onError(new Error('kiosk_id_taken'))
    const { id, name, floor, p, heading } = draft
    void run(() => api.saveKiosk({ id, name, building: campus.pavilion.id, floor, p, heading }))
  }

  if (!draft)
    return (
      <div className="kiosk-list">
        <button type="button" className="button button--primary" onClick={() => onDraft({ id: '', name: '', floor: null, p: null, heading: 0, isNew: true })}>
          <Icon name="plus" /> {t.addKiosk}
        </button>
        {!kiosks.length && <p className="empty">{t.noKiosk}</p>}
        <ul className="results">
          {kiosks.map((kiosk) => (
            <li key={kiosk.id}>
              <button type="button" className="place-row" onClick={() => open(kiosk)}>
                <span className="here-badge">
                  <Icon name="kiosk" size={18} />
                </span>
                <span className="place-row__text">
                  <strong>{kiosk.name}</strong>
                  <span>/borne/{kiosk.id}</span>
                </span>
                <span className="place-row__floor">{floorName(campus, kiosk.floor, state.lang)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    )

  return (
    <form className="form" onSubmit={submit}>
      <label>
        {t.kioskName}
        <input
          value={draft.name}
          maxLength={60}
          required
          autoFocus
          onChange={(event) => {
            const name = event.target.value
            // l'identifiant suit le nom tant que la borne n'existe pas
            onDraft({ ...draft, name, id: draft.isNew ? foldText(name).replace(/ /g, '-').slice(0, 40) : draft.id })
          }}
        />
      </label>
      <label>
        {t.kioskId}
        <input value={draft.id} pattern="[a-z0-9][a-z0-9\-]{0,39}" required readOnly={!draft.isNew} onChange={(event) => onDraft({ ...draft, id: event.target.value })} />
        <small>{t.kioskIdHint}</small>
      </label>
      <p className={draft.p ? 'placed' : 'placed placed--missing'}>
        <Icon name="pin" />
        {draft.p && draft.floor ? `${t.kioskPlaced}${t.colon}${floorName(campus, draft.floor, state.lang)}` : t.kioskPosition}
      </p>
      <label>
        {`${t.kioskHeading}${t.colon}${draft.heading}°`}
        <span className="heading">
          <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true" style={{ transform: `rotate(${draft.heading}deg)` }}>
            <path d="M12 2l6 18-6-4-6 4z" fill="#006085" />
          </svg>
          <input type="range" min={0} max={345} step={15} value={draft.heading} onChange={(event) => onDraft({ ...draft, heading: Number(event.target.value) })} />
        </span>
        <small>{t.kioskHeadingHint}</small>
      </label>
      <div className="form__actions">
        <button type="submit" className="button button--primary" disabled={saving}>
          {saving ? t.saving : t.save}
        </button>
        <button type="button" className="button" onClick={() => onDraft(null)}>
          {t.cancel}
        </button>
      </div>
      {!draft.isNew && (
        <p className="form__links">
          <a href={`/borne/${draft.id}`} target="_blank" rel="noreferrer">
            {t.kioskOpen}
          </a>
          <button type="button" className="link-button link-button--danger" disabled={saving} onClick={() => confirm(t.removeConfirm) && void run(() => api.removeKiosk(draft.id))}>
            {t.remove}
          </button>
        </p>
      )}
    </form>
  )
}
