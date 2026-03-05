import React, { useState, useEffect, RefObject, useRef, useCallback } from 'react';
import type { Room, Point, Corridor, ActiveTool, ExteriorDoor, VerticalConnector, FloorId } from '../../types/index.ts';
import { distance, findClosestPointOnSegment, getVerticalConnectorCenter } from '../../utils/geometry.ts';

export type Interaction = {
  type: 'move' | 'resize' | 'pan' | 'rotate';
  handle?: string;
  startItem?: Room | VerticalConnector;
  startPoint: { x: number; y: number };
  startViewBox?: { x: number; y: number; width: number; height: number };
} | {
  type: 'move-start-point';
  initialMarkerPosition: Point;
  startPoint: { x: number; y: number }; // mouse start point
} | {
  type: 'move-exterior-door';
  startDoor: ExteriorDoor;
  startPoint: { x: number; y: number };
} | {
  type: 'move-corridor-anchor';
  targets: Array<{ corridorId: string; anchorKey: 'p1' | 'p2' }>;
  startPoint: { x: number; y: number };
  draggedPoint: Point;
} | null;

export type SnapResult = {
  type: 'anchor';
  point: Point;
  distance: number;
} | {
  type: 'segment';
  point: Point;
  corridorId: string;
  distance: number;
} | null;

interface UseMapInteractionProps {
  svgRef: RefObject<SVGSVGElement>;
  isEditMode: boolean;
  activeTool: ActiveTool;
  selectedRoomIds: string[];
  corridors: Corridor[];
  exteriorDoors: ExteriorDoor[];
  verticalConnectors: VerticalConnector[];
  onRoomUpdate: (updatedRoom: Room) => void;
  onVerticalConnectorUpdate: (updatedConnector: VerticalConnector) => void;
  onVerticalConnectorMove: (movedConnector: VerticalConnector, dx: number, dy: number) => void;
  onCorridorsUpdate: (updatedCorridors: Corridor[]) => void;
  onExteriorDoorMove: (door: ExteriorDoor, newPosition: Point) => void;
  startPoint: Point | null;
  onStartPointUpdate: (point: Point | null) => void;
  onInteractionStart: () => void;
  initialViewBox: { x: number, y: number, width: number, height: number } | null;
  currentFloorId: FloorId;
}

const SNAP_RADIUS = 20;

const fitViewBoxToContent = (
    contentBox: { x: number; y: number; width: number; height: number; },
    svgElement: SVGSVGElement | null
) => {
    if (!svgElement || !contentBox || contentBox.width <= 0 || contentBox.height <= 0) {
        return { x: 0, y: 0, width: 1800, height: 1200 };
    }
    const { clientWidth: svgWidth, clientHeight: svgHeight } = svgElement;

    // If SVG has no size yet, return the content box as is to avoid division by zero.
    if (svgWidth <= 0 || svgHeight <= 0) {
        return { x: contentBox.x, y: contentBox.y, width: contentBox.width, height: contentBox.height };
    }

    const svgAspectRatio = svgWidth / svgHeight;
    const contentAspectRatio = contentBox.width / contentBox.height;

    let finalViewBox = { ...contentBox };

    if (svgAspectRatio > contentAspectRatio) {
        // SVG is wider than content, so height is the constraint.
        // We need to increase the viewBox width to match the SVG aspect ratio and center it.
        const newWidth = contentBox.height * svgAspectRatio;
        finalViewBox.x -= (newWidth - contentBox.width) / 2;
        finalViewBox.width = newWidth;
    } else {
        // SVG is taller than content, so width is the constraint.
        // We need to increase the viewBox height to match the SVG aspect ratio and center it.
        const newHeight = contentBox.width / svgAspectRatio;
        finalViewBox.y -= (newHeight - contentBox.height) / 2;
        finalViewBox.height = newHeight;
    }
    
    // Add a margin to zoom out slightly, ensuring everything is visible with some padding.
    const MARGIN_PERCENTAGE = 0.05; // 5% margin total (2.5% on each side)
    const marginWidth = finalViewBox.width * MARGIN_PERCENTAGE;
    const marginHeight = finalViewBox.height * MARGIN_PERCENTAGE;
    
    finalViewBox.x -= marginWidth / 2;
    finalViewBox.y -= marginHeight / 2;
    finalViewBox.width += marginWidth;
    finalViewBox.height += marginHeight;

    return finalViewBox;
};


