import type { Point, Corridor } from '../types/index.ts';
import { distance } from './geometry.ts';

// Helper to use Points as Map keys
const pointToKey = (p: Point): string => `${p.x},${p.y}`;

export const findShortestPath = (
  startPoint: Point,
  endPoint: Point,
  corridors: Corridor[]
): Point[] | null => {
  if (corridors.length === 0) return null;

  const graph: Map<string, Map<string, number>> = new Map();
  const allAnchorPoints: Map<string, Point> = new Map();

  // 1. Build graph from corridor anchor points
  corridors.forEach(corridor => {
    const key1 = pointToKey(corridor.p1);
    const key2 = pointToKey(corridor.p2);
    const dist = distance(corridor.p1, corridor.p2);

    if (!graph.has(key1)) graph.set(key1, new Map());
    if (!graph.has(key2)) graph.set(key2, new Map());

    graph.get(key1)!.set(key2, dist);
    graph.get(key2)!.set(key1, dist);

    allAnchorPoints.set(key1, corridor.p1);
    allAnchorPoints.set(key2, corridor.p2);
  });

  if (allAnchorPoints.size === 0) return null;

  // 2. Find the closest corridor anchor to the start and end points
  let startNodeKey: string | null = null;
  let endNodeKey: string | null = null;
  let minStartDist = Infinity;
  let minEndDist = Infinity;

  allAnchorPoints.forEach((anchorPoint, key) => {
    const distToStart = distance(startPoint, anchorPoint);
    if (distToStart < minStartDist) {
      minStartDist = distToStart;
      startNodeKey = key;
    }

    const distToEnd = distance(endPoint, anchorPoint);
    if (distToEnd < minEndDist) {
      minEndDist = distToEnd;
      endNodeKey = key;
    }
  });

  if (!startNodeKey || !endNodeKey) return null;
  
  // If start and end snap to the same point, path is direct
  if (startNodeKey === endNodeKey) {
      const anchor = allAnchorPoints.get(startNodeKey)!;
      return [startPoint, anchor, endPoint];
  }

  // 3. Dijkstra's Algorithm to find path between the two anchor points
  const distances = new Map<string, number>();
  const prev = new Map<string, string | null>();
  const pq = new Set<string>(); // Using a Set as a simple priority queue

  allAnchorPoints.forEach((_, key) => {
    distances.set(key, Infinity);
    prev.set(key, null);
    pq.add(key);
  });

  distances.set(startNodeKey, 0);

  while (pq.size > 0) {
    // Find vertex in pq with smallest distance
    let u: string | null = null;
    pq.forEach(vertex => {
      if (u === null || distances.get(vertex)! < distances.get(u!)!) {
        u = vertex;
      }
    });

    if (u === null) break;
    pq.delete(u);

    // If we've reached the destination, we can stop
    if (u === endNodeKey) break;

    const neighbors = graph.get(u);
    if (neighbors) {
      neighbors.forEach((weight, v) => {
        if (pq.has(v)) { // Only consider vertices still in the queue
          const alt = distances.get(u!)! + weight;
          if (alt < distances.get(v)!) {
            distances.set(v, alt);
            prev.set(v, u);
          }
        }
      });
    }
  }

  // 4. Reconstruct path from corridor anchors
  const corridorPath: Point[] = [];
  let current: string | null = endNodeKey;
  while (current) {
    const point = allAnchorPoints.get(current);
    if (point) {
        corridorPath.unshift(point);
    }
    current = prev.get(current) ?? null;
  }

  // Ensure the path was found and starts at the correct anchor
  if (corridorPath.length === 0 || pointToKey(corridorPath[0]) !== startNodeKey) {
    return null; // No path found between the anchors
  }

  // 5. Combine with actual start and end points for the final path
  return [startPoint, ...corridorPath, endPoint];
};
