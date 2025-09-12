import type { Room, RoomPart, Point, SectorKey, Corridor, ExteriorDoor, VerticalConnector, VerticalConnectorType, FloorId } from '../types/index.ts';
import { getRoomCenter as getRoomCenterUtil, distance, getVerticalConnectorCenter as getVerticalConnectorCenterUtil } from '../utils/geometry.ts';

export const getRoomCenter = getRoomCenterUtil;
export const getVerticalConnectorCenter = getVerticalConnectorCenterUtil;

export const mergeRooms = (rooms: Room[], selectedRoomIds: string[]): { remainingRooms: Room[], mergedRoom: Room } => {
    const roomsToMerge = rooms.filter(room => selectedRoomIds.includes(room.id));
    const baseRoom = rooms.find(r => r.id === selectedRoomIds[0])!;
    const otherParts = roomsToMerge.filter(r => r.id !== baseRoom.id).flatMap(r => r.parts);
    const mergedRoom: Room = { ...baseRoom, parts: [...baseRoom.parts, ...otherParts] };
    const remainingRooms = rooms.filter(room => !selectedRoomIds.includes(room.id));
    return { remainingRooms, mergedRoom };
};

export const splitRoom = (rooms: Room[], roomToSplitId: string): { remainingRooms: Room[], updatedOriginalRoom: Room, newRooms: Room[] } | null => {
    const roomToSplit = rooms.find(r => r.id === roomToSplitId);
    if (!roomToSplit || roomToSplit.parts.length <= 1) {
        return null;
    }
    const updatedOriginalRoom: Room = { ...roomToSplit, parts: [roomToSplit.parts[0]] };
    const newRooms: Room[] = roomToSplit.parts.slice(1).map((part, index) => ({
        id: `room-split-${part.id}-${Date.now() + index}`, code: `${roomToSplit.code} (Partie)`, sector: roomToSplit.sector, parts: [part],
    }));
    const remainingRooms = rooms.filter(r => r.id !== roomToSplitId);
    return { remainingRooms, updatedOriginalRoom, newRooms };
};

export const addDroppedRoom = (sector: SectorKey, shape: RoomPart['shape'], pos: Point): Room => {
    const newRoomId = `room-new-${Date.now()}`;
    return {
      id: newRoomId, code: 'NOUV-0000', label: '', sector: sector,
      parts: [{
        id: `p-new-${Date.now()}`, shape, x: pos.x - 50, y: pos.y - 40, width: 100, height: 80, rotation: 0,
      }]
    };
};

export const addDroppedStairOrElevator = (type: VerticalConnectorType, pos: Point, currentFloor: FloorId): VerticalConnector => {
    const newId = `${type}-new-${Date.now()}`;
    const code = type === 'stair' ? 'ESC-NOUV' : 'ASC-NOUV';
    return {
      id: newId,
      type,
      code,
      connectedFloors: [currentFloor],
      parts: [{
        id: `p-new-${Date.now()}`, shape: 'rectangle', x: pos.x - 20, y: pos.y - 20, width: 40, height: 40, rotation: 0,
      }]
    };
};

export const addExteriorDoor = (doors: ExteriorDoor[] | undefined, position: Point): ExteriorDoor => {
    const newDoorId = `ext-door-${Date.now()}`;
    return {
        id: newDoorId,
        name: `${(doors?.length || 0) + 1}`,
        position,
    };
}

export const determineSectorFromPosition = (pos: Point, allRooms: Room[], defaultSector: SectorKey = 'secteurC'): SectorKey => {
    const SEARCH_RADIUS = 300;
    const sectorCounts: Partial<Record<SectorKey, number>> = {};

    for (const room of allRooms) {
        const roomCenter = getRoomCenter(room);
        if (roomCenter) {
            const d = distance(pos, roomCenter);
            if (d < SEARCH_RADIUS) {
                sectorCounts[room.sector] = (sectorCounts[room.sector] || 0) + 1;
            }
        }
    }

    if (Object.keys(sectorCounts).length === 0) {
        return defaultSector;
    }

    const mostCommonSector = Object.entries(sectorCounts).reduce(
        (a, b) => ((b[1] ?? 0) > (a[1] ?? 0) ? b : a)
    )[0] as SectorKey;
    
    return mostCommonSector;
};

