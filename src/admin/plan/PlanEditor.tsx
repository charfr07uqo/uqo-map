/**
 * Éditeur de plan : outils, propriétés de l'élément choisi et enregistrement,
 * à côté de la surface de dessin.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { doorKey, EMPTY_LAYOUT, type SectorId, type Space, type SpaceKind } from '../../../shared/types.ts'
import { Icon } from '../../components/Icon.tsx'
import { SectorBadge } from '../../components/PlaceRow.tsx'
import { FLOOR_SHORT } from '../../i18n/strings.ts'
import { SECTORS } from '../../map/palette.ts'
import { useApp } from '../../state/AppContext.tsx'
import { floorName } from '../../utils/format.ts'
import { distance } from '../../utils/geometry.ts'
import { isEmptyLayout, layoutFloor } from '../../utils/layout.ts'
import { describeRoom, EditError, isFixed, moveCorner, moveWall, removeCorner, removeDoor, removeRoom, restrictDoor, restrictSpace, squareRoom, vertex, wallOf, type Plan } from '../../utils/planEdits.ts'
import { codeKey } from '../../utils/text.ts'
import { ErrorMessage } from '../ErrorMessage.tsx'
import { PlanCanvas, type CanvasHandle, type Selection, type Tool } from './PlanCanvas.tsx'
import { useAccessCheck } from './useAccessCheck.ts'
import type { PlanDrafts } from './usePlanDrafts.ts'

const TOOLS = [['select', 'cursor'], ['room', 'room'], ['door', 'door'], ['split', 'split'], ['merge', 'merge'], ['corner', 'corner']] as const
const KINDS: SpaceKind[] = ['room', 'corridor', 'washroom']
/** Une porte aussi proche d'une entrée numérotée est cette entrée. */
const ENTRANCE_REACH = 3
const NUDGE = 0.1

interface PlanEditorProps {
  tabs: ReactNode
  drafts: PlanDrafts
  error: string
  onError: (error: unknown) => void
  clearError: () => void
  /** Local à montrer à l'ouverture. */
  start: string | null
  onRename: (space: Space) => void
}

