/**
 * Modèle de la carte utilisé par l'interface : fusionne le bâtiment tiré des
 * plans avec les modifications de l'administration et indexe les lieux.
 */
import { pavilionOf, type Pavilion } from '../../shared/sites.ts'
import { NO_CHANGES, type Building, type Floor, type FloorId, type Kiosk, type Overrides, type Space } from '../../shared/types.ts'
import { applyLayouts } from './layout.ts'
import type { Place } from './search.ts'

export interface CampusMap {
  pavilion: Pavilion
  /** Faux tant que le pavillon n'est montré que par son emprise. */
  hasPlan: boolean
  building: Building
  /** Bâtiment d'origine, avant les modifications de l'éditeur de plan. */
  plans: Building
  floors: Map<FloorId, Floor>
  spaces: Map<string, Space>
  places: Map<string, Place>
  /** Bornes de ce pavillon. */
  kiosks: Map<string, Kiosk>
}

/**
 * Nœud de navigation le plus proche d'un point.
 *
 * @param building Bâtiment.
 * @param floor Étage visé.
 * @param p Position en mètres.
 * @returns Index du nœud ; -1 si l'étage n'existe pas.
 * @example nearestNode(building, "RDC", [0, 0]) // 1234
 */
export function nearestNode(building: Building, floor: FloorId, p: [number, number]): number {
  const level = building.floors.findIndex((item) => item.id === floor)
  let best = -1
  let distance = Infinity
  building.nav.nodes.forEach(([k, x, y], index) => {
    const d = (x - p[0]) ** 2 + (y - p[1]) ** 2
    if (k === level && d < distance) {
      best = index
      distance = d
    }
  })
  return best
}

/**
 * Applique les modifications de l'administration au bâtiment.
 *
 * @param id Identifiant du pavillon.
 * @param plans Bâtiment tiré des plans.
 * @param overrides Modifications enregistrées sur le serveur.
 * @returns Carte prête à afficher et à chercher ; les locaux masqués n'ont plus de lieu.
 * @example buildCampus("tache", building, overrides).places.get("RDC:B-0250")?.name?.fr // "Gymnase"
 */
export function buildCampus(id: string, plans: Building, overrides: Overrides): CampusMap {
  const changes = overrides.buildings[id] ?? NO_CHANGES
  const building = applyLayouts(plans, changes.layouts)
  const spaces = new Map<string, Space>()
  const places = new Map<string, Place>()
  for (const original of building.spaces) {
    const change = changes.spaces[original.id]
    const space: Space = change
      ? {
          ...original,
          code: change.code ?? original.code,
          label: change.label ? (change.label.fr || change.label.en ? change.label : undefined) : original.label,
          keywords: change.keywords ?? original.keywords,
          hidden: change.hidden,
        }
      : original
    spaces.set(space.id, space)
    if (space.hidden || !(space.code || space.label)) continue
    places.set(space.id, {
      id: space.id,
      type: 'space',
      code: space.code ?? '',
      name: space.label ?? null,
      floor: space.floor,
      sector: space.sector,
      kind: space.kind,
      p: space.center,
      node: space.node,
    })
  }
  for (const door of building.entrances) {
    const doorId = `porte:${door.number}`
    places.set(doorId, {
      id: doorId,
      type: 'entrance',
      code: door.number,
      name: { fr: `Porte ${door.number}`, en: `Door ${door.number}` },
      floor: door.floor,
      sector: door.sector,
      kind: 'entrance',
      p: door.p,
      node: door.node,
    })
  }
  return {
    pavilion: pavilionOf(id),
    hasPlan: plans.spaces.length > 0,
    building,
    plans,
    floors: new Map(building.floors.map((floor) => [floor.id, floor])),
    spaces,
    places,
    kiosks: new Map(overrides.kiosks.filter((kiosk) => kiosk.building === id).map((kiosk) => [kiosk.id, kiosk])),
  }
}

/**
 * Lieu correspondant à une borne, utilisable comme point de départ.
 *
 * @param building Bâtiment.
 * @param kiosk Borne configurée par l'administration.
 * @returns Lieu de type « kiosk » relié au réseau de circulation.
 * @example kioskPlace(building, kiosk).id // "borne:hall-b"
 */
export function kioskPlace(building: Building, kiosk: Kiosk): Place {
  return {
    id: `borne:${kiosk.id}`,
    type: 'kiosk',
    code: '',
    name: { fr: kiosk.name, en: kiosk.name },
    floor: kiosk.floor,
    sector: '',
    kind: 'kiosk',
    p: kiosk.p,
    node: nearestNode(building, kiosk.floor, kiosk.p),
  }
}
