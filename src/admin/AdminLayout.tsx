/** Section d'administration : connexion, puis locaux et bornes à côté de la carte. */
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { BUILDINGS } from '../../shared/sites.ts'
import { NO_CHANGES, type Overrides, type Space } from '../../shared/types.ts'
import { Icon } from '../components/Icon.tsx'
import { FloorSwitch, LangToggle, Logo, ViewSwitch, ZoomControls } from '../components/MapControls.tsx'
import { MapView, type MapHandle } from '../components/MapView.tsx'
import { SectorBadge } from '../components/PlaceRow.tsx'
import { hasPlan } from '../data/load.ts'
import { useApp } from '../state/AppContext.tsx'
import { floorName } from '../utils/format.ts'
import { searchPlaces } from '../utils/search.ts'
import { codeKey, foldText } from '../utils/text.ts'
import { api } from './api.ts'
import { ErrorMessage } from './ErrorMessage.tsx'
import { KioskEditor, type KioskDraft } from './KioskEditor.tsx'
import { PlanEditor } from './plan/PlanEditor.tsx'
import { usePlanDrafts } from './plan/usePlanDrafts.ts'
import { SpaceEditor } from './SpaceEditor.tsx'

const PADDING = { left: 24, right: 84, top: 24, bottom: 24 }

interface AdminProps {
  overrides: Overrides
  onSaved: (overrides: Overrides) => void
}

export function AdminLayout(props: AdminProps) {
  const { state, campus, t } = useApp()
  const [admin, setAdmin] = useState<boolean | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api.session().then(
      (session) => setAdmin(session.admin),
      () => {
        setAdmin(false)
        setError('network')
      },
    )
  }, [])

  const onError = (cause: unknown) => {
    const code = cause instanceof Error ? cause.message : 'unknown'
    setError(code)
    if (code === 'login_required') setAdmin(false)
  }

  return (
    <div className="desktop admin">
      <header className="bar">
        <Logo />
        <h1>
          {t.admin} <span>{campus.pavilion.name[state.lang]}</span>
        </h1>
        <a className="bar__link" href="/">
          {t.seeMap}
        </a>
        {admin && (
          <button
            type="button"
            className="bar__link"
            onClick={() => {
              void api.logout().catch(onError)
              setAdmin(false)
            }}
          >
            {t.logout}
          </button>
        )}
        <LangToggle />
      </header>
      {admin === false ? <Login error={error} onError={onError} onLogin={() => { setError(''); setAdmin(true) }} /> : admin ? <Workspace key={state.building} {...props} error={error} onError={onError} clearError={() => setError('')} /> : null}
    </div>
  )
}

function Login({ error, onError, onLogin }: { error: string; onError: (error: unknown) => void; onLogin: () => void }) {
  const { t } = useApp()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    try {
      await api.login(password)
      onLogin()
    } catch (cause) {
      onError(cause)
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="login">
      <form className="form" onSubmit={(event) => void submit(event)}>
        <h2>{t.admin}</h2>
        <label>
          {t.password}
          <input type="password" autoComplete="current-password" value={password} required autoFocus onChange={(event) => setPassword(event.target.value)} />
        </label>
        <button type="submit" className="button button--primary" disabled={busy}>
          {t.login}
        </button>
        <ErrorMessage code={error} />
      </form>
    </main>
  )
}