export function PlanEditor({ tabs, drafts, error, onError, clearError, start, onRename }: PlanEditorProps) {
  const { state, dispatch, campus, t } = useApp()
  const { plan, change, undo, redo } = drafts
  const canvas = useRef<CanvasHandle>(null)
  const [tool, setTool] = useState<Tool>('select')
  const [selection, setSelection] = useState<Selection>(start ? { type: 'space', id: start } : null)
  const [linked, setLinked] = useState(true)
  const [snap, setSnap] = useState(true)
  const [doorWidth, setDoorWidth] = useState(0.9)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved'>('idle')

  const view = useMemo(() => layoutFloor(plan.building, plan.floor, plan.layout), [plan])
  const entrances = useMemo(() => plan.building.entrances.filter((item) => item.floor === plan.floor), [plan.building, plan.floor])
  const isolated = useAccessCheck(plan.building, drafts.layouts)
  const nameOf = (space: Space): string => campus.spaces.get(space.id)?.code ?? plan.layout.spaces[space.id]?.code ?? space.code ?? (space.kind === 'room' ? t.unnamed : t[space.kind])

  // une annulation peut faire disparaître l'élément choisi
  const space = selection && selection.type !== 'door' ? view.spaces.find((item) => item.id === selection.id) : undefined
  const door = selection?.type === 'door' ? view.floor.doors.find((item) => doorKey(item) === selection.key) : undefined
  const inRing = (selection?.type === 'wall' || selection?.type === 'corner') && space ? selection.index < (space.rings[selection.ring]?.length ?? 0) / 2 : true
  const current: Selection = selection && (selection.type === 'door' ? door : space) ? (inRing ? selection : { type: 'space', id: space!.id }) : null

  const shown = useRef(false)
  useEffect(() => {
    if (shown.current || !space) return
    shown.current = true
    if (start === space.id) canvas.current?.focus(space)
  }, [space, start])

  const report = (cause: unknown) => {
    setStatus('idle')
    onError(cause)
  }
  const accept = (next: Plan, select?: Selection) => {
    clearError()
    setStatus('idle')
    change(next)
    if (select !== undefined) setSelection(select)
  }
  /** Applique une opération du panneau ; une impossibilité devient un message. */
  const apply = (task: () => Plan, select?: Selection) => {
    try {
      accept(task(), select)
    } catch (cause) {
      if (!(cause instanceof EditError)) throw cause
      report(cause)
    }
  }
  const choose = (next: Selection) => {
    clearError()
    setSelection(next)
  }
  const pick = (next: Tool) => {
    clearError()
    setTool(next)
  }

  const nudge = (dx: number, dy: number) => {
    if (current?.type === 'corner' && space) {
      const p = vertex(space.rings[current.ring], current.index)
      return apply(() => moveCorner(plan, space.id, current.ring, current.index, [p[0] + dx, p[1] + dy]))
    }
    if (current?.type !== 'wall' || !space) return
    const { normal } = wallOf(space.rings, current.ring, current.index)
    const by = dx * normal[0] + dy * normal[1]
    if (Math.abs(by) > 0.02) apply(() => moveWall(plan, space.id, current.ring, current.index, by, linked))
  }
  const erase = () => {
    if (door) {
      const middle: [number, number] = [(door[0] + door[2]) / 2, (door[1] + door[3]) / 2]
      if (door[4] && entrances.some((item) => distance(item.p, middle) < ENTRANCE_REACH)) return report(new Error('door_numbered'))
      return apply(() => removeDoor(plan, door), null)
    }
    if (!space) return
    if (current?.type === 'corner') return apply(() => removeCorner(plan, space.id, current.ring, current.index), { type: 'space', id: space.id })
    if (current?.type === 'space') apply(() => removeRoom(plan, space.id), null)
  }

  const save = async () => {
    setStatus('saving')
    clearError()
    try {
      await drafts.save()
      setStatus('saved')
    } catch (cause) {
      report(cause)
    }
  }

  const keys = useRef<(event: KeyboardEvent) => void>(() => undefined)
  useEffect(() => {
    keys.current = (event) => {
      if (event.target instanceof HTMLElement && event.target.closest('input, select, textarea')) return
      const command = event.ctrlKey || event.metaKey
      const key = event.key.toLowerCase()
      if (command && key === 'z') event.shiftKey ? redo() : undo()
      else if (command && key === 'y') redo()
      else if (command && key === 's') drafts.dirty.length && status !== 'saving' && void save()
      else if (command) return
      else if (key === 'escape') tool === 'select' ? choose(null) : pick('select')
      else if (key === 'delete' || key === 'backspace') erase()
      else if (key.startsWith('arrow') && event.target instanceof Element && event.target.closest('.plan')) {
        const step = event.shiftKey ? 0.5 : 0.05
        nudge(key === 'arrowleft' ? -step : key === 'arrowright' ? step : 0, key === 'arrowup' ? -step : key === 'arrowdown' ? step : 0)
      } else return
      event.preventDefault()
    }
  })
  useEffect(() => {
    const listener = (event: KeyboardEvent) => keys.current(event)
    addEventListener('keydown', listener)
    return () => removeEventListener('keydown', listener)
  }, [])

  const found = useMemo(() => {
    const key = codeKey(query)
    if (!key) return []
    return [...campus.spaces.values()].filter((item) => item.code && codeKey(item.code).includes(key)).sort((a, b) => a.code!.length - b.code!.length || a.code!.localeCompare(b.code!)).slice(0, 6)
  }, [query, campus])
  const show = (target: Space) => {
    dispatch({ type: 'floor', floor: target.floor })
    choose({ type: 'space', id: target.id })
    setTool('select')
    setQuery('')
    // après le changement d'étage, qui recadre la vue
    setTimeout(() => canvas.current?.focus(target), 60)
  }

  const lost = view.spaces.filter((item) => isolated.has(item.id))
  const number = (value: number): string => value.toLocaleString(state.lang === 'fr' ? 'fr-CA' : 'en-CA', { maximumFractionDigits: 1 })
  const access = (restricted: boolean, set: (restricted: boolean) => void) => (
    <fieldset className="field">
      <legend>{t.plan.access}</legend>
      <div className="segmented segmented--wide">
        <button type="button" aria-pressed={!restricted} onClick={() => set(false)}>
          {t.plan.open}
        </button>
        <button type="button" aria-pressed={restricted} onClick={() => set(true)}>
          <Icon name="lock" size={16} /> {t.plan.restricted}
        </button>
      </div>
      <small>{t.plan.accessHint}</small>
    </fieldset>
  )

  return (
    <>
      <aside className="panel panel--plan">
        {tabs}
        <div className="tools" role="group" aria-label={t.plan.tools}>
          {TOOLS.map(([name, icon]) => (
            <button key={name} type="button" aria-pressed={tool === name} onClick={() => pick(name)}>
              <Icon name={icon} />
              <span>{t.plan[name]}</span>
            </button>
          ))}
        </div>
        <p className="hint">{tool === 'merge' && space ? t.plan.help.mergeNext : t.plan.help[tool]}</p>
        <ErrorMessage code={error} />
        {tool === 'door' && !door && <DoorWidth value={doorWidth} onChange={setDoorWidth} />}

        {door ? (
          <section className="form">
            <h2>{t.plan.doorChosen}</h2>
            <p>{`${number(Math.hypot(door[2] - door[0], door[3] - door[1]))} m`}</p>
            {access(plan.layout.restrictedDoors.includes(doorKey(door)), (on) => apply(() => restrictDoor(plan, door, on)))}
            <button type="button" className="link-button link-button--danger" onClick={erase}>
              {t.plan.removeDoor}
            </button>
          </section>
        ) : space ? (
          <section className="form" key={space.id}>
            <p className="form__title">
              <SectorBadge sector={space.sector} />
              <span>
                <strong>{space.id.includes(':n') && !plan.layout.spaces[space.id]?.code ? t.plan.newRoom : nameOf(space)}</strong>, {t.plan.area(number(space.area))}
              </span>
            </p>
            {isolated.has(space.id) && (
              <p className="warning">
                <Icon name="warning" size={18} /> {t.plan.isolated}
              </p>
            )}
            {(current?.type === 'wall' || current?.type === 'corner') && (
              <fieldset className="field">
                <legend>{current.type === 'wall' ? `${t.plan.wall}${t.colon}${number(wallOf(space.rings, current.ring, current.index).length)} m` : t.plan.cornerChosen}</legend>
                <div className="form__actions">
                  {current.type === 'wall' ? (
                    [[-NUDGE, t.plan.pullIn], [NUDGE, t.plan.pushOut]].map(([by, label]) => (
                      <button key={label} type="button" className="button" onClick={() => apply(() => moveWall(plan, space.id, current.ring, current.index, by as number, linked))}>
                        {label}
                      </button>
                    ))
                  ) : (
                    <button type="button" className="button" onClick={erase}>
                      {t.plan.removeCorner}
                    </button>
                  )}
                </div>
              </fieldset>
            )}
            {!isFixed(space) && (
              <>
                {space.id.includes(':n') && (
                  <label>
                    {t.plan.number}
                    <input value={plan.layout.spaces[space.id]?.code ?? ''} maxLength={20} onChange={(event) => apply(() => describeRoom(plan, space.id, { code: event.target.value }))} />
                  </label>
                )}
                <div className="form__pair">
                  <label>
                    {t.plan.kind}
                    <select value={space.kind} onChange={(event) => apply(() => describeRoom(plan, space.id, { kind: event.target.value as SpaceKind }))}>
                      {KINDS.map((kind) => (
                        <option key={kind} value={kind}>
                          {t[kind as 'room' | 'corridor' | 'washroom']}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t.plan.sector}
                    <select value={space.sector} onChange={(event) => apply(() => describeRoom(plan, space.id, { sector: event.target.value as SectorId | '' }))}>
                      <option value="">{t.plan.noSector}</option>
                      {(Object.keys(SECTORS) as SectorId[]).map((id) => (
                        <option key={id} value={id}>
                          {id === 'R' ? t.rotunda : id}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </>
            )}
            {access(plan.layout.restrictedSpaces.includes(space.id), (on) => apply(() => restrictSpace(plan, space.id, on)))}
            <p className="form__links">
              <button type="button" className="link-button" onClick={() => apply(() => squareRoom(plan, space.id))}>
                <Icon name="square" size={18} /> {t.plan.square}
              </button>
              {campus.spaces.has(space.id) && (
                <button type="button" className="link-button" onClick={() => onRename(campus.spaces.get(space.id)!)}>
                  {t.plan.rename}
                </button>
              )}
              {!isFixed(space) && (
                <button type="button" className="link-button link-button--danger" onClick={() => apply(() => removeRoom(plan, space.id), null)}>
                  {t.plan.removeRoom}
                </button>
              )}
            </p>
            <p className="hint">{isFixed(space) ? t.plan.fixed : campus.spaces.has(space.id) ? '' : t.plan.renameLater}</p>
          </section>
        ) : (
          <>
            <div className="search__field">
              <Icon name="search" />
              <input type="search" aria-label={t.plan.find} placeholder={t.plan.find} value={query} onChange={(event) => setQuery(event.target.value)} />
            </div>
            <ul className="results results--plan">
              {(query ? found : lost).map((item) => (
                <li key={item.id}>
                  <button type="button" className="place-row" onClick={() => show(item)}>
                    <SectorBadge sector={item.sector} />
                    <span className="place-row__text">
                      <strong>{nameOf(item)}</strong>
                      {isolated.has(item.id) && <span>{t.plan.isolated}</span>}
                    </span>
                    <span className="place-row__floor">{floorName(campus, item.floor, state.lang)}</span>
                  </button>
                </li>
              ))}
            </ul>
            <label className="check">
              <input type="checkbox" checked={linked} onChange={(event) => setLinked(event.target.checked)} /> {t.plan.linked}
            </label>
            <label className="check">
              <input type="checkbox" checked={snap} onChange={(event) => setSnap(event.target.checked)} /> {t.plan.snap}
            </label>
            {!isEmptyLayout(plan.layout) && (
              <button type="button" className="link-button link-button--danger" onClick={() => confirm(t.plan.resetConfirm) && accept({ ...plan, layout: { ...EMPTY_LAYOUT, version: plan.layout.version } }, null)}>
                {t.plan.resetFloor}
              </button>
            )}
          </>
        )}

        <div className="savebar">
          <p role="status">{drafts.dirty.length ? t.plan.unsaved(drafts.dirty.map((id) => floorName(campus, id, state.lang, true)).join(', ')) : status === 'saved' ? t.saved : ''}</p>
          {drafts.dirty.length > 0 && (
            <div className="form__actions">
              <button type="button" className="button button--primary" disabled={status === 'saving'} onClick={() => void save()}>
                {status === 'saving' ? t.saving : t.save}
              </button>
              <button type="button" className="button" disabled={status === 'saving'} onClick={() => { if (confirm(t.plan.discardConfirm)) { clearError(); drafts.discard(); setSelection(null) } }}>
                {t.plan.discard}
              </button>
            </div>
          )}
        </div>
      </aside>
      <main className="stage">
        <PlanCanvas
          ref={canvas}
          plan={plan}
          view={view}
          entrances={entrances}
          tool={tool}
          selection={current}
          linked={linked}
          snap={snap}
          doorWidth={doorWidth}
          isolated={isolated}
          onSelect={choose}
          onChange={(next, select) => {
            accept(next, select)
            // un local tracé, on passe à ses réglages ; les portes se posent en série
            if (tool === 'room' || tool === 'split') setTool('select')
          }}
          onError={(code) => report(new Error(code))}
        />
        <div className="stage__view plan__history">
          <button type="button" aria-label={t.plan.undo} title={`${t.plan.undo} (Ctrl+Z)`} disabled={!drafts.canUndo} onClick={undo}>
            <Icon name="undo" />
          </button>
          <button type="button" aria-label={t.plan.redo} title={`${t.plan.redo} (Ctrl+Y)`} disabled={!drafts.canRedo} onClick={redo}>
            <Icon name="redo" />
          </button>
          <button type="button" aria-label={t.plan.fit} title={t.plan.fit} onClick={() => canvas.current?.fit()}>
            <Icon name="frame" />
          </button>
        </div>
        <div className="stage__floors">
          <div className="floors" role="group" aria-label={t.floors}>
            {[...plan.building.floors].reverse().map((floor) => (
              <button
                key={floor.id}
                type="button"
                aria-pressed={plan.floor === floor.id}
                aria-label={floorName(campus, floor.id, state.lang)}
                title={floorName(campus, floor.id, state.lang)}
                onClick={() => {
                  dispatch({ type: 'floor', floor: floor.id })
                  choose(null)
                }}
              >
                {FLOOR_SHORT[state.lang][floor.id]}
                {drafts.dirty.includes(floor.id) && <span className="dot" />}
              </button>
            ))}
          </div>
        </div>
      </main>
    </>
  )
}

function DoorWidth({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const { t } = useApp()
  const [text, setText] = useState(String(value))
  return (
    <form className="form" onSubmit={(event) => event.preventDefault()}>
      <label>
        {t.plan.width}
        <input
          type="number"
          min={0.7}
          max={4}
          step={0.1}
          value={text}
          onChange={(event) => {
            setText(event.target.value)
            const width = Number(event.target.value)
            if (width >= 0.7 && width <= 4) onChange(width)
          }}
        />
      </label>
    </form>
  )
}
