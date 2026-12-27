/**
 * Couleurs de la carte : secteurs repris des plans, tons de la charte de l'UQO.
 */
import type { SectorId, Space } from '../../shared/types.ts'

export interface SectorColors {
  /** Teinte vive : pastilles, légende. */
  strong: string
  /** Teinte pâle : plancher des locaux. */
  fill: string
  /** Texte lisible sur la teinte vive. */
  ink: string
}

export const SECTORS: Record<SectorId, SectorColors> = {
  A: { strong: '#5F93A1', fill: '#A3C6CF', ink: '#0F1F27' },
  B: { strong: '#00ADEF', fill: '#A2DCF7', ink: '#04202C' },
  C: { strong: '#1475BD', fill: '#B7D2EC', ink: '#FFFFFF' },
  D: { strong: '#59666E', fill: '#BEC6CB', ink: '#FFFFFF' },
  E: { strong: '#29B08A', fill: '#A0DECA', ink: '#04231A' },
  F: { strong: '#00A8B5', fill: '#93DBE1', ink: '#04252A' },
  R: { strong: '#B98F58', fill: '#E8D6BA', ink: '#231805' },
}

export const COLORS = {
  corridor: '#F6F9FA',
  neutral: '#E3E9EC',
  slab: '#FFFFFF',
  slabSide: '#B4C3CA',
  wallTop: '#3A5361',
  wallSide: '#EEF3F5',
  stair: '#FFFFFF',
  tread: '#8CA0AB',
  water: '#4FB6DE',
  door: '#9FB1BB',
  exit: '#E05A3A',
  /** Portes et corridors à accès restreint. */
  locked: '#B07A00',
  restricted: '#F1E7CF',
  dimmed: '#EDF1F3',
  /** Alentours dessinés. */
  road: '#FBFCFC',
  neighbour: '#CFD9DE',
  river: '#B5D3E0',
  /** Pavillons de l'UQO montrés sans leur plan. */
  pavilion: '#7FB2C6',
  pavilionSide: '#4F8CA4',
  route: '#E8462B',
  routeCasing: '#FFFFFF',
  selection: '#005477',
}

/** Couleur de plancher d'un espace, atténuée si un autre secteur est mis en valeur. */
export function floorColor(space: Space, highlighted: SectorId | null): string {
  if (highlighted && space.sector !== highlighted) return space.kind === 'corridor' ? COLORS.corridor : COLORS.dimmed
  if (space.kind === 'corridor') return space.restricted ? COLORS.restricted : COLORS.corridor
  if (space.kind === 'stair' || space.kind === 'elevator') return COLORS.stair
  if (space.hidden || !space.sector) return COLORS.neutral
  return SECTORS[space.sector].fill
}