export const moveExteriorDoor = (corridors: Corridor[], doors: ExteriorDoor[], movedDoor: ExteriorDoor, newPosition: Point): { updatedCorridors: Corridor[], updatedDoors: ExteriorDoor[] } => {
    const doorInCurrentState = (doors || []).find(d => d.id === movedDoor.id);

    // If for some reason the door isn't in the current state, we can't reliably update corridors.
    // Just update the door's position and return. This is a safe fallback.
    if (!doorInCurrentState) {
        const updatedDoors = (doors || []).map(d =>
            d.id === movedDoor.id ? { ...d, position: newPosition } : d
        );
        return { updatedCorridors: corridors, updatedDoors };
    }

    const oldPosition = doorInCurrentState.position;

    const updatedDoors = (doors || []).map(d =>
      d.id === movedDoor.id ? { ...d, position: newPosition } : d
    );
    
    const updatedCorridors = corridors.map(c => {
      // Using a small tolerance for floating point comparison
      const isClose = (p1: Point, p2: Point) => Math.abs(p1.x - p2.x) < 0.01 && Math.abs(p1.y - p2.y) < 0.01;

      const p1Matches = isClose(c.p1, oldPosition);
      const p2Matches = isClose(c.p2, oldPosition);

      if (p1Matches || p2Matches) {
        return { 
          ...c, 
          p1: p1Matches ? newPosition : c.p1, 
          p2: p2Matches ? newPosition : c.p2 
        };
      }
      return c;
    });

    return { updatedCorridors, updatedDoors };
};

export const moveVerticalConnector = (
    corridors: Corridor[],
    globalConnectors: VerticalConnector[],
    movedConnector: VerticalConnector,
    dx: number,
    dy: number
): { updatedCorridors: Corridor[], updatedGlobalVerticalConnectors: VerticalConnector[] } => {
    const oldCenter = getVerticalConnectorCenter(movedConnector);

    const updatedGlobalVerticalConnectors = globalConnectors.map(vc =>
        vc.id === movedConnector.id
            ? { ...vc, parts: movedConnector.parts.map(p => ({ ...p, x: p.x + dx, y: p.y + dy })) }
            : vc
    );
    
    if (!oldCenter) {
        // Can't move connections if there's no center, but still move the VC itself
        return { updatedCorridors: corridors, updatedGlobalVerticalConnectors: updatedGlobalVerticalConnectors };
    }

    const newCenter = { x: oldCenter.x + dx, y: oldCenter.y + dy };

    const updatedCorridors = corridors.map(c => {
        const isClose = (p1: Point, p2: Point) => Math.abs(p1.x - p2.x) < 0.01 && Math.abs(p1.y - p2.y) < 0.01;
        const p1Matches = isClose(c.p1, oldCenter);
        const p2Matches = isClose(c.p2, oldCenter);
        if (p1Matches || p2Matches) {
            return { ...c, p1: p1Matches ? newCenter : c.p1, p2: p2Matches ? newCenter : c.p2 };
        }
        return c;
    });

    return { updatedCorridors, updatedGlobalVerticalConnectors };
};

export const splitCorridor = (corridors: Corridor[], corridorId: string): Corridor[] | null => {
    const corridorToSplit = corridors.find(c => c.id === corridorId);
    if (!corridorToSplit) {
        return null;
    }
    const { p1, p2 } = corridorToSplit;
    const midPoint = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
    const newCorridor1: Corridor = { id: `corridor-split-${Date.now()}-a`, p1, p2: midPoint };
    const newCorridor2: Corridor = { id: `corridor-split-${Date.now()}-b`, p1: midPoint, p2 };
    const remainingCorridors = corridors.filter(c => c.id !== corridorId);
    return [...remainingCorridors, newCorridor1, newCorridor2];
};