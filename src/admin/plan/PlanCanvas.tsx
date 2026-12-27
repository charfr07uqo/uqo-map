/**
 * Surface de dessin de l'éditeur : affiche l'étage en SVG et traduit les
 * gestes (souris, doigt, stylet) en opérations sur le plan.
 */
import { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type Ref } from 'react'
import { doorKey, type Door, type Entrance, type Ring, type Space } from '../../../shared/types.ts'
import { useApp } from '../../state/AppContext.tsx'
import { COLORS, floorColor } from '../../map/palette.ts'
import { distance, insideRings, type Point } from '../../utils/geometry.ts'
import type { FloorPlan } from '../../utils/layout.ts'
import { layoutSpaces } from '../../utils/layout.ts'
import { addCorner, addDoor, addRoom, cornersOf, EditError, mergeRooms, moveCorner, moveWall, splitRoom, vertex, wallOf, type Plan } from '../../utils/planEdits.ts'

export type Tool = 'select' | 'room' | 'door' | 'split' | 'merge' | 'corner'

export type Selection =
  | { type: 'space'; id: string }
  | { type: 'wall'; id: string; ring: number; index: number }
  | { type: 'corner'; id: string; ring: number; index: number }
  | { type: 'door'; key: string }
  | null

export interface CanvasHandle {
  fit: () => void
  focus: (space: Space) => void
}

interface CanvasProps {
  ref: Ref<CanvasHandle>
  plan: Plan
  view: FloorPlan
  entrances: Entrance[]
  tool: Tool
  selection: Selection
  linked: boolean
  snap: boolean
  doorWidth: number
  isolated: Set<string>
  onSelect: (selection: Selection) => void
  onChange: (plan: Plan, selection?: Selection) => void
  onError: (code: string) => void
}

interface Camera {
  x: number
  y: number
  /** Pixels par mètre. */
  scale: number
}

/** Geste en cours. */
type Gesture =
  | { type: 'pan'; from: Point; camera: Camera }
  | { type: 'pinch'; gap: number; center: Point; camera: Camera }
  | { type: 'wall'; id: string; ring: number; index: number; start: Point }
  | { type: 'corner'; id: string; ring: number; index: number }
  | { type: 'draw'; start: Point }

interface Preview {
  plan: Plan | null
  /** Trait ou rectangle en cours de tracé. */
  draw?: { from: Point; to: Point }
  guides: [Point, Point][]
  note?: string
}

const ringPath = (ring: Ring): string => `M${cornersOf(ring).map((p) => p.join(' ')).join('L')}Z`
const path = (rings: Ring[]): string => rings.map(ringPath).join('')

/** Fond de plan : ne se redessine que si l'étage change. */
const Floorplate = memo(function Floorplate({ view }: { view: FloorPlan }) {
  const locked = new Set(view.floor.restrictedDoors)
  return (
    <>
      <path d={view.floor.outline.map(path).join('')} fill={COLORS.slab} fillRule="evenodd" />
      {view.spaces.map((space) => (
        <path key={space.id} d={path(space.rings)} fill={space.restricted && space.kind !== 'corridor' ? 'url(#plan-hatch)' : floorColor(space, null)} style={{ color: floorColor({ ...space, restricted: false }, null) }} fillRule="evenodd" />
      ))}
      <path d={view.floor.walls.map(path).join('')} fill={COLORS.wallTop} fillRule="evenodd" />
      <path d={view.floor.treads.map(([a, b, c, d]) => `M${a} ${b}L${c} ${d}`).join('')} className="plan__line" stroke={COLORS.tread} />
      {view.floor.doors.map((door) => (
        <path key={doorKey(door)} d={`M${door[0]} ${door[1]}L${door[2]} ${door[3]}`} className="plan__door" stroke={locked.has(doorKey(door)) ? COLORS.locked : door[4] ? COLORS.exit : COLORS.door} />
      ))}
    </>
  )
})

const kindOfPointer = (event: PointerEvent): number => (event.pointerType === 'mouse' ? 1 : 1.9)

