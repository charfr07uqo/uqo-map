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

export interface Floor {
  id: FloorId
  level: number
  name: Bilingual
  outline: Ring[][]
  walls: Ring[][]
  treads: [number, number, number, number][]
  steps: Ring[]
  /** [x charnière, y charnière, x butée, y butée, 1 si extérieure] */
  doors: [number, number, number, number, number][]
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
  stops: { floor: FloorId; node: number }[]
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
  }
}

/** Modification d'un local par l'administration ; un champ absent garde la valeur du plan. */
export interface SpaceOverride {
  code?: string
  label?: Bilingual
  keywords?: string
  hidden?: boolean
}

/** Borne tactile installée à un endroit fixe. */
export interface Kiosk {
  id: string
  name: string
  floor: FloorId
  p: [number, number]
  /** Direction du regard de la personne devant la borne, en degrés (0 = haut du plan, sens horaire). */
  heading: number
}

/** Contenu du fichier de données du serveur. */
export interface Overrides {
  revision: number
  spaces: Record<string, SpaceOverride>
  kiosks: Kiosk[]
}

export const EMPTY_OVERRIDES: Overrides = { revision: 0, spaces: {}, kiosks: [] }
