/** Formulaire de modification d'un local : numéro, noms, mots-clés, visibilité. */
import { useState, type FormEvent } from 'react'
import type { Overrides, Space, SpaceOverride } from '../../shared/types.ts'
import { Icon } from '../components/Icon.tsx'
import { SectorBadge } from '../components/PlaceRow.tsx'
import { useApp } from '../state/AppContext.tsx'
import { floorName } from '../utils/format.ts'
import { api } from './api.ts'

interface SpaceEditorProps {
  /** Local tel que tiré des plans ou dessiné dans l'éditeur, avant modification de sa fiche. */
  original: Space
  change: SpaceOverride | undefined
  onSaved: (overrides: Overrides) => void
  onError: (error: unknown) => void
  onClose: () => void
  /** Ouvre l'éditeur de plan sur ce local. */
  onShape: () => void
}

export function SpaceEditor({ original, change, onSaved, onError, onClose, onShape }: SpaceEditorProps) {
  const { state, campus, t } = useApp()
  const [code, setCode] = useState(change?.code ?? original.code ?? '')
  const [fr, setFr] = useState(change?.label?.fr ?? original.label?.fr ?? '')
  const [en, setEn] = useState(change?.label?.en ?? original.label?.en ?? '')
  const [keywords, setKeywords] = useState(change?.keywords ?? original.keywords ?? '')
  const [hidden, setHidden] = useState(change?.hidden ?? false)
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved'>('idle')

  const run = async (task: () => Promise<Overrides>) => {
    setStatus('saving')
    try {
      onSaved(await task())
      setStatus('saved')
      return true
    } catch (error) {
      setStatus('idle')
      onError(error)
      return false
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    // seules les valeurs différentes du plan sont enregistrées
    const next: SpaceOverride = {}
    if (code.trim() !== (original.code ?? '')) next.code = code
    if (fr.trim() !== (original.label?.fr ?? '') || en.trim() !== (original.label?.en ?? '')) next.label = { fr, en }
    if (keywords.trim() !== (original.keywords ?? '')) next.keywords = keywords
    if (hidden) next.hidden = true
    void run(() => api.saveSpace(campus.pavilion.id, original.id, next))
  }

  const restore = async () => {
    if (!(await run(() => api.resetSpace(campus.pavilion.id, original.id)))) return
    setCode(original.code ?? '')
    setFr(original.label?.fr ?? '')
    setEn(original.label?.en ?? '')
    setKeywords(original.keywords ?? '')
    setHidden(false)
  }

  const edit = <T,>(set: (value: T) => void) => (value: T) => {
    set(value)
    setStatus('idle')
  }

  return (
    <form className="form" onSubmit={submit}>
      <p className="form__title">
        <SectorBadge sector={original.sector} />
        <span>
          {t.planCode}
          {t.colon}
          <strong>{original.code ?? t.unnamed}</strong>, {floorName(campus, original.floor, state.lang, true)}
        </span>
      </p>
      <label>
        {t.code}
        <input value={code} maxLength={20} required={Boolean(original.code)} onChange={(event) => edit(setCode)(event.target.value)} />
      </label>
      <label>
        {t.labelFr}
        <input value={fr} maxLength={80} lang="fr" onChange={(event) => edit(setFr)(event.target.value)} />
      </label>
      <label>
        {t.labelEn}
        <input value={en} maxLength={80} lang="en" onChange={(event) => edit(setEn)(event.target.value)} />
        <small>{t.labelHint}</small>
      </label>
      <label>
        {t.keywords}
        <input value={keywords} maxLength={200} onChange={(event) => edit(setKeywords)(event.target.value)} />
        <small>{t.keywordsHint}</small>
      </label>
      <label className="check">
        <input type="checkbox" checked={hidden} onChange={(event) => edit(setHidden)(event.target.checked)} /> {t.hide}
      </label>
      <div className="form__actions">
        <button type="submit" className="button button--primary" disabled={status === 'saving'}>
          {status === 'saving' ? t.saving : t.save}
        </button>
        <button type="button" className="button" onClick={onClose}>
          {t.close}
        </button>
      </div>
      <p role="status" className="form__status">
        {status === 'saved' && t.saved}
      </p>
      <button type="button" className="link-button" onClick={onShape}>
        <Icon name="cursor" size={18} /> {t.plan.editShape}
      </button>
      {change && (
        <button type="button" className="link-button" disabled={status === 'saving'} onClick={() => void restore()}>
          {t.reset}
        </button>
      )}
    </form>
  )
}
