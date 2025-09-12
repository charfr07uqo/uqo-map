export type FloorId = 'sous-sol' | 'rdc' | '1' | '2' | '3';
export type SectorKey = 'secteurA' | 'secteurB' | 'secteurC' | 'secteurD' | 'secteurE' | 'secteurF';

export type SpecialRoomType = 'toilet' | 'parking' | 'finance' | 'security';
export type VerticalConnectorType = 'stair' | 'elevator';


export type ActiveTool = 'select' | 'draw-corridor' | 'set-start-point' | 'add-exterior-door' | 'add-stair' | 'add-elevator';

export interface Point {
  x: number;
  y: number;
}

export interface ExteriorDoor {
  id: string;
  name: string;
  position: Point;
}

export interface Corridor {
  id: string;
  p1: Point;
  p2: Point;
}

export interface RoomPart {
  id: string;
  shape: 'rectangle' | 'triangle' | 'semicircle';
  x: number;
  y: number;
  width: number;
  height: number;
  orientation?: 'n' | 's' | 'e' | 'w'; // Kept for migration
  rotation?: number; // New: 0-360 degrees
}

export interface Door {
  id: string;
  partId: string;
  wall?: 'n' | 's' | 'e' | 'w'; // Kept for data migration
  offset?: number; // Kept for data migration
  perimeterOffset: number; // Position along the perimeter (0 to 1)
  width: number;
  swingDirection: 'left' | 'right';
}

export interface Room {
  id: string;
  code: string;
  label?: string;
  sector: SectorKey;
  parts: RoomPart[];
  specialType?: SpecialRoomType;
  doors?: Door[];
}

export interface VerticalConnector {
  id: string;
  type: VerticalConnectorType;
  code: string;
  parts: RoomPart[];
  connectedFloors: FloorId[];
}

export interface Sector {
  name:string;
  color: string;
}

export type SectorInfo = Record<SectorKey, Sector>;

export interface SpecialType {
  name: string;
  icon: string;
  unicode: string;
}

export type SpecialTypeInfo = Record<SpecialRoomType | VerticalConnectorType, SpecialType>;

export interface SearchableItem {
  id: string;
  type: 'room' | 'door' | 'stair' | 'elevator';
  name: string;
  displayName: string;
}

export interface ImageConfig {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LayoutConfig {
  image: ImageConfig;
  dataScale: number;
}

export type MapData = {
    rooms: Room[];
    corridors: Corridor[];
    exteriorDoors?: ExteriorDoor[];
    verticalConnectors?: VerticalConnector[];
    layout?: LayoutConfig;
};