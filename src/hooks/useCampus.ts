/**
 * Charge les modifications de l'administration et les garde à jour en direct.
 * Sans serveur, la carte fonctionne avec la dernière version connue.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { EMPTY_OVERRIDES, type Building, type Overrides } from '../../shared/types.ts'
import { buildCampus, type CampusMap } from '../utils/campus.ts'

const CACHE_KEY = 'uqo-carte-modifications'

function readCache(): Overrides {
  try {
    return (JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as Overrides | null) ?? EMPTY_OVERRIDES
  } catch {
    return EMPTY_OVERRIDES
  }
}

export interface CampusData {
  campus: CampusMap
  overrides: Overrides
  /** Applique tout de suite une réponse du serveur, sans attendre la diffusion. */
  accept: (overrides: Overrides) => void
  /** Vrai une fois la première réponse (ou l'échec) reçue. */
  settled: boolean
}

export function useCampus(building: Building): CampusData {
  const [overrides, setOverrides] = useState(readCache)
  const [settled, setSettled] = useState(false)
  const accept = useCallback((next: Overrides) => {
    setOverrides((current) => (current.revision === next.revision ? current : next))
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(next))
    } catch {
      // stockage plein ou interdit : la carte reste utilisable
    }
  }, [])

  useEffect(() => {
    let active = true
    const refresh = async () => {
      try {
        const response = await fetch('/api/overrides')
        if (response.ok && active) accept((await response.json()) as Overrides)
      } catch {
        // serveur injoignable : on garde la dernière version connue
      } finally {
        if (active) setSettled(true)
      }
    }
    void refresh()
    const events = new EventSource('/api/events')
    events.onmessage = () => void refresh()
    return () => {
      active = false
      events.close()
    }
  }, [accept])

  const campus = useMemo(() => buildCampus(building, overrides), [building, overrides])
  return { campus, overrides, accept, settled }
}
