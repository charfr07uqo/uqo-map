/**
 * Charge à la demande les plans des pavillons et les alentours des campus.
 * Déposer `buildings/<identifiant>.json` suffit à activer le plan d'un pavillon.
 */
import { pavilionOf, shellBuilding, type SiteMap } from '../../shared/sites.ts'
import type { Building } from '../../shared/types.ts'

const plans = import.meta.glob<Building>('./buildings/*.json', { import: 'default' })
const maps = import.meta.glob<SiteMap>('./sites/*.json', { import: 'default' })

/** Vrai si le plan intérieur du pavillon est disponible. */
export const hasPlan = (id: string): boolean => `./buildings/${id}.json` in plans

/** Rues, voisins et photos d'un campus. */
export const loadSite = (id: string): Promise<SiteMap> => maps[`./sites/${id}.json`]()

/** Plan d'un pavillon, ou sa simple emprise si le plan n'existe pas encore. */
export async function loadBuilding(id: string): Promise<Building> {
  if (hasPlan(id)) return plans[`./buildings/${id}.json`]()
  const pavilion = pavilionOf(id)
  return shellBuilding(pavilion, (await loadSite(pavilion.site)).pavilions[pavilion.id])
}
