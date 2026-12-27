/** Appels à l'API d'administration ; les erreurs portent un code traduisible. */
import type { FloorId, FloorLayout, Kiosk, Overrides, SpaceOverride } from '../../shared/types.ts'

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new Error('network')
  }
  const data = (await response.json().catch(() => ({ error: 'network' }))) as T & { error?: string }
  if (!response.ok) throw new Error(data.error ?? 'unknown')
  return data
}

export const api = {
  session: () => call<{ admin: boolean }>('GET', '/session'),
  login: (password: string) => call<{ admin: boolean }>('POST', '/login', { password }),
  logout: () => call<{ admin: boolean }>('POST', '/logout', {}),
  saveSpace: (building: string, id: string, change: SpaceOverride) => call<Overrides>('PUT', `/buildings/${building}/spaces/${encodeURIComponent(id)}`, change),
  resetSpace: (building: string, id: string) => call<Overrides>('DELETE', `/buildings/${building}/spaces/${encodeURIComponent(id)}`),
  saveLayout: (building: string, floor: FloorId, layout: FloorLayout) => call<Overrides>('PUT', `/buildings/${building}/layouts/${floor}`, layout),
  saveKiosk: ({ id, ...kiosk }: Kiosk) => call<Overrides>('PUT', `/kiosks/${id}`, kiosk),
  removeKiosk: (id: string) => call<Overrides>('DELETE', `/kiosks/${id}`),
}
