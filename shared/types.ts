/**
 * Types communs à l'interface et au serveur : modèle du bâtiment produit par le
 * pipeline de cartographie, et modifications saisies par l'administration.
 */

/** Texte affiché dans les deux langues de l'interface. */
export interface Bilingual {
  fr: string
  en: string
}

export type FloorId = 'SS' | 'RDC' | '1' | '2' | '3'
export type SpaceKind = 'room' | 'corridor' | 'stair' | 'elevator' | 'washroom'
export type SectorId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'R'

/** Anneau de polygone aplati : [x0, y0, x1, y1, ...] en mètres. */
export type Ring = number[]

/** [x charnière, y charnière, x butée, y butée, 1 si extérieure] */
export type Door = [number, number, number, number, number]

export interface Floor {
  id: FloorId
  level: number
  name: Bilingual
  outline: Ring[][]
  walls: Ring[][]
  treads: [number, number, number, number][]
  steps: Ring[]
  doors: Door[]
  /** Portes à accès restreint, désignées par `doorKey`. */
  restrictedDoors?: string[]
}

export interface Space {
  id: string
  floor: FloorId
  code: string | null
  kind: SpaceKind
  sector: SectorId | ''
  rings: Ring[]
  center: [number, number]
  /** Rayon du plus grand cercle inscrit, en mètres. */
  radius: number
  area: number
  node: number
  label?: Bilingual
  keywords?: string
  connector?: string
  water?: Ring
  /** Vrai si l'administration a masqué ce local dans la recherche et sur la carte. */
  hidden?: boolean
  /** Vrai si l'espace n'est pas ouvert au grand public. */
  restricted?: boolean
}

export interface Entrance {
  number: string
  floor: FloorId
  p: [number, number]
  node: number
  kind: string
  automatic: boolean
  sector: SectorId | ''
}

export interface Amenity {
  kind: 'washroom' | 'elevator'
  floor: FloorId
  p: [number, number]
  node: number
}

export interface Connector {
  id: string
  kind: 'elevator' | 'stairs'
  sector: string
  stops: { floor: FloorId; node: number; restricted?: boolean }[]
}

export interface Building {
  meta: { building: string; address: string; source: string; unit: string }
  floors: Floor[]
  spaces: Space[]
  entrances: Entrance[]
  marks: { number: string; floor: FloorId; p: [number, number] }[]
  amenities: Amenity[]
  connectors: Connector[]
  nav: {
    /** [index de l'étage, x, y] */
    nodes: [number, number, number][]
    /** [nœud, nœud, type] ; 0 couloir, 1 intérieur d'un local, 2 marches, 3 extérieur */
    edges: [number, number, number][]
    /** Rang des arêtes qui passent par une porte ou un espace à accès restreint. */
    restricted?: number[]
  }
}

/** Modification d'un local par l'administration ; un champ absent garde la valeur du plan. */
export interface SpaceOverride {
  code?: string
  label?: Bilingual
  keywords?: string
  hidden?: boolean
}

/** Forme et nature d'un espace redessiné ou ajouté dans l'éditeur de plan. */
export interface SpaceShape {
  rings: Ring[]
  kind: SpaceKind
  sector: SectorId | ''
  /** Numéro d'un espace ajouté ; celui d'un espace du plan se change dans « Locaux ». */
  code?: string
}

/** Modifications du plan d'un étage, par rapport au bâtiment tiré des plans. */
export interface FloorLayout {
  /** Augmente à chaque enregistrement ; évite d'écraser le travail d'un collègue. */
  version: number
  /** Espaces redessinés (identifiant du plan) ou ajoutés (« RDC:n1 »). */
  spaces: Record<string, SpaceShape>
  /** Espaces du plan retirés. */
  removed: string[]
  addedDoors: Door[]
  /** Portes du plan retirées, désignées par `doorKey`. */
  removedDoors: string[]
  /** Espaces et portes réservés au personnel ou aux personnes autorisées. */
  restrictedSpaces: string[]
  restrictedDoors: string[]
}

/** Borne tactile installée à un endroit fixe. */
export interface Kiosk {
  id: string
  name: string
  /** Pavillon où elle se trouve (voir `sites.ts`). */
  building: string
  floor: FloorId
  p: [number, number]
  /** Direction du regard de la personne devant la borne, en degrés (0 = haut du plan, sens horaire). */
  heading: number
}

/** Modifications d'un pavillon. */
export interface BuildingOverrides {
  spaces: Record<string, SpaceOverride>
  layouts: Partial<Record<FloorId, FloorLayout>>
}

/** Contenu du fichier de données du serveur. */
export interface Overrides {
  revision: number
  /** Modifications par pavillon ; absent si le pavillon suit ses plans. */
  buildings: Record<string, BuildingOverrides>
  kiosks: Kiosk[]
}

export const NO_CHANGES: BuildingOverrides = { spaces: {}, layouts: {} }
export const EMPTY_OVERRIDES: Overrides = { revision: 0, buildings: {}, kiosks: [] }
export const EMPTY_LAYOUT: FloorLayout = { version: 0, spaces: {}, removed: [], addedDoors: [], removedDoors: [], restrictedSpaces: [], restrictedDoors: [] }

/** Désigne une porte du plan par sa position. */
export const doorKey = (door: Door): string => door.slice(0, 4).join(',')
