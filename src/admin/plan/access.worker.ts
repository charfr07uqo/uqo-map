/**
 * Vérifie en arrière-plan quels espaces perdent tout accès : recalculer les
 * itinéraires d'un étage peut prendre une seconde, l'éditeur reste fluide.
 */
import type { Building, BuildingOverrides } from '../../../shared/types.ts'
import { applyLayouts } from '../../utils/layout.ts'
import { isolatedSpaces } from '../../utils/layoutNav.ts'

export type AccessRequest = { building: Building } | { ticket: number; layouts: BuildingOverrides['layouts'] }
export interface AccessReply {
  ticket: number
  isolated: string[]
}

let building: Building | null = null
let before = new Set<string>()

self.onmessage = ({ data }: MessageEvent<AccessRequest>) => {
  if ('building' in data) {
    building = data.building
    before = isolatedSpaces(building)
    return
  }
  if (!building) return
  const isolated = [...isolatedSpaces(applyLayouts(building, data.layouts))].filter((id) => !before.has(id))
  self.postMessage({ ticket: data.ticket, isolated } satisfies AccessReply)
}
