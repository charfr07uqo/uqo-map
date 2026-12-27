/**
 * Relie le moteur de carte à React : transmet l'état, les zones cachées par les
 * panneaux et les cadrages demandés, et remonte les gestes.
 */
import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react'
import type { FloorId, Space } from '../../shared/types.ts'
import { MapEngine, type MapState, type Padding } from '../map/MapEngine.ts'
import { useApp } from '../state/AppContext.tsx'
import type { Point } from '../utils/geometry.ts'

export interface MapHandle {
  zoomBy: (factor: number) => void
  home: () => void
  resetNorth: () => void
}

interface MapViewProps {
  ref?: Ref<MapHandle>
  padding: Padding
  textScale?: number
  heading?: number
  /** Hauteur cachée au bas de la carte par un panneau, en pixels. */
  covered?: number
  onYaw?: (degrees: number) => void
  onPick: (space: Space | null, floor: FloorId, p: Point) => void
  /** Un autre pavillon a été touché sur la carte. */
  onBuilding?: (id: string) => void
  /** Position à marquer « Vous êtes ici » (borne en cours de placement comprise). */
  here?: MapState['here']
}

export function MapView({ ref, padding, textScale = 1, heading, covered = 0, onYaw, onPick, onBuilding, here = null }: MapViewProps) {
  const { state, dispatch, campus, route, t } = useApp()
  const container = useRef<HTMLDivElement>(null)
  const engine = useRef<MapEngine | null>(null)
  const [failed, setFailed] = useState(false)
  const callbacks = useRef({ onPick, onYaw, onBuilding })
  const { left, right, top, bottom } = padding

  const mapState = useMemo<MapState>(
    () => ({
      view: state.view, floor: state.floor, spread: state.spread, lang: state.lang, sector: state.sector, satellite: state.satellite,
      selected: state.selected, route: route.route, here, padding: { left, right, top, bottom },
    }),
    [state.view, state.floor, state.spread, state.lang, state.sector, state.satellite, state.selected, route.route, here, left, right, top, bottom],
  )
  const latest = useRef(mapState)

  useEffect(() => {
    callbacks.current = { onPick, onYaw, onBuilding }
  })

  useEffect(() => {
    try {
      engine.current = new MapEngine(container.current!, campus, latest.current, { textScale, heading }, {
        onPick: (space, floor, p) => callbacks.current.onPick(space, floor, p),
        onDive: (floor) => dispatch({ type: 'dive', floor }),
        onSurface: () => dispatch({ type: 'view', view: '3d' }),
        onBuilding: (id) => callbacks.current.onBuilding?.(id),
        onYaw: (degrees) => callbacks.current.onYaw?.(degrees),
      })
    } catch (error) {
      console.error(error)
      setFailed(true)
    }
    return () => {
      engine.current?.dispose()
      engine.current = null
    }
    // le moteur vit aussi longtemps que la page ; les données suivent par setCampus
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textScale, heading, dispatch])

  useEffect(() => engine.current?.setCampus(campus), [campus])

  const lastFocus = useRef<typeof state.focus>(null)
  useEffect(() => {
    latest.current = mapState
    engine.current?.update(mapState)
    const { focus } = state
    if (!focus || focus === lastFocus.current) return
    lastFocus.current = focus
    if (focus.kind === 'home') engine.current?.home()
    else if (focus.kind === 'point') engine.current?.focusPoint(focus.p, focus.radius)
    else if (focus.kind === 'bounds') engine.current?.focusBounds(focus.bounds)
    else {
      const space = campus.spaces.get(focus.id)
      if (space) engine.current?.focusSpace(space)
    }
  }, [mapState, state.focus, campus, state])

  useImperativeHandle(ref, () => ({
    zoomBy: (factor) => engine.current?.zoomBy(factor),
    home: () => engine.current?.home(),
    resetNorth: () => engine.current?.resetNorth(),
  }), [])

  return (
    <div ref={container} className="map" role="application" aria-label={t.map} tabIndex={0}>
      {failed ? <p className="map__error">{t.noWebgl}</p> : <p className="map__credit" style={{ bottom: covered }}>{state.satellite ? `${t.creditPhoto} ${t.creditStreets}` : t.creditStreets}</p>}
    </div>
  )
}
