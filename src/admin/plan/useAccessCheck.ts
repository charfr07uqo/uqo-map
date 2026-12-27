/** Espaces que le plan en cours laisse sans accès, calculés en arrière-plan. */
import { useEffect, useRef, useState } from 'react'
import type { Building, BuildingOverrides } from '../../../shared/types.ts'
import type { AccessReply, AccessRequest } from './access.worker.ts'

const PAUSE = 250

export function useAccessCheck(building: Building, layouts: BuildingOverrides['layouts']): Set<string> {
  const worker = useRef<Worker>(null)
  const ticket = useRef(0)
  const [isolated, setIsolated] = useState<Set<string>>(new Set())

  useEffect(() => {
    const created = new Worker(new URL('./access.worker.ts', import.meta.url), { type: 'module' })
    created.onmessage = ({ data }: MessageEvent<AccessReply>) => {
      // seule la réponse au dernier état compte
      if (data.ticket === ticket.current) setIsolated(new Set(data.isolated))
    }
    created.postMessage({ building } satisfies AccessRequest)
    worker.current = created
    return () => created.terminate()
  }, [building])

  useEffect(() => {
    const timer = setTimeout(() => worker.current?.postMessage({ ticket: ++ticket.current, layouts } satisfies AccessRequest), PAUSE)
    return () => clearTimeout(timer)
  }, [building, layouts])

  return isolated
}