export const useMapInteraction = ({ svgRef, isEditMode, activeTool, selectedRoomIds, corridors, exteriorDoors, verticalConnectors, onRoomUpdate, onVerticalConnectorUpdate, onVerticalConnectorMove, onCorridorsUpdate, onExteriorDoorMove, startPoint, onStartPointUpdate, onInteractionStart, initialViewBox, currentFloorId }: UseMapInteractionProps) => {
  const [interaction, setInteraction] = useState<Interaction>(null);
  const [viewBox, setViewBox] = useState({ x: 0, y: 0, width: 1800, height: 1200 });

  const [drawingCorridor, setDrawingCorridor] = useState<{ p1: Point } | null>(null);
  const [drawPreview, setDrawPreview] = useState<{ p1: Point, p2: Point } | null>(null);
  const [snapResult, setSnapResult] = useState<SnapResult | null>(null);
  const justFinishedRef = useRef(false);

  const resetView = useCallback(() => {
    if (initialViewBox) {
        setViewBox(fitViewBoxToContent(initialViewBox, svgRef.current));
    } else {
        // Fallback for when there's no initialViewBox
        setViewBox({ x: 0, y: 0, width: 1800, height: 1200 });
    }
  }, [initialViewBox, svgRef]);

  // This effect resets the viewbox when initialViewBox changes (on data load or floor change)
  // But we track the floor ID to avoid resetting on every initialViewBox update
  const previousFloorIdRef = useRef<FloorId | null>(null);
  
  useEffect(() => {
    if (initialViewBox && previousFloorIdRef.current !== currentFloorId) {
        previousFloorIdRef.current = currentFloorId;
        // Defer execution to allow the SVG element to have correct client dimensions
        const timer = setTimeout(() => resetView(), 0);
        return () => clearTimeout(timer);
    }
  }, [currentFloorId, resetView, initialViewBox]);

  const getSVGPoint = (e: MouseEvent | React.MouseEvent | React.DragEvent): { x: number; y: number } => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const ctm = svg.getScreenCTM();
    if (ctm) {
        const transformedPoint = pt.matrixTransform(ctm.inverse());
        return { x: transformedPoint.x, y: transformedPoint.y };
    }
    return { x: 0, y: 0 };
  };

  const findSnapPoint = (point: Point, excludePoint?: Point): SnapResult => {
    let closestSnap: SnapResult = null;

    // Check exterior doors first
    for (const door of exteriorDoors) {
        const d = distance(door.position, point);
        if (d < SNAP_RADIUS && (!closestSnap || d < closestSnap.distance)) {
            closestSnap = { type: 'anchor', point: door.position, distance: d };
        }
    }
    
    // Check vertical connectors
    for (const vc of verticalConnectors) {
      const center = getVerticalConnectorCenter(vc);
      if (center) {
        const d = distance(point, center);
        if (d < SNAP_RADIUS && (!closestSnap || d < closestSnap.distance)) {
            closestSnap = { type: 'anchor', point: center, distance: d };
        }
      }
    }

    for (const corridor of corridors) {
        // Check endpoints (anchors)
        for (const p of [corridor.p1, corridor.p2]) {
            if (excludePoint && p.x === excludePoint.x && p.y === excludePoint.y) {
                continue;
            }
            const d = distance(p, point);
            if (d < SNAP_RADIUS && (!closestSnap || d < closestSnap.distance)) {
                closestSnap = { type: 'anchor', point: p, distance: d };
            }
        }

        // Check segment
        const segmentSnap = findClosestPointOnSegment(point, corridor.p1, corridor.p2);
        
        // Don't snap to segment if the snap point is effectively at an endpoint
        const distToP1 = distance(segmentSnap.point, corridor.p1);
        const distToP2 = distance(segmentSnap.point, corridor.p2);
        if (distToP1 < 1 || distToP2 < 1) { // If it's basically on the endpoint, ignore segment snap
            continue;
        }

        if (segmentSnap.distance < SNAP_RADIUS && (!closestSnap || segmentSnap.distance < closestSnap.distance)) {
            closestSnap = { type: 'segment', point: segmentSnap.point, corridorId: corridor.id, distance: segmentSnap.distance };
        }
    }

    return closestSnap;
  };

  const handleMouseDown = (
    e: React.MouseEvent, 
    target: Room | VerticalConnector | { corridorId: string; anchor: 'p1' | 'p2' } | ExteriorDoor | null, 
    type: 'move' | 'resize' | 'pan' | 'rotate' | 'move-corridor-anchor' | 'move-start-point' | 'move-exterior-door', 
    handle = 'move'
  ) => {
    if (e.button !== 0) return;

    if (isEditMode && activeTool === 'draw-corridor') {
      e.stopPropagation();
      const currentPoint = getSVGPoint(e.nativeEvent);
      
      if (drawingCorridor) {
        // This is the second click, finishing the corridor.
        onInteractionStart(); // Save state before adding the new corridor
        const snap = findSnapPoint(currentPoint, drawingCorridor.p1);
        const finalPoint = snap?.point || currentPoint;

        if (snap && snap.type === 'segment') {
          // Split existing corridor and add the new one.
          const corridorToSplit = corridors.find(c => c.id === snap.corridorId);
          if (corridorToSplit) {
            const remainingCorridors = corridors.filter(c => c.id !== snap.corridorId);
            const newSegment1: Corridor = {
              id: `corridor-${Date.now()}-a`,
              p1: corridorToSplit.p1,
              p2: snap.point,
            };
            const newSegment2: Corridor = {
              id: `corridor-${Date.now()}-b`,
              p1: snap.point,
              p2: corridorToSplit.p2,
            };
            const userCorridor: Corridor = {
              id: `corridor-${Date.now()}`,
              p1: drawingCorridor.p1,
              p2: snap.point,
            };
            onCorridorsUpdate([...remainingCorridors, newSegment1, newSegment2, userCorridor]);
          }
        } else {
          // Normal corridor creation (or snap to anchor).
          const newCorridor: Corridor = {
            id: `corridor-${Date.now()}`,
            p1: drawingCorridor.p1,
            p2: finalPoint,
          };
          onCorridorsUpdate([...corridors, newCorridor]);
        }

        setDrawingCorridor(null);
        setDrawPreview(null);
        setSnapResult(null);
      } else {
        // First click, starting the corridor.
        const snap = findSnapPoint(currentPoint);
        const finalPoint = snap?.point || currentPoint;
        setDrawingCorridor({ p1: finalPoint });
      }
      return;
    }

    if (type === 'move-start-point') {
        e.stopPropagation();
        if (!startPoint) return;
        document.body.style.userSelect = 'none';
        setInteraction({
            type: 'move-start-point',
            startPoint: getSVGPoint(e.nativeEvent),
            initialMarkerPosition: startPoint
        });
        return;
    }

    if (type === 'move-exterior-door') {
        e.stopPropagation();
        document.body.style.userSelect = 'none';
        onInteractionStart();
        setInteraction({ type, startDoor: target as ExteriorDoor, startPoint: getSVGPoint(e.nativeEvent) });
        return;
    }
    
    if (isEditMode && activeTool === 'select' && type === 'move-corridor-anchor' && target && 'corridorId' in target) {
      e.stopPropagation();
      document.body.style.userSelect = 'none';
      onInteractionStart();
      
      const startCorridor = corridors.find(c => c.id === target.corridorId);
      if (!startCorridor) return;

      const draggedPoint = startCorridor[target.anchor];
      const targetsToMove: Array<{ corridorId: string; anchorKey: 'p1' | 'p2' }> = [];
      
      corridors.forEach(corridor => {
        if (corridor.p1.x === draggedPoint.x && corridor.p1.y === draggedPoint.y) {
          targetsToMove.push({ corridorId: corridor.id, anchorKey: 'p1' });
        }
        if (corridor.p2.x === draggedPoint.x && corridor.p2.y === draggedPoint.y) {
          targetsToMove.push({ corridorId: corridor.id, anchorKey: 'p2' });
        }
      });

      setInteraction({
        type: 'move-corridor-anchor',
        targets: targetsToMove,
        startPoint: getSVGPoint(e.nativeEvent),
        draggedPoint: draggedPoint,
      });
      return;
    }

    const isPanTrigger = type === 'pan' || e.shiftKey;
    if (isPanTrigger) {
      e.stopPropagation();
      setInteraction({ type: 'pan', startPoint: { x: e.clientX, y: e.clientY }, startViewBox: viewBox });
      return;
    }
    
    const item = target as Room | VerticalConnector | null;
    if (!item || !isEditMode || e.ctrlKey || e.metaKey) return;
    if (type === 'move' && 'sector' in item && selectedRoomIds.length > 1 && !selectedRoomIds.includes(item.id)) return;

    e.stopPropagation();
    document.body.style.userSelect = 'none';
    if (type === 'move' || type === 'resize' || type === 'rotate') {
      onInteractionStart();
      setInteraction({ type, handle, startItem: item, startPoint: getSVGPoint(e.nativeEvent) });
    }
  };
  
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      e.preventDefault();
      
      if (drawingCorridor) {
        const currentPoint = getSVGPoint(e);
        const snap = findSnapPoint(currentPoint, drawingCorridor.p1);
        setSnapResult(snap);
        setDrawPreview({ p1: drawingCorridor.p1, p2: snap?.point || currentPoint });
        return;
      }

      if (!interaction) return;

      const currentPoint = getSVGPoint(e);

      if (interaction.type === 'move-start-point') {
        const dx = currentPoint.x - interaction.startPoint.x;
        const dy = currentPoint.y - interaction.startPoint.y;
        onStartPointUpdate({
            x: interaction.initialMarkerPosition.x + dx,
            y: interaction.initialMarkerPosition.y + dy,
        });
        return;
      }
      
      if (interaction.type === 'move-exterior-door') {
        const { startDoor, startPoint: dragStartPoint } = interaction;
        const newPosition = {
            x: startDoor.position.x + (currentPoint.x - dragStartPoint.x),
            y: startDoor.position.y + (currentPoint.y - dragStartPoint.y)
        };
        
        onExteriorDoorMove(startDoor, newPosition);
        return;
      }

      if (interaction.type === 'move-corridor-anchor') {
        const snap = findSnapPoint(currentPoint, interaction.draggedPoint);
        setSnapResult(snap);
        const finalPoint = snap?.point || currentPoint;
        
        const corridorsMap = new Map(corridors.map(c => [c.id, {...c}]));

        interaction.targets.forEach(target => {
            const corridor = corridorsMap.get(target.corridorId);
            if (corridor) {
                corridor[target.anchorKey] = finalPoint;
            }
        });

        onCorridorsUpdate(Array.from(corridorsMap.values()));
        return;
      }
      
      if (interaction.type === 'pan') {
          const { startPoint, startViewBox } = interaction;
          if (!svgRef.current || !startViewBox) return;

          const scale = startViewBox.width / svgRef.current.clientWidth;
          const dx = (e.clientX - startPoint.x) * scale;
          const dy = (e.clientY - startPoint.y) * scale;
          
          setViewBox({ ...startViewBox, x: startViewBox.x - dx, y: startViewBox.y - dy });
          return;
      }

      const dx = currentPoint.x - interaction.startPoint.x;
      const dy = currentPoint.y - interaction.startPoint.y;
      const { startItem } = interaction;

      if (interaction.type === 'move' && startItem) {
        if ('sector' in startItem) {
            const updatedItem = { ...startItem, parts: startItem.parts.map(part => ({ ...part, x: part.x + dx, y: part.y + dy })) };
            onRoomUpdate(updatedItem as Room);
        } else {
            onVerticalConnectorMove(startItem as VerticalConnector, dx, dy);
        }
      } else if (interaction.type === 'resize' && startItem?.parts.length === 1) {
          const { handle } = interaction;
          const startPart = startItem.parts[0];
          let updatedPart = { ...startPart };

          if (handle.includes('n')) { updatedPart.y = startPart.y + dy; updatedPart.height = startPart.height - dy; }
          if (handle.includes('s')) { updatedPart.height = startPart.height + dy; }
          if (handle.includes('w')) { updatedPart.x = startPart.x + dx; updatedPart.width = startPart.width - dx; }
          if (handle.includes('e')) { updatedPart.width = startPart.width + dx; }
          if (updatedPart.width < 10) updatedPart.width = 10;
          if (updatedPart.height < 10) updatedPart.height = 10;
          
          const updatedItem = { ...startItem, parts: [updatedPart] };
           if ('sector' in updatedItem) {
                onRoomUpdate(updatedItem as Room);
            } else {
                onVerticalConnectorUpdate(updatedItem as VerticalConnector);
            }
      } else if (interaction.type === 'rotate' && startItem?.parts.length === 1) {
        const part = startItem.parts[0];
        const startRotation = part.rotation || 0;
        const centerX = part.x + part.width / 2;
        const centerY = part.y + part.height / 2;

        const startDragAngle = Math.atan2(interaction.startPoint.y - centerY, interaction.startPoint.x - centerX);
        const currentDragAngle = Math.atan2(currentPoint.y - centerY, currentPoint.x - centerX);
        const angleDiff = (currentDragAngle - startDragAngle) * (180 / Math.PI);

        let newRotation = startRotation + angleDiff;
        newRotation = (newRotation % 360 + 360) % 360; // Normalize to 0-360

        const updatedPart = { ...part, rotation: newRotation };
        const updatedItem = { ...startItem, parts: [updatedPart] };
        if ('sector' in updatedItem) {
            onRoomUpdate(updatedItem as Room);
        } else {
            onVerticalConnectorUpdate(updatedItem as VerticalConnector);
        }
      }
    };

    const handleMouseUp = () => {
      // If a corridor anchor was being moved and it was snapped to a segment
      if (interaction?.type === 'move-corridor-anchor' && snapResult?.type === 'segment') {
        const { corridorId: corridorToSplitId, point: splitPoint } = snapResult;
        const corridorToSplit = corridors.find(c => c.id === corridorToSplitId);

        if (corridorToSplit) {
          // The corridors array from props already reflects the dragged anchor's new position.
          // We just need to perform the split operation on the target corridor.
          const remainingCorridors = corridors.filter(c => c.id !== corridorToSplitId);
          
          const newSegment1: Corridor = {
            id: `corridor-${Date.now()}-a`,
            p1: corridorToSplit.p1,
            p2: splitPoint,
          };
          const newSegment2: Corridor = {
            id: `corridor-${Date.now()}-b`,
            p1: splitPoint,
            p2: corridorToSplit.p2,
          };

          const finalCorridors = [...remainingCorridors];
          // Add new segments only if they have a meaningful length to avoid issues.
          if (distance(newSegment1.p1, newSegment1.p2) > 1) {
              finalCorridors.push(newSegment1);
          }
          if (distance(newSegment2.p1, newSegment2.p2) > 1) {
              finalCorridors.push(newSegment2);
          }

          onCorridorsUpdate(finalCorridors);
        }
      }

      // Always reset interaction state on mouse up
      document.body.style.userSelect = '';
      setInteraction(null);
      setSnapResult(null);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [interaction, snapResult, drawingCorridor, onRoomUpdate, onVerticalConnectorUpdate, onVerticalConnectorMove, onCorridorsUpdate, onExteriorDoorMove, corridors, exteriorDoors, verticalConnectors, svgRef, onStartPointUpdate]);
  
  useEffect(() => {
      const handleKeyDown = (e: KeyboardEvent) => {
          if (e.key === 'Escape') {
              if (drawingCorridor) {
                  setDrawingCorridor(null);
                  setDrawPreview(null);
                  setSnapResult(null);
              }
          }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
  }, [drawingCorridor]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    const handleWheel = (e: WheelEvent) => {
        e.preventDefault();
        const svgPoint = getSVGPoint(e);
        const scaleFactor = 1.1;
        const { width, height, x, y } = viewBox;

        let newWidth, newHeight;
        if (e.deltaY < 0) { // Zoom in
            newWidth = width / scaleFactor;
            newHeight = height / scaleFactor;
        } else { // Zoom out
            newWidth = width * scaleFactor;
            newHeight = height * scaleFactor;
        }
        
        const newX = svgPoint.x - (svgPoint.x - x) * (newWidth / width);
        const newY = svgPoint.y - (svgPoint.y - y) * (newHeight / height);

        setViewBox({ x: newX, y: newY, width: newWidth, height: newHeight });
    };

    svg.addEventListener('wheel', handleWheel, { passive: false });
    return () => svg.removeEventListener('wheel', handleWheel);
  }, [viewBox, svgRef]);

  const zoom = (factor: number) => {
    const { width, height, x, y } = viewBox;
    const newWidth = width * factor;
    const newHeight = height * factor;
    const newX = x + (width - newWidth) / 2;
    const newY = y + (height - newHeight) / 2;
    setViewBox({ x: newX, y: newY, width: newWidth, height: newHeight });
  };

  const startDrawingFromPoint = (point: Point) => {
    if (isEditMode && activeTool === 'draw-corridor') {
      if (drawingCorridor) {
        // Finish the corridor
        onInteractionStart(); // Save state before adding the new corridor
        const snap = findSnapPoint(point, drawingCorridor.p1);
        const finalPoint = snap?.point || point;

        if (snap && snap.type === 'segment') {
          // Split existing corridor and add the new one.
          const corridorToSplit = corridors.find(c => c.id === snap.corridorId);
          if (corridorToSplit) {
            const remainingCorridors = corridors.filter(c => c.id !== snap.corridorId);
            const newSegment1: Corridor = {
              id: `corridor-${Date.now()}-a`,
              p1: corridorToSplit.p1,
              p2: snap.point,
            };
            const newSegment2: Corridor = {
              id: `corridor-${Date.now()}-b`,
              p1: snap.point,
              p2: corridorToSplit.p2,
            };
            const userCorridor: Corridor = {
              id: `corridor-${Date.now()}`,
              p1: drawingCorridor.p1,
              p2: snap.point,
            };
            onCorridorsUpdate([...remainingCorridors, newSegment1, newSegment2, userCorridor]);
          }
        } else {
          // Normal corridor creation (or snap to anchor).
          const newCorridor: Corridor = {
            id: `corridor-${Date.now()}`,
            p1: drawingCorridor.p1,
            p2: finalPoint,
          };
          onCorridorsUpdate([...corridors, newCorridor]);
        }

        setDrawingCorridor(null);
        setDrawPreview(null);
        setSnapResult(null);
        justFinishedRef.current = true;
        // Reset the flag after a short delay
        setTimeout(() => { justFinishedRef.current = false; }, 0);
      } else {
        // Start drawing only if we didn't just finish
        if (!justFinishedRef.current) {
          const snap = findSnapPoint(point);
          const finalPoint = snap?.point || point;
          setDrawingCorridor({ p1: finalPoint });
        }
      }
    }
  };

  return { viewBox, interaction, handleMouseDown, zoom, resetView, getSVGPoint, drawPreview, snapResult, startDrawingFromPoint };
};
