/**
 * Brouillons de l'éditeur de plan, un par étage, avec annulation et
 * rétablissement. Rien n'est public avant l'enregistrement.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { EMPTY_LAYOUT, type Building, type BuildingOverrides, type FloorId, type FloorLayout, type Overrides } from '../../../shared/types.ts'
import type { Plan } from '../../utils/planEdits.ts'
import { api } from '../api.ts'

const HISTORY = 100

interface Draft {
  /** Plan enregistré au moment où le brouillon a commencé. */
  base: FloorLayout
  past: FloorLayout[]
  present: FloorLayout
  future: FloorLayout[]
}

type Drafts = Partial<Record<FloorId, Draft>>

const same = (a: FloorLayout, b: FloorLayout): boolean => JSON.stringify({ ...a, version: 0 }) === JSON.stringify({ ...b, version: 0 })

export interface PlanDrafts {
  plan: Plan
  change: (next: Plan) => void
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean
  /** Étages dont le brouillon diffère du plan enregistré. */
  dirty: FloorId[]
  /** Plans de tous les étages, brouillons compris. */
  layouts: BuildingOverrides['layouts']
  /** Enregistre tous les étages modifiés, l'un après l'autre. */
  save: () => Promise<void>
  discard: () => void
}

export function usePlanDrafts(pavilion: string, building: Building, floor: FloorId, changes: BuildingOverrides, onSaved: (overrides: Overrides) => void): PlanDrafts {
  const [drafts, setDrafts] = useState<Drafts>({})
  const saved = useMemo<FloorLayout>(() => ({ ...EMPTY_LAYOUT, ...changes.layouts[floor] }), [changes, floor])
  const draft = drafts[floor]
  const layout = draft?.present ?? saved
  const plan = useMemo<Plan>(() => ({ building, floor, layout }), [building, floor, layout])
  const dirty = useMemo(() => (Object.keys(drafts) as FloorId[]).filter((id) => !same(drafts[id]!.present, drafts[id]!.base)), [drafts])

  const change = useCallback(
    (next: Plan) =>
      setDrafts((current) => {
        const from = current[floor] ?? { base: saved, past: [], present: saved, future: [] }
        if (same(from.present, next.layout)) return current
        return { ...current, [floor]: { ...from, past: [...from.past, from.present].slice(-HISTORY), present: next.layout, future: [] } }
      }),
    [floor, saved],
  )
  const undo = useCallback(
    () =>
      setDrafts((current) => {
        const from = current[floor]
        if (!from?.past.length) return current
        return { ...current, [floor]: { ...from, past: from.past.slice(0, -1), present: from.past.at(-1)!, future: [from.present, ...from.future] } }
      }),
    [floor],
  )
  const redo = useCallback(
    () =>
      setDrafts((current) => {
        const from = current[floor]
        if (!from?.future.length) return current
        return { ...current, [floor]: { ...from, past: [...from.past, from.present], present: from.future[0], future: from.future.slice(1) } }
      }),
    [floor],
  )
  const layouts = useMemo(() => ({ ...changes.layouts, ...Object.fromEntries(Object.entries(drafts).map(([id, item]) => [id, item.present])) }), [changes, drafts])
  const save = async () => {
    for (const id of dirty) {
      const { base, present } = drafts[id]!
      onSaved(await api.saveLayout(pavilion, id, { ...present, version: base.version }))
      setDrafts(({ [id]: _, ...rest }) => rest)
    }
  }
  const discard = useCallback(() => setDrafts(() => ({})), [])

  // prévenir avant de fermer la page avec un brouillon
  useEffect(() => {
    if (!dirty.length) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    addEventListener('beforeunload', warn)
    return () => removeEventListener('beforeunload', warn)
  }, [dirty.length])

  return { plan, change, undo, redo, canUndo: Boolean(draft?.past.length), canRedo: Boolean(draft?.future.length), dirty, layouts, save, discard }
}
