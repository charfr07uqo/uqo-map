/**
 * Réagit au toucher d'un local sur la carte : choix d'une extrémité si un
 * itinéraire est en cours de saisie, sélection sinon.
 */
import { useCallback } from 'react'
import type { Space } from '../../shared/types.ts'
import { useApp } from '../state/AppContext.tsx'

export function usePick(): (space: Space | null) => void {
  const { state, dispatch, campus } = useApp()
  return useCallback(
    (space) => {
      const place = space ? (campus.places.get(space.id) ?? null) : null
      if (state.routing) {
        if (!place) return
        if (!state.from) dispatch({ type: 'route', from: place.id })
        else if (!state.to) dispatch({ type: 'route', to: place.id })
        return
      }
      dispatch({ type: 'select', place, focus: false })
    },
    [state.routing, state.from, state.to, dispatch, campus],
  )
}
