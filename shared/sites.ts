/**
 * Campus et pavillons de l'UQO, décrits dans src/data/sites.json (fichier lu
 * aussi par pipeline/surroundings.py). Un pavillon sans plan intérieur est
 * montré sur la carte par son emprise.
 */
import catalog from '../src/data/sites.json' with { type: 'json' }
import type { Bilingual, Building, Ring } from './types.ts'

/** [x min, y min, x max, y max], en mètres dans le repère du campus. */
export type Zone = [number, number, number, number]

export interface Site {
  id: string
  name: Bilingual
  /** Direction du nord, en degrés dans le sens horaire (0 = haut du plan). */
  north: number
}

export interface Pavilion {
  id: string
  site: string
  name: Bilingual
  /** Nom court, pour les listes. */
  short: string
  address: string
  /** Orientation de repos de la carte, en degrés (0 = haut du plan). */
  heading: number
}

/** Endroit où écrire un nom de rue : nom, point, direction et longueur disponible. */
export type StreetLabel = [name: string, x: number, y: number, dx: number, dy: number, length: number]

/** Alentours d'un campus, produits par pipeline/surroundings.py. */
export interface SiteMap {
  zone: Zone
  /** Vue d'ensemble, puis une photo détaillée par pavillon (`building`). */
  photos: { name: string; area: Zone; building?: string }[]
  /** Emprise au sol de chaque pavillon du campus. */
  pavilions: Record<string, Ring[][]>
  roads: Ring[][]
  paths: Ring[][]
  buildings: Ring[][]
  water: Ring[][]
  streets: StreetLabel[]
}

/** Pavillon ouvert quand l'adresse n'en précise pas. */
export const DEFAULT_BUILDING = 'tache'

export const SITES: ReadonlyMap<string, Site> = new Map(catalog.sites.map(({ id, name, angle }) => [id, { id, name, north: (360 - angle) % 360 }]))

export const BUILDINGS: ReadonlyMap<string, Pavilion> = new Map(catalog.buildings.map(({ id, site, name, short, address, heading }) => [id, { id, site, name, short, address, heading }]))

/**
 * Pavillon correspondant à un identifiant.
 *
 * @param id Identifiant, par exemple lu dans l'adresse.
 * @returns Le pavillon, ou celui par défaut si l'identifiant est inconnu.
 * @example pavilionOf("lucien-brault").site // "gatineau"
 */
export function pavilionOf(id: string | null | undefined): Pavilion {
  return BUILDINGS.get(id ?? '') ?? BUILDINGS.get(DEFAULT_BUILDING)!
}

/**
 * Bâtiment réduit à son emprise, en attendant les plans intérieurs.
 *
 * @param pavilion Pavillon à représenter.
 * @param outline Emprise au sol, dans le repère du campus.
 * @returns Bâtiment d'un seul étage, sans local ni itinéraire.
 * @example shellBuilding(pavilion, map.pavilions[pavilion.id]).spaces // []
 */
export function shellBuilding(pavilion: Pavilion, outline: Ring[][]): Building {
  return {
    meta: { building: pavilion.name.fr, address: pavilion.address, source: '', unit: 'm' },
    floors: [{ id: 'RDC', level: 0, name: { fr: 'Rez-de-chaussée', en: 'Ground floor' }, outline, walls: [], treads: [], steps: [], doors: [] }],
    spaces: [],
    entrances: [],
    marks: [],
    amenities: [],
    connectors: [],
    nav: { nodes: [], edges: [] },
  }
}
