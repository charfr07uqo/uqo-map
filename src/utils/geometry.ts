import type { Point, Room, RoomPart, VerticalConnector } from "../types/index.ts";

export const distance = (p1: Point, p2: Point): number => {
  return Math.sqrt(Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2));
};

export const getRoomCenter = (room: Room): Point | null => {
    if (!room.parts || room.parts.length === 0) return null;

    let totalX = 0;
    let totalY = 0;
    let totalArea = 0;

    room.parts.forEach(part => {
        const area = part.width * part.height;
        const centerX = part.x + part.width / 2;
        const centerY = part.y + part.height / 2;
        totalX += centerX * area;
        totalY += centerY * area;
        totalArea += area;
    });

    if (totalArea === 0) {
        const firstPart = room.parts[0];
        return { x: firstPart.x + firstPart.width / 2, y: firstPart.y + firstPart.height / 2 };
    }

    return { x: totalX / totalArea, y: totalY / totalArea };
};

export const getVerticalConnectorCenter = (connector: VerticalConnector): Point | null => {
    if (!connector.parts || connector.parts.length === 0) return null;

    let totalX = 0;
    let totalY = 0;
    let totalArea = 0;

    connector.parts.forEach(part => {
        const area = part.width * part.height; // Approximation for all shapes
        const centerX = part.x + part.width / 2;
        const centerY = part.y + part.height / 2;
        totalX += centerX * area;
        totalY += centerY * area;
        totalArea += area;
    });

    if (totalArea === 0) {
        const firstPart = connector.parts[0];
        return { x: firstPart.x + firstPart.width / 2, y: firstPart.y + firstPart.height / 2 };
    }

    return { x: totalX / totalArea, y: totalY / totalArea };
};

export const findClosestPointOnSegment = (point: Point, p1: Point, p2: Point): { point: Point; distance: number } => {
    const l2 = distance(p1, p2) ** 2;
    if (l2 === 0) return { point: p1, distance: distance(point, p1) };

    let t = ((point.x - p1.x) * (p2.x - p1.x) + (point.y - p1.y) * (p2.y - p1.y)) / l2;
    t = Math.max(0, Math.min(1, t));

    const closestPoint = {
        x: p1.x + t * (p2.x - p1.x),
        y: p1.y + t * (p2.y - p1.y),
    };

    return { point: closestPoint, distance: distance(point, closestPoint) };
};