export function PlanCanvas({ ref, plan, view, entrances, tool, selection, linked, snap, doorWidth, isolated, onSelect, onChange, onError }: CanvasProps) {
  const { state, campus, t } = useApp()
  const svg = useRef<SVGSVGElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [camera, setCamera] = useState<Camera | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [cursor, setCursor] = useState('grab')
  const gesture = useRef<Gesture | null>(null)
  const pointers = useRef(new Map<number, Point>())
  const press = useRef<{ at: Point; moved: boolean; reach: number } | null>(null)

  const bounds = useMemo(() => {
    const points = view.floor.outline.flatMap(([ring]) => cornersOf(ring))
    const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])]
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
    // le cadrage ne change qu'avec l'étage
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan.floor])

  const frame = useCallback(
    ([x0, y0, x1, y1]: number[], margin = 24): Camera => ({
      x: (x0 + x1) / 2,
      y: (y0 + y1) / 2,
      scale: Math.max(2, Math.min(90, (size.width - margin * 2) / Math.max(1, x1 - x0), (size.height - margin * 2) / Math.max(1, y1 - y0))),
    }),
    [size],
  )
  useLayoutEffect(() => {
    const element = svg.current!
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  useEffect(() => setCamera(null), [plan.floor])
  const live = camera ?? frame(bounds)
  const { scale } = live

  useImperativeHandle(ref, () => ({
    fit: () => setCamera(null),
    focus: (space) => {
      const points = cornersOf(space.rings[0])
      const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])]
      setCamera(frame([Math.min(...xs) - 5, Math.min(...ys) - 5, Math.max(...xs) + 5, Math.max(...ys) + 5]))
    },
  }))

  const toPlan = (p: Point, from = live): Point => [from.x + (p[0] - size.width / 2) / from.scale, from.y + (p[1] - size.height / 2) / from.scale]
  const local = (event: { clientX: number; clientY: number }): Point => {
    const box = svg.current!.getBoundingClientRect()
    return [event.clientX - box.left, event.clientY - box.top]
  }
  const zoomAt = (p: Point, factor: number, from = live): Camera => {
    const next = Math.max(2, Math.min(200, from.scale * factor))
    const anchor = toPlan(p, from)
    return { x: anchor[0] - (p[0] - size.width / 2) / next, y: anchor[1] - (p[1] - size.height / 2) / next, scale: next }
  }

  // la molette ne doit pas faire défiler la page : écouteur non passif
  const wheel = useRef<(event: WheelEvent) => void>(() => undefined)
  wheel.current = (event) => {
    event.preventDefault()
    setCamera(zoomAt(local(event), Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0016))))
  }
  useEffect(() => {
    const element = svg.current!
    const listener = (event: WheelEvent) => wheel.current(event)
    element.addEventListener('wheel', listener, { passive: false })
    return () => element.removeEventListener('wheel', listener)
  }, [])

  const chosenId = selection && selection.type !== 'door' ? selection.id : null
  const chosen = chosenId ? view.spaces.find((space) => space.id === chosenId) : undefined

  const spaceAt = (p: Point): Space | undefined => view.spaces.find((space) => insideRings(p, space.rings))
  const doorAt = (p: Point, reach: number): Door | undefined => {
    const measured = view.floor.doors.map((door) => ({ door, d: toLine(p, [door[0], door[1]], [door[2], door[3]]) })).sort((a, b) => a.d - b.d)
    return measured[0]?.d < reach ? measured[0].door : undefined
  }
  const cornerAt = (p: Point, reach: number) => {
    const all = (chosen?.rings ?? []).flatMap((ring, r) => cornersOf(ring).map((q, index) => ({ ring: r, index, d: distance(p, q) }))).sort((a, b) => a.d - b.d)
    return all[0]?.d < reach ? all[0] : undefined
  }
  const wallAt = (p: Point, reach: number) => {
    const all = (chosen?.rings ?? []).flatMap((ring, r) => cornersOf(ring).map((q, index) => ({ ring: r, index, d: toLine(p, q, vertex(ring, index + 1)) }))).sort((a, b) => a.d - b.d)
    return all[0]?.d < reach ? all[0] : undefined
  }

  /** Coordonnées des murs proches, sur lesquelles s'aligner. */
  const lines = useMemo(() => {
    const [xs, ys]: { v: number; at: Point }[][] = [[], []]
    for (const space of view.spaces)
      for (const ring of space.rings)
        cornersOf(ring).forEach((p, i) => {
          const q = vertex(ring, i + 1)
          if (Math.abs(p[0] - q[0]) < 0.02 && Math.abs(p[1] - q[1]) > 0.3) xs.push({ v: p[0], at: [p[0], (p[1] + q[1]) / 2] })
          if (Math.abs(p[1] - q[1]) < 0.02 && Math.abs(p[0] - q[0]) > 0.3) ys.push({ v: p[1], at: [(p[0] + q[0]) / 2, p[1]] })
        })
    return [xs, ys]
  }, [view])
  const align = (p: Point, axis: 0 | 1, exclude?: number): { value: number; guide: [Point, Point] | null } => {
    const free = Math.round(p[axis] * 20) / 20
    if (!snap) return { value: free, guide: null }
    const near = lines[axis].filter((line) => Math.abs(line.v - p[axis]) < 9 / scale && distance(line.at, p) < 25 && (exclude === undefined || Math.abs(line.v - exclude) > 0.02))
    const best = near.sort((a, b) => Math.abs(a.v - p[axis]) - Math.abs(b.v - p[axis]) || distance(a.at, p) - distance(b.at, p))[0]
    if (!best) return { value: free, guide: null }
    return { value: best.v, guide: axis === 0 ? [[best.v, best.at[1]], [best.v, p[1]]] : [[best.at[0], best.v], [p[0], best.v]] }
  }
  const alignPoint = (p: Point): { p: Point; guides: [Point, Point][] } => {
    const [x, y] = [align(p, 0), align(p, 1)]
    return { p: [x.value, y.value], guides: [x.guide, y.guide].filter((guide) => guide !== null) }
  }

  /** Exécute une opération ; une impossibilité devient un message. */
  const attempt = (task: () => void) => {
    try {
      task()
    } catch (error) {
      if (!(error instanceof EditError)) throw error
      onError(error.message)
    }
  }
  const refusal = useRef('')
  const trial = (task: () => Plan): Plan | null => {
    try {
      return task()
    } catch (error) {
      if (!(error instanceof EditError)) throw error
      refusal.current = error.message
      return null
    }
  }
  const metres = (value: number): string => `${value.toLocaleString(state.lang === 'fr' ? 'fr-CA' : 'en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m`

  /** Résultat du geste en cours pour une position du pointeur. */
  const follow = (active: Gesture, p: Point): Preview | null => {
    if (active.type === 'wall') {
      const space = view.spaces.find((item) => item.id === active.id)!
      const wall = wallOf(space.rings, active.ring, active.index)
      let by = (p[0] - active.start[0]) * wall.normal[0] + (p[1] - active.start[1]) * wall.normal[1]
      const axis = Math.abs(wall.normal[0]) > 0.999 ? 0 : Math.abs(wall.normal[1]) > 0.999 ? 1 : null
      const guides: [Point, Point][] = []
      by = Math.round(by * 20) / 20
      if (axis !== null) {
        const middle: Point = [(wall.a[0] + wall.b[0]) / 2, (wall.a[1] + wall.b[1]) / 2]
        const aimed: Point = [middle[0] + wall.normal[0] * by, middle[1] + wall.normal[1] * by]
        const { value, guide } = align(aimed, axis, wall.a[axis])
        if (guide) {
          by = (value - middle[axis]) * wall.normal[axis]
          guides.push(guide)
        }
      }
      if (Math.abs(by) < 0.005) return { plan, guides: [], note: metres(0) }
      return { plan: trial(() => moveWall(plan, active.id, active.ring, active.index, by, linked)), guides, note: `${by > 0 ? '+' : '−'}${metres(Math.abs(by))}` }
    }
    if (active.type === 'corner') {
      const { p: to, guides } = alignPoint(p)
      return { plan: trial(() => moveCorner(plan, active.id, active.ring, active.index, to)), guides }
    }
    if (active.type === 'draw') {
      if (tool === 'split') {
        const from = active.start
        let to = p
        // trait presque droit : le redresser
        const angle = Math.atan2(p[1] - from[1], p[0] - from[0])
        const turn = Math.round(angle / (Math.PI / 2)) * (Math.PI / 2)
        if (Math.abs(angle - turn) < 0.16) to = Math.abs(Math.cos(turn)) > 0.5 ? [p[0], from[1]] : [from[0], p[1]]
        return { plan: null, draw: { from, to }, guides: [] }
      }
      const [from, to] = [alignPoint(active.start), alignPoint(p)]
      return { plan: null, draw: { from: from.p, to: to.p }, guides: [...from.guides, ...to.guides], note: `${metres(Math.abs(to.p[0] - from.p[0]))} × ${metres(Math.abs(to.p[1] - from.p[1]))}` }
    }
    return null
  }

  const onPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if (event.button > 1) return
    svg.current!.setPointerCapture(event.pointerId)
    svg.current!.focus({ preventScroll: true })
    const at = local(event)
    pointers.current.set(event.pointerId, at)
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      gesture.current = { type: 'pinch', gap: distance(a, b), center: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], camera: live }
      if (press.current) press.current.moved = true
      setPreview(null)
      return
    }
    if (pointers.current.size > 2) return
    const p = toPlan(at)
    const reach = kindOfPointer(event) / scale
    press.current = { at, moved: false, reach }
    const pan: Gesture = { type: 'pan', from: at, camera: live }
    if (event.button === 1) gesture.current = pan
    else if (tool === 'room' || tool === 'split') gesture.current = { type: 'draw', start: p }
    else if (tool === 'select' && chosen) {
      const corner = cornerAt(p, 11 * reach)
      const wall = wallAt(p, 9 * reach)
      gesture.current = corner ? { type: 'corner', id: chosen.id, ...corner } : wall ? { type: 'wall', id: chosen.id, ring: wall.ring, index: wall.index, start: p } : pan
    } else gesture.current = pan
  }

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const at = local(event)
    const p = toPlan(at)
    if (!pointers.current.has(event.pointerId)) {
      if (tool !== 'select') return setCursor('crosshair')
      const reach = kindOfPointer(event) / scale
      const wall = wallAt(p, 9 * reach)
      if (cornerAt(p, 11 * reach)) setCursor('move')
      else if (wall) {
        const { normal } = wallOf(chosen!.rings, wall.ring, wall.index)
        setCursor(Math.abs(normal[0]) > 0.92 ? 'ew-resize' : Math.abs(normal[1]) > 0.92 ? 'ns-resize' : 'move')
      } else setCursor(spaceAt(p) ? 'pointer' : 'grab')
      return
    }
    pointers.current.set(event.pointerId, at)
    const active = gesture.current
    if (!active || !press.current) return
    if (active.type === 'pinch') {
      const [a, b] = [...pointers.current.values()]
      if (!b) return
      const zoomed = zoomAt(active.center, distance(a, b) / active.gap, active.camera)
      const center: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
      return setCamera({ ...zoomed, x: zoomed.x - (center[0] - active.center[0]) / zoomed.scale, y: zoomed.y - (center[1] - active.center[1]) / zoomed.scale })
    }
    if (!press.current.moved && distance(at, press.current.at) < 5) return
    press.current.moved = true
    if (active.type === 'pan') return setCamera({ ...active.camera, x: active.camera.x - (at[0] - active.from[0]) / active.camera.scale, y: active.camera.y - (at[1] - active.from[1]) / active.camera.scale })
    setPreview(follow(active, p))
  }

  const tap = (p: Point, reach: number) => {
    const space = spaceAt(p)
    if (tool === 'door') {
      return attempt(() => {
        const added = addDoor(plan, p, doorWidth)
        onChange(added.plan, { type: 'door', key: doorKey(added.door) })
      })
    }
    if (tool === 'merge') {
      if (!space) return
      if (!chosenId || chosenId === space.id) return onSelect({ type: 'space', id: space.id })
      return attempt(() => onChange(mergeRooms(plan, chosenId, space.id), { type: 'space', id: chosenId }))
    }
    if (tool === 'corner') {
      const wall = wallAt(p, 14 * reach)
      if (!chosen || !wall) return
      const { a, b } = wallOf(chosen.rings, wall.ring, wall.index)
      return onChange(addCorner(plan, chosen.id, wall.ring, wall.index, onLine(p, a, b)), { type: 'corner', id: chosen.id, ring: wall.ring, index: wall.index + 1 })
    }
    if (tool !== 'select') return
    const corner = cornerAt(p, 11 * reach)
    if (corner && chosen) return onSelect({ type: 'corner', id: chosen.id, ring: corner.ring, index: corner.index })
    const door = doorAt(p, 9 * reach)
    if (door) return onSelect({ type: 'door', key: doorKey(door) })
    const wall = wallAt(p, 9 * reach)
    if (wall && chosen) return onSelect({ type: 'wall', id: chosen.id, ring: wall.ring, index: wall.index })
    onSelect(space ? { type: 'space', id: space.id } : null)
  }

  const onPointerUp = (event: PointerEvent<SVGSVGElement>) => {
    if (!pointers.current.delete(event.pointerId)) return
    const active = gesture.current
    const down = press.current
    if (pointers.current.size) return // reste un doigt du pincement
    gesture.current = null
    press.current = null
    setPreview(null)
    if (!active || !down || event.type === 'pointercancel') return
    const p = toPlan(local(event))
    if (!down.moved) return tap(p, down.reach)
    const result = follow(active, p)
    if (!result) return
    if (active.type === 'draw' && result.draw) {
      const { from, to } = result.draw
      return attempt(() => {
        if (tool === 'room') {
          const added = addRoom(plan, from, to)
          return onChange(added.plan, { type: 'space', id: added.id })
        }
        const target = spaceAt([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2])
        if (!target) throw new EditError('split_missed')
        const cut = splitRoom(plan, target.id, from, to)
        onChange(cut.plan, { type: 'space', id: cut.ids[0] })
      })
    }
    if (result.plan) onChange(result.plan, active.type === 'wall' || active.type === 'corner' ? { type: 'space', id: active.id } : undefined)
    else onError(refusal.current)
  }

  const shown = preview?.plan ?? plan
  const outlines = useMemo(() => {
    if (!preview?.plan || preview.plan === plan) return []
    const before = new Map(view.spaces.map((space) => [space.id, space.rings]))
    return layoutSpaces(shown.building, shown.floor, shown.layout).filter((space) => before.get(space.id) !== space.rings && JSON.stringify(before.get(space.id)) !== JSON.stringify(space.rings))
  }, [preview, plan, shown, view])

  const original = chosenId ? plan.building.spaces.find((space) => space.id === chosenId) : undefined
  const px = (value: number): number => value / scale
  const pickedDoor = selection?.type === 'door' ? view.floor.doors.find((door) => doorKey(door) === selection.key) : undefined
  const pickedWall = selection?.type === 'wall' && chosen ? wallOf(chosen.rings, selection.ring, selection.index) : undefined
  const line = ([a, b]: [Point, Point]): string => `M${a.join(' ')}L${b.join(' ')}`
  const invalid = Boolean(preview && !preview.plan && !preview.draw)

  return (
    <div className="plan">
      <svg
        ref={svg}
        className={`plan__canvas${tool === 'select' ? '' : ' plan__canvas--draw'}`}
        style={{ cursor: gesture.current?.type === 'pan' ? 'grabbing' : cursor }}
        role="application"
        aria-label={t.plan.canvas}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <defs>
          <pattern id="plan-hatch" width="0.7" height="0.7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="0.7" height="0.7" fill={COLORS.restricted} />
            <rect width="0.14" height="0.7" fill={COLORS.locked} opacity="0.35" />
          </pattern>
        </defs>
        {size.width > 0 && (
          <g transform={`translate(${size.width / 2} ${size.height / 2}) scale(${scale}) translate(${-live.x} ${-live.y})`}>
            <Floorplate view={view} />
            {view.spaces.map((space) => {
              const label = campus.spaces.get(space.id)?.code ?? plan.layout.spaces[space.id]?.code ?? space.code
              const width = (label?.length ?? 0) * 7.2
              if (isolated.has(space.id) && space.radius * scale > 6) return <text key={space.id} x={space.center[0]} y={space.center[1]} fontSize={px(17)} className="plan__label plan__label--alert">⚠{space.radius * 2 * scale > width + 16 ? ` ${label ?? ''}` : ''}</text>
              return label && space.radius * 2 * scale > Math.min(width, 34) && space.radius * scale > 7 ? (
                <text key={space.id} x={space.center[0]} y={space.center[1]} fontSize={px(12)} className="plan__label">
                  {label}
                </text>
              ) : null
            })}
            {entrances.map((entrance) => (
              <g key={entrance.number} transform={`translate(${entrance.p.join(' ')}) scale(${1 / scale})`} className="plan__entrance">
                <circle r="10" />
                <text>{entrance.number}</text>
              </g>
            ))}
            {original && chosen && original.rings !== chosen.rings && <path d={path(original.rings)} className="plan__ghost" />}
            {chosen && <path d={path(chosen.rings)} className="plan__chosen" />}
            {pickedWall && <path d={line([pickedWall.a, pickedWall.b])} className="plan__picked" />}
            {pickedDoor && <path d={line([[pickedDoor[0], pickedDoor[1]], [pickedDoor[2], pickedDoor[3]]])} className="plan__picked" />}
            {chosen &&
              tool === 'select' &&
              !preview &&
              chosen.rings.flatMap((ring, r) =>
                cornersOf(ring).map((p, i) => {
                  const { a, b, length } = wallOf(chosen.rings, r, i)
                  const angle = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI
                  const picked = selection?.type === 'corner' && selection.ring === r && selection.index === i
                  return (
                    <g key={`${r}-${i}`}>
                      {length * scale > 44 && <rect x="-11" y="-3.5" width="22" height="7" rx="3.5" className="plan__grip" transform={`translate(${(a[0] + b[0]) / 2} ${(a[1] + b[1]) / 2}) scale(${1 / scale}) rotate(${angle})`} />}
                      <circle cx={p[0]} cy={p[1]} r={px(picked ? 8 : 5.5)} className={`plan__corner${picked ? ' plan__corner--picked' : ''}`} />
                    </g>
                  )
                }),
              )}
            {outlines.map((space) => (
              <path key={space.id} d={path(space.rings)} className="plan__preview" />
            ))}
            {invalid && chosen && <path d={path(chosen.rings)} className="plan__chosen plan__chosen--invalid" />}
            {preview?.guides.map((guide, i) => <path key={i} d={line(guide)} className="plan__guide" />)}
            {preview?.draw &&
              (tool === 'split' ? (
                <path d={line([preview.draw.from, preview.draw.to])} className="plan__picked" />
              ) : (
                <rect x={Math.min(preview.draw.from[0], preview.draw.to[0])} y={Math.min(preview.draw.from[1], preview.draw.to[1])} width={Math.abs(preview.draw.to[0] - preview.draw.from[0])} height={Math.abs(preview.draw.to[1] - preview.draw.from[1])} className="plan__preview" />
              ))}
          </g>
        )}
      </svg>
      {preview?.note && <output className="plan__note">{preview.note}</output>}
    </div>
  )
}

/** Distance d'un point à un segment. */
function toLine(p: Point, a: Point, b: Point): number {
  return distance(p, onLine(p, a, b))
}

/** Point d'un segment le plus proche d'un autre point. */
function onLine(p: Point, a: Point, b: Point): Point {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
  const k = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)))
  return [Math.round((a[0] + dx * k) * 1000) / 1000, Math.round((a[1] + dy * k) * 1000) / 1000]
}