function Workspace({ overrides, onSaved, error, onError, clearError }: AdminProps & { error: string; onError: (error: unknown) => void; clearError: () => void }) {
  const { state, dispatch, openBuilding, campus, index, t } = useApp()
  const changes = overrides.buildings[campus.pavilion.id] ?? NO_CHANGES
  const map = useRef<MapHandle>(null)
  const [yaw, setYaw] = useState(0)
  const [tab, setTab] = useState<'rooms' | 'plan' | 'kiosks'>('rooms')
  const drafts = usePlanDrafts(campus.pavilion.id, campus.plans, state.floor, changes, onSaved)
  const [query, setQuery] = useState('')
  const [onlyChanged, setOnlyChanged] = useState(false)
  const [draft, setDraft] = useState<KioskDraft | null>(null)
  const originals = useMemo(() => new Map(campus.building.spaces.map((space) => [space.id, space])), [campus.building])

  // les locaux masqués n'ont plus de fiche publique : la liste part des espaces
  const rows = useMemo<Space[]>(() => {
    const all = [...campus.spaces.values()].filter((space) => space.code || space.label)
    const key = codeKey(query)
    const text = foldText(query)
    const ranked = query ? searchPlaces(index, query, 200).flatMap((place) => campus.spaces.get(place.id) ?? []) : []
    const seen = new Set(ranked.map((space) => space.id))
    const others = all.filter(
      (space) =>
        !seen.has(space.id) &&
        (!query || (key && (codeKey(space.code ?? '').includes(key) || codeKey(originals.get(space.id)?.code ?? '').includes(key))) || (text && foldText(`${space.label?.fr ?? ''} ${space.label?.en ?? ''}`).includes(text))),
    )
    others.sort((a, b) => (a.code ?? '').localeCompare(b.code ?? ''))
    return [...ranked, ...others].filter((space) => !onlyChanged || changes.spaces[space.id]).slice(0, 120)
  }, [campus, index, originals, changes, query, onlyChanged])

  const editing = state.selected ? originals.get(state.selected) : undefined
  const choose = (space: Space | null, focus: boolean) => {
    clearError()
    dispatch({
      type: 'select',
      focus,
      place: space && { id: space.id, type: 'space', code: space.code ?? '', name: space.label ?? null, floor: space.floor, sector: space.sector, kind: space.kind, p: space.center, node: space.node },
    })
  }
  const here = useMemo(() => (tab === 'kiosks' && draft?.p && draft.floor ? { floor: draft.floor, p: draft.p } : null), [tab, draft?.p, draft?.floor])

  const planned = [...BUILDINGS.values()].filter((building) => hasPlan(building.id))
  const tabs = (
    <>
        {planned.length > 1 && (
          <label className="form">
            <span>{t.pavilion}</span>
            <select
              value={state.building}
              onChange={(event) => {
                if (!drafts.dirty.length || confirm(t.plan.discardConfirm)) openBuilding(event.target.value)
              }}
            >
              {planned.map((building) => (
                <option key={building.id} value={building.id}>
                  {building.name[state.lang]}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="segmented segmented--wide" role="group">
          {(['rooms', 'plan', 'kiosks'] as const).map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={tab === name}
              onClick={() => {
                setTab(name)
                setDraft(null)
                choose(null, false)
              }}
            >
              {name === 'plan' ? t.planTab : t[name]}
              {name === 'plan' && drafts.dirty.length > 0 && <span className="dot" />}
            </button>
          ))}
        </div>
    </>
  )
  if (tab === 'plan')
    return (
      <PlanEditor
        tabs={tabs}
        drafts={drafts}
        error={error}
        onError={onError}
        clearError={clearError}
        start={state.selected}
        onRename={(space) => {
          setTab('rooms')
          choose(space, true)
        }}
      />
    )

  return (
    <>
      <aside className="panel">
        {tabs}
        <ErrorMessage code={error} />
        {tab === 'kiosks' ? (
          <KioskEditor taken={overrides.kiosks} draft={draft} onDraft={(next) => { clearError(); setDraft(next) }} onSaved={onSaved} onError={onError} />
        ) : editing ? (
          <SpaceEditor key={editing.id} original={editing} change={changes.spaces[editing.id]} onSaved={(next) => { clearError(); onSaved(next) }} onError={onError} onClose={() => choose(null, false)} onShape={() => { clearError(); setTab('plan') }} />
        ) : (
          <>
            <div className="search__field">
              <Icon name="search" />
              <input type="search" aria-label={t.search} placeholder={t.search} value={query} onChange={(event) => setQuery(event.target.value)} />
            </div>
            <label className="check">
              <input type="checkbox" checked={onlyChanged} onChange={(event) => setOnlyChanged(event.target.checked)} /> {t.onlyChanged}
            </label>
            <p className="hint">{t.adminHint}</p>
            <ul className="results">
              {rows.map((space) => (
                <li key={space.id}>
                  <button type="button" className="place-row" onClick={() => choose(space, true)}>
                    <SectorBadge sector={space.sector} />
                    <span className="place-row__text">
                      <strong>{space.code ?? t.unnamed}</strong>
                      {space.label && <span>{space.label[state.lang]}</span>}
                    </span>
                    <span className="place-row__floor">
                      {floorName(campus, space.floor, state.lang)}
                      {changes.spaces[space.id] && <em>{space.hidden ? t.hidden : t.changed}</em>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </aside>
      <main className="stage">
        <MapView
          ref={map}
          padding={PADDING}
          onYaw={setYaw}
          here={here}
          onPick={(space, floor, p) => {
            if (tab === 'kiosks') {
              if (draft) setDraft({ ...draft, floor, p: [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100] })
            } else choose(space, false)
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
      </main>
    </>
  )
}
