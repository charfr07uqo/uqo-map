/**
 * Composant Map - Affichage et interaction avec le plan du bâtiment
 *
 * Fonctionnalités métier :
 * - Affichage du plan avec salles, couloirs et portes extérieures
 * - Gestion des interactions utilisateur (zoom, panoramique, sélection)
 * - Support du mode édition pour modification des éléments du plan
 * - Affichage des chemins de navigation et points de départ
 * - Contrôles d'opacité pour le plan de fond et les locaux
 *
 * Objectif : Fournir une interface interactive complète pour visualiser
 * et éditer le plan du bâtiment de manière intuitive et performante.
 *
 * @created 2025-10-09
 * @author Équipe Développement
 */

import React, { useRef, useState, useEffect, useCallback } from 'react';
import { Slider } from "../ui/slider";
import { Label } from "../ui/label";
import type { Room, RoomPart, SpecialTypeInfo, Door, Corridor, Point, ActiveTool, ExteriorDoor, LayoutConfig, VerticalConnector, VerticalConnectorType, FloorId } from '../../types/index.ts';
import { useMapInteraction } from './useMapInteraction.ts';
import AnimatedPathFollower from '../AnimatedPathFollower/index.tsx';
import { useBlobImageLoader } from '../../hooks/useBlobImageLoader.ts';
import { getVerticalConnectorCenter } from '../../utils/geometry.ts';
import './Map.css';

interface MapProps {
  rooms: Room[];
  corridors: Corridor[];
  exteriorDoors: ExteriorDoor[];
  verticalConnectors: VerticalConnector[];
  highlightedRoomIds: string[];
  highlightedDoorIds: string[];
  highlightedCorridorIds: string[];
  selectedRoomIds: string[];
  selectedCorridorId: string | null;
  selectedAnchorPoint: Point | null;
  selectedExteriorDoorId: string | null;
  selectedVerticalConnectorId: string | null;
  onRoomClick: (e: React.MouseEvent, roomId: string) => void;
  onCorridorClick: (corridorId: string) => void;
  onAnchorClick: (point: Point) => void;
  onExteriorDoorClick: (doorId: string) => void;
  onVerticalConnectorClick: (e: React.MouseEvent, id: string) => void;
  onRoomUpdate: (updatedRoom: Room) => void;
  onVerticalConnectorUpdate: (updatedConnector: VerticalConnector) => void;
  onCorridorsUpdate: (updatedCorridors: Corridor[]) => void;
  onExteriorDoorMove: (door: ExteriorDoor, newPosition: Point) => void;
  onVerticalConnectorMove: (connector: VerticalConnector, dx: number, dy: number) => void;
  isEditMode: boolean;
  activeTool: ActiveTool;
  displayInfo: SpecialTypeInfo;
  roomOpacity: number;
  onRoomOpacityChange: (opacity: number) => void;
  onAddRoomFromDrop: (shape: RoomPart['shape'], pos: { x: number, y: number }) => void;
  onAddStairOrElevator: (type: VerticalConnectorType, pos: { x: number, y: number }) => void;
  onAddExteriorDoor: (position: Point) => void;
  onClearSelection: () => void;
  startPoint: Point | null;
  onStartPointUpdate: (point: Point | null) => void;
  path: Point[] | null;
  onInteractionStart: () => void;
  initialViewBox: { x: number, y: number, width: number, height: number } | null;
  backgroundImageUrl: string;
  layout: LayoutConfig | undefined;
  currentFloorId: FloorId;
}

// Draws a triangle pointing up by default
const getTrianglePoints = (part: RoomPart): string => {
  const { x, y, width, height } = part;
  return `${x},${y + height} ${x + width},${y + height} ${x + width / 2},${y}`;
};

// Draws a semicircle opening up by default
const getSemicirclePath = (part: RoomPart): string => {
  const { x, y, width, height } = part;
  const rx = width / 2;
  const ry = height;
  return `M ${x},${y + height} A ${rx},${ry} 0 0 1 ${x + width},${y + height} Z`;
};

const getPartSides = (part: RoomPart) => {
    const { shape, x, y, width, height } = part;
    if (shape === 'rectangle') {
        const p1 = { x, y };
        const p2 = { x: x + width, y };
        const p3 = { x: x + width, y: y + height };
        const p4 = { x, y: y + height };
        return {
            sides: [
                { p1: p1, p2: p2, length: width },   // North
                { p1: p2, p2: p3, length: height },  // East
                { p1: p3, p2: p4, length: width },   // South
                { p1: p4, p2: p1, length: height },  // West
            ],
            perimeter: 2 * (width + height),
        };
    }
    if (shape === 'triangle') {
        const p1 = { x, y: y + height };
        const p2 = { x: x + width, y: y + height };
        const p3 = { x: x + width / 2, y };
        const dist = (a: {x:number, y:number}, b: {x:number, y:number}) => Math.sqrt(Math.pow(b.x - a.x, 2) + Math.pow(b.y - a.y, 2));
        const l1 = dist(p1, p2);
        const l2 = dist(p2, p3);
        const l3 = dist(p3, p1);
        return {
            sides: [
                { p1: p1, p2: p2, length: l1 },
                { p1: p2, p2: p3, length: l2 },
                { p1: p3, p2: p1, length: l3 },
            ],
            perimeter: l1 + l2 + l3,
        };
    }
    // Semicircle perimeter calculation is complex, return simple for now
    return { sides: [], perimeter: 0 };
};

const RenderRoomPart = ({ part, commonProps, ...props }: { part: RoomPart, commonProps: any, [key: string]: any }) => {
    switch (part.shape) {
        case 'triangle':
            return <polygon points={getTrianglePoints(part)} {...commonProps} />;
        case 'semicircle':
            return <path d={getSemicirclePath(part)} {...commonProps} />;
        case 'rectangle':
        default:
            return <rect x={part.x} y={part.y} width={part.width} height={part.height} {...commonProps} />;
    }
}

const ResizeHandles = ({ part, onMouseDown }: { part: RoomPart, onMouseDown: (e: React.MouseEvent, handle: string) => void }) => {
  const { x, y, width, height } = part;
  const handleSize = 8;
  const halfHandle = handleSize / 2;

  const handles = [
    { id: 'nw', x: x - halfHandle, y: y - halfHandle, cursor: 'nwse-resize' },
    { id: 'n', x: x + width / 2 - halfHandle, y: y - halfHandle, cursor: 'ns-resize' },
    { id: 'ne', x: x + width - halfHandle, y: y - halfHandle, cursor: 'nesw-resize' },
    { id: 'w', x: x - halfHandle, y: y + height / 2 - halfHandle, cursor: 'ew-resize' },
    { id: 'e', x: x + width - halfHandle, y: y + height / 2 - halfHandle, cursor: 'ew-resize' },
    { id: 'sw', x: x - halfHandle, y: y + height - halfHandle, cursor: 'nesw-resize' },
    { id: 's', x: x + width / 2 - halfHandle, y: y + height - halfHandle, cursor: 'ns-resize' },
    { id: 'se', x: x + width - halfHandle, y: y + height - halfHandle, cursor: 'nwse-resize' },
  ];

  return (
    <g>
      {handles.map(handle => (
        <rect
          key={handle.id}
          x={handle.x}
          y={handle.y}
          width={handleSize}
          height={handleSize}
          className="resize-handle"
          style={{ cursor: handle.cursor }}
          onMouseDown={(e) => onMouseDown(e, handle.id)}
        />
      ))}
    </g>
  );
};

const RotationHandle = ({ part, onMouseDown }: { part: RoomPart, onMouseDown: (e: React.MouseEvent) => void }) => {
  const { x, y, width } = part;
  const handleRadius = 8;
  const handleYOffset = 30;
  
  const centerX = x + width / 2;
  const handleY = y - handleYOffset;

  return (
    <g className="rotation-handle-group" onMouseDown={onMouseDown}>
      <line x1={centerX} y1={y} x2={centerX} y2={handleY + handleRadius} className="rotation-handle-line" />
      <circle cx={centerX} cy={handleY} r={handleRadius} className="rotation-handle" />
      <text x={centerX} y={handleY} className="rotation-handle-icon" dominantBaseline="middle" textAnchor="middle">
        &#x21bb;
      </text>
    </g>
  );
};

const getTextPosition = (item: Room | VerticalConnector) => {
    if (!item.parts.length) return { x:0, y:0 };
    const firstPart = item.parts[0];
    return { x: firstPart.x + firstPart.width / 2, y: firstPart.y + firstPart.height / 2};
}


const Map: React.FC<MapProps> = (props) => {
  const { rooms, corridors, exteriorDoors, verticalConnectors, highlightedRoomIds, highlightedDoorIds, highlightedCorridorIds, selectedRoomIds, selectedCorridorId, selectedAnchorPoint, selectedExteriorDoorId, selectedVerticalConnectorId, onRoomClick, onCorridorClick, onAnchorClick, onExteriorDoorClick, onVerticalConnectorClick, onRoomUpdate, onCorridorsUpdate, onExteriorDoorMove, isEditMode, activeTool, displayInfo, roomOpacity, onRoomOpacityChange, onAddRoomFromDrop, onAddStairOrElevator, onAddExteriorDoor, onClearSelection, startPoint, onStartPointUpdate, path, onInteractionStart, initialViewBox, backgroundImageUrl, layout } = props;
  const svgRef = useRef<SVGSVGElement>(null);
  const [backgroundOpacity, setBackgroundOpacity] = useState(0.5);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const { blobUrl: loadedBackgroundImageUrl, error: imageError } = useBlobImageLoader(backgroundImageUrl);

  const { viewBox, interaction, handleMouseDown, zoom, resetView, getSVGPoint, drawPreview, snapResult, startDrawingFromPoint } = useMapInteraction({
    ...props,
    initialViewBox,
    onInteractionStart,
    svgRef,
  });


  // Debounced function to recenter the map on window resize
  const debounceTimeoutRef = useRef<NodeJS.Timeout>();
  const debouncedResetView = useCallback(() => {
    if (debounceTimeoutRef.current) {
      clearTimeout(debounceTimeoutRef.current);
    }
    debounceTimeoutRef.current = setTimeout(() => {
      resetView();
    }, 250); // 250ms debounce
  }, [resetView]);

  // Add window resize listener to recenter the map
  useEffect(() => {
    window.addEventListener('resize', debouncedResetView);
    return () => {
      window.removeEventListener('resize', debouncedResetView);
      if (debounceTimeoutRef.current) {
        clearTimeout(debounceTimeoutRef.current);
      }
    };
  }, [debouncedResetView]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);
  
  const handleDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOver(true);
  }, []);
  
  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    // Only set to false if we're leaving the SVG element itself
    if (e.currentTarget === e.target) {
      setIsDraggingOver(false);
    }
  }, []);
  
  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
    const shapeType = e.dataTransfer.getData('shapeType');
    if (getSVGPoint) {
      const point = getSVGPoint(e);
      if (shapeType === 'rectangle' || shapeType === 'triangle' || shapeType === 'semicircle') {
          onAddRoomFromDrop(shapeType, point);
      } else if (shapeType === 'stair' || shapeType === 'elevator') {
          onAddStairOrElevator(shapeType as VerticalConnectorType, point);
      }
    }
  }, [getSVGPoint, onAddRoomFromDrop, onAddStairOrElevator]);
  
  const handleMapClick = (e: React.MouseEvent) => {
    if (e.target !== e.currentTarget) return;

    if (activeTool === 'set-start-point' && getSVGPoint) {
      onStartPointUpdate(getSVGPoint(e));
      return;
    }

    if (isEditMode && activeTool === 'add-exterior-door' && getSVGPoint) {
        onAddExteriorDoor(getSVGPoint(e));
        return;
    }
    
    if (isEditMode && activeTool === 'select') {
      onClearSelection();
    }
  }

  const singleSelectedRoom = selectedRoomIds.length === 1 ? rooms.find(r => r.id === selectedRoomIds[0]) : null;

  const getInteractionClass = () => {
    if (!interaction) return 'pannable';
    switch (interaction.type) {
      case 'pan':
      case 'move-corridor-anchor':
      case 'move-start-point':
      case 'move-exterior-door':
        return 'panning';
      case 'rotate':
        return 'rotating';
      default:
        return '';
    }
  };

  const svgClasses = [
    'map-svg',
    getInteractionClass(),
    isDraggingOver ? 'drop-target' : '',
    activeTool === 'draw-corridor' || activeTool === 'add-exterior-door' ? 'draw-mode' : '',
    activeTool === 'set-start-point' ? 'set-start-point-mode' : '',
  ].filter(Boolean).join(' ');

  return (
    <div className="w-full relative flex-grow flex flex-col max-h-screen overflow-hidden">
      <svg
        ref={svgRef}
        viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}
        className={svgClasses}
        aria-labelledby="map-title"
        role="img"
        onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
                handleMouseDown(e, null, 'pan');
            }
        }}
        onClick={handleMapClick}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <title id="map-title">Plan du premier étage</title>
        <defs>
            <pattern id="smallGrid" width="10" height="10" patternUnits="userSpaceOnUse">
                <path d="M 10 0 L 0 0 0 10" fill="none" stroke="rgba(200, 200, 200, 0.5)" strokeWidth="0.5"/>
            </pattern>
            <pattern id="grid" width="100" height="100" patternUnits="userSpaceOnUse">
                <rect width="100" height="100" fill="url(#smallGrid)"/>
                <path d="M 100 0 L 0 0 0 100" fill="none" stroke="rgba(200, 200, 200, 0.8)" strokeWidth="1"/>
            </pattern>
        </defs>

        {loadedBackgroundImageUrl && layout && (
          <image
            href={loadedBackgroundImageUrl}
            x={layout.image.x}
            y={layout.image.y}
            width={layout.image.width}
            height={layout.image.height}
            opacity={backgroundOpacity}
            preserveAspectRatio="xMidYMid meet"
            pointerEvents="none"
          />
        )}

        <rect x={viewBox.x} y={viewBox.y} width={viewBox.width} height={viewBox.height} fill="url(#grid)" pointerEvents="none" />
        
        <g transform={`scale(${layout?.dataScale || 1})`}>
            {corridors.map(corridor => {
                const isSelected = corridor.id === selectedCorridorId;
                const isHighlighted = highlightedCorridorIds.includes(corridor.id);
                const isP1Selected = selectedAnchorPoint && corridor.p1.x === selectedAnchorPoint.x && corridor.p1.y === selectedAnchorPoint.y;
                const isP2Selected = selectedAnchorPoint && corridor.p2.x === selectedAnchorPoint.x && corridor.p2.y === selectedAnchorPoint.y;
                const isP1Snapped = snapResult?.type === 'anchor' && corridor.p1.x === snapResult.point.x && corridor.p1.y === snapResult.point.y;
                const isP2Snapped = snapResult?.type === 'anchor' && corridor.p2.x === snapResult.point.x && corridor.p2.y === snapResult.point.y;
                
                const groupClasses = [
                    'corridor-group',
                    isEditMode && activeTool === 'select' ? 'editable' : '',
                    isSelected ? 'selected' : '',
                    isHighlighted ? 'highlighted' : '',
                ].filter(Boolean).join(' ');

                return (
                    <g
                        key={corridor.id}
                        className={groupClasses}
                        onClick={() => isEditMode && activeTool === 'select' && onCorridorClick(corridor.id)}
                    >
                        <line
                            x1={corridor.p1.x} y1={corridor.p1.y}
                            x2={corridor.p2.x} y2={corridor.p2.y}
                            className="corridor-line"
                        />
                        <line
                            x1={corridor.p1.x} y1={corridor.p1.y}
                            x2={corridor.p2.x} y2={corridor.p2.y}
                            className="corridor-hitbox"
                        />
                        <circle
                            cx={corridor.p1.x} cy={corridor.p1.y} r="4"
                            className={`corridor-anchor ${isP1Selected ? 'selected' : ''} ${isP1Snapped ? 'snapped' : ''}`}
                            onMouseDown={(e) => isEditMode && activeTool === 'select' && handleMouseDown(e, { corridorId: corridor.id, anchor: 'p1' }, 'move-corridor-anchor')}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isEditMode && activeTool === 'select') {
                                onAnchorClick(corridor.p1);
                              } else if (isEditMode && activeTool === 'draw-corridor') {
                                startDrawingFromPoint(corridor.p1);
                              }
                            }}
                        />
                        <circle
                            cx={corridor.p2.x} cy={corridor.p2.y} r="4"
                            className={`corridor-anchor ${isP2Selected ? 'selected' : ''} ${isP2Snapped ? 'snapped' : ''}`}
                            onMouseDown={(e) => isEditMode && activeTool === 'select' && handleMouseDown(e, { corridorId: corridor.id, anchor: 'p2' }, 'move-corridor-anchor')}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isEditMode && activeTool === 'select') {
                                onAnchorClick(corridor.p2);
                              } else if (isEditMode && activeTool === 'draw-corridor') {
                                startDrawingFromPoint(corridor.p2);
                              }
                            }}
                        />
                    </g>
                );
            })}
            
            {exteriorDoors.map(door => {
                const isSelected = door.id === selectedExteriorDoorId;
                const isHighlighted = highlightedDoorIds.includes(door.id);
                const isSnapped = snapResult?.type === 'anchor' && door.position.x === snapResult.point.x && door.position.y === snapResult.point.y;

                const groupClasses = [
                    'exterior-door-group',
                    isEditMode ? 'editable' : '',
                    isSelected ? 'selected' : '',
                    isSnapped ? 'snapped' : '',
                    isHighlighted ? 'highlighted' : '',
                ].filter(Boolean).join(' ');

                const transform = `translate(${door.position.x}, ${door.position.y})${isSelected ? ' scale(1.1)' : ''}`;

                return (
                    <g 
                        key={door.id}
                        className={groupClasses}
                        transform={transform}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isEditMode && activeTool === 'select') {
                            onExteriorDoorClick(door.id);
                          } else if (isEditMode && activeTool === 'draw-corridor') {
                            startDrawingFromPoint(door.position);
                          }
                        }}
                        onMouseDown={(e) => isEditMode && activeTool === 'select' && handleMouseDown(e, door, 'move-exterior-door')}
                    >
                        <circle cx="0" cy="0" r="12" className="exterior-door-circle" />
                        <text x="0" y="0" className="exterior-door-label" dominantBaseline="middle" textAnchor="middle">
                            {door.name}
                        </text>
                    </g>
                );
            })}

            {verticalConnectors.map(vc => {
              const isSelected = vc.id === selectedVerticalConnectorId;
              const {x: textX, y: textY} = getTextPosition(vc);
              const { unicode } = displayInfo[vc.type];
              
              const groupClasses = [
                'room-group',
                'vertical-connector',
                isEditMode ? 'editable' : ''
              ].filter(Boolean).join(' ');
              
              const singlePart = vc.parts.length === 1 ? vc.parts[0] : null;
              const rotation = singlePart?.rotation || 0;
              const centerX = singlePart ? singlePart.x + singlePart.width / 2 : 0;
              const centerY = singlePart ? singlePart.y + singlePart.height / 2 : 0;

              return (
                <g 
                  key={vc.id} 
                  id={vc.id} 
                  className={groupClasses}
                  aria-label={`${vc.code}`}
                  transform={rotation && singlePart ? `rotate(${rotation} ${centerX} ${centerY})` : undefined}
                >
                  {vc.parts.map(part => {
                      const vcClasses = [
                        'room-shape',
                        `vc-type-${vc.type}`,
                        isSelected ? 'selected' : '',
                      ].join(' ');
                      
                      const commonProps = {
                        className: vcClasses,
                        onClick: (e: React.MouseEvent) => {
                          if (isEditMode && activeTool === 'select') {
                            onVerticalConnectorClick(e, vc.id);
                          } else if (isEditMode && activeTool === 'draw-corridor') {
                            const center = getVerticalConnectorCenter(vc);
                            if (center) {
                              startDrawingFromPoint(center);
                            }
                          }
                        },
                        // FIX: Pass the vertical connector `vc` to handleMouseDown for move operations.
                        onMouseDown: (e: React.MouseEvent) => handleMouseDown(e, vc, 'move'),
                        style: { opacity: roomOpacity },
                      };

                      return <RenderRoomPart key={part.id} part={part} commonProps={commonProps} />;
                  })}
                  
                  <text x={textX} y={textY} className="room-label-group" textAnchor="middle">
                    <tspan x={textX} dy="-0.6em" className="room-label-code">{vc.code}</tspan>
                    <tspan x={textX} dy="1.4em" className="room-icon" aria-hidden="true">{unicode}</tspan>
                  </text>
                </g>
              );
            })}
            
            {rooms.map(room => {
              const isHighlighted = highlightedRoomIds.includes(room.id);
              const isSelected = selectedRoomIds.includes(room.id);
              const isDimmed = highlightedRoomIds.length > 0 && !isHighlighted;
              const {x: textX, y: textY} = getTextPosition(room);
              
              const groupClasses = [
                'room-group',
                isEditMode ? 'editable' : '',
                isDimmed ? 'dimmed' : ''
              ].filter(Boolean).join(' ');

              const hasLabel = room.label && room.label.trim() !== '';
              const hasIcon = room.specialType && displayInfo[room.specialType];
              
              const singlePart = room.parts.length === 1 ? room.parts[0] : null;
              const rotation = singlePart?.rotation || 0;
              const centerX = singlePart ? singlePart.x + singlePart.width / 2 : 0;
              const centerY = singlePart ? singlePart.y + singlePart.height / 2 : 0;
              
              // Adjust text position based on content
              let yOffset = 0;
              if (hasLabel && hasIcon) yOffset = -10;
              else if (hasLabel || hasIcon) yOffset = -6;

              return (
                <g 
                  key={room.id} 
                  id={room.id} 
                  className={groupClasses}
                  aria-label={`${room.code}${room.label ? ` - ${room.label}` : ''}`}
                  transform={rotation && singlePart ? `rotate(${rotation} ${centerX} ${centerY})` : undefined}
                >
                  {room.parts.map(part => {
                      const roomClasses = [
                        'room-shape',
                        `secteur-${room.sector}`,
                        isHighlighted ? 'highlighted' : '',
                        isSelected ? 'selected' : '',
                      ].join(' ');
                      
                      const commonProps = {
                        className: roomClasses,
                        onClick: (e: React.MouseEvent) => onRoomClick(e, room.id),
                        onMouseDown: (e: React.MouseEvent) => handleMouseDown(e, room, 'move'),
                        style: { opacity: roomOpacity },
                      };

                      return <RenderRoomPart key={part.id} part={part} commonProps={commonProps} />;
                  })}
                  
                  {room.doors?.map(door => {
                    const part = room.parts.find(p => p.id === door.partId);
                    if (!part) return null;

                    const { perimeterOffset, width, swingDirection } = door;
                    const { sides, perimeter } = getPartSides(part);
                    if (perimeter === 0) return null;

                    let distanceOnPerimeter = perimeterOffset * perimeter;
                    let currentSide = null;

                    for (const side of sides) {
                        if (distanceOnPerimeter <= side.length) {
                            currentSide = side;
                            break;
                        }
                        distanceOnPerimeter -= side.length;
                    }
                    
                    if (!currentSide) {
                        currentSide = sides[sides.length - 1];
                        distanceOnPerimeter = currentSide.length;
                    }

                    const { p1: sideP1, p2: sideP2, length: sideLength } = currentSide;
                    const ratio = sideLength > 0 ? distanceOnPerimeter / sideLength : 0;
                    
                    const center = {
                        x: sideP1.x + (sideP2.x - sideP1.x) * ratio,
                        y: sideP1.y + (sideP2.y - sideP1.y) * ratio,
                    };

                    const sideVector = { x: sideP2.x - sideP1.x, y: sideP2.y - sideP1.y };
                    const sideUnitVector = sideLength > 0 ? { x: sideVector.x / sideLength, y: sideVector.y / sideLength } : {x: 1, y: 0};

                    const openingP1 = {
                        x: center.x - sideUnitVector.x * (width / 2),
                        y: center.y - sideUnitVector.y * (width / 2)
                    };
                    const openingP2 = {
                        x: center.x + sideUnitVector.x * (width / 2),
                        y: center.y + sideUnitVector.y * (width / 2)
                    };

                    const hinge = swingDirection === 'right' ? openingP1 : openingP2;
                    const doorTipClosed = swingDirection === 'right' ? openingP2 : openingP1;
                    
                    const partCenter = { x: part.x + part.width / 2, y: part.y + part.height / 2 };
                    const inwardVector = { x: partCenter.x - hinge.x, y: partCenter.y - hinge.y };
                    const inwardLength = Math.sqrt(inwardVector.x**2 + inwardVector.y**2);
                    const inwardUnitVector = inwardLength > 0 ? { x: inwardVector.x / inwardLength, y: inwardVector.y / inwardLength } : { x: 0, y: -1};

                    const doorTipOpen = {
                        x: hinge.x + inwardUnitVector.x * width,
                        y: hinge.y + inwardUnitVector.y * width,
                    };
                    
                    const vOpen = { x: doorTipOpen.x - hinge.x, y: doorTipOpen.y - hinge.y };
                    const vClosed = { x: doorTipClosed.x - hinge.x, y: doorTipClosed.y - hinge.y };
                    const crossZ = vOpen.x * vClosed.y - vOpen.y * vClosed.x;
                    const sweep = crossZ > 0 ? 1 : 0;

                    const path = `M ${hinge.x} ${hinge.y} L ${doorTipOpen.x} ${doorTipOpen.y} A ${width} ${width} 0 0 ${sweep} ${doorTipClosed.x} ${doorTipClosed.y}`;

                    return (
                        <g key={door.id} style={{ opacity: roomOpacity }}>
                            <line 
                                x1={openingP1.x} y1={openingP1.y} 
                                x2={openingP2.x} y2={openingP2.y} 
                                className="door-opening" 
                            />
                            <path d={path} className="door-swing-arc" />
                        </g>
                    );
                  })}
                  
                  <text x={textX} y={textY + yOffset} className="room-label-group" textAnchor="middle">
                    <tspan x={textX} dy="0" className="room-label-code">{room.code}</tspan>
                    {hasLabel && <tspan x={textX} dy="1.2em" className="room-label-name">{room.label}</tspan>}
                  </text>
                  {hasIcon && (
                    <text 
                      x={textX} 
                      y={textY + yOffset + (hasLabel ? 32 : 18)} 
                      className="room-icon"
                      dominantBaseline="middle"
                      textAnchor="middle"
                      aria-hidden="true"
                    >
                      {displayInfo[room.specialType!].unicode}
                    </text>
                  )}
                </g>
              );
            })}

            {isEditMode && singleSelectedRoom && singleSelectedRoom.parts.length === 1 && (() => {
                const part = singleSelectedRoom.parts[0];
                const rotation = part.rotation || 0;
                const centerX = part.x + part.width / 2;
                const centerY = part.y + part.height / 2;
                return (
                    <g transform={`rotate(${rotation} ${centerX} ${centerY})`}>
                        <ResizeHandles 
                            part={part}
                            onMouseDown={(e, handle) => handleMouseDown(e, singleSelectedRoom, 'resize', handle)}
                        />
                        <RotationHandle
                            part={part}
                            onMouseDown={(e) => handleMouseDown(e, singleSelectedRoom, 'rotate')}
                        />
                    </g>
                );
            })()}

            {path && path.length > 1 && (
              <g>
                <polyline
                    points={path.map(p => `${p.x},${p.y}`).join(' ')}
                    className="path-line"
                />
                <AnimatedPathFollower path={path} />
              </g>
            )}
            
            {startPoint && (
               <g 
                className="start-point-marker"
                transform={`translate(${startPoint.x}, ${startPoint.y})`}
                onMouseDown={(e) => handleMouseDown(e, null, 'move-start-point')}
                >
                    <path 
                        d="M0-20c-8.284 0-15 6.716-15 15 0 8.284 15 35 15 35s15-26.716 15-35c0-8.284-6.716-15-15-15zm0 22.5c-4.142 0-7.5-3.358-7.5-7.5s3.358-7.5 7.5-7.5 7.5 3.358 7.5 7.5-3.358 7.5-7.5 7.5z" 
                        fill="#e74c3c"
                        transform="scale(0.8)"
                    />
                </g>
            )}

            {drawPreview && (
              <line
                x1={drawPreview.p1.x} y1={drawPreview.p1.y}
                x2={drawPreview.p2.x} y2={drawPreview.p2.y}
                className="preview-corridor-line"
              />
            )}
            {snapResult && snapResult.type !== 'anchor' && (
              <circle cx={snapResult.point.x} cy={snapResult.point.y} r="8" className="snap-highlight" />
            )}
        </g>
      </svg>
      <div className="absolute top-4 right-4 flex flex-col gap-2 z-[15]">
        <div className="glass rounded-xl shadow-2xl flex overflow-hidden">
            <button onClick={() => zoom(0.8)} className="h-10 w-10 flex items-center justify-center text-foreground hover:bg-primary/20 hover:text-primary transition-all border-r border-border/30 text-base font-semibold" aria-label="Zoom avant">+</button>
            <button onClick={() => zoom(1.25)} className="h-10 w-10 flex items-center justify-center text-foreground hover:bg-primary/20 hover:text-primary transition-all border-r border-border/30 text-base font-semibold" aria-label="Zoom arrière">−</button>
            <button onClick={resetView} className="h-10 w-10 flex items-center justify-center text-foreground hover:bg-primary/20 hover:text-primary transition-all text-lg" aria-label="Réinitialiser la vue">⌖</button>
        </div>
        <div className="glass rounded-xl shadow-2xl flex flex-col p-3 gap-3">
            <div className="flex items-center gap-2">
                <Label htmlFor="bg-opacity-slider" className="w-11 text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">Plan</Label>
                <Slider
                    id="bg-opacity-slider"
                    className="flex-1 min-w-20"
                    value={[backgroundOpacity]}
                    onValueChange={(vals) => setBackgroundOpacity(vals[0])}
                    min={0}
                    max={1}
                    step={0.05}
                    aria-label="Opacité du plan"
                />
                <span className="text-xs tabular-nums w-9 text-right text-muted-foreground">{Math.round(backgroundOpacity * 100)}%</span>
            </div>
            <div className="flex items-center gap-2">
                <Label htmlFor="room-opacity-slider" className="w-11 text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">Locaux</Label>
                <Slider
                    id="room-opacity-slider"
                    className="flex-1 min-w-20"
                    value={[roomOpacity]}
                    onValueChange={(vals) => onRoomOpacityChange(vals[0])}
                    min={0}
                    max={1}
                    step={0.05}
                    aria-label="Opacité des locaux"
                />
                <span className="text-xs tabular-nums w-9 text-right text-muted-foreground">{Math.round(roomOpacity * 100)}%</span>
            </div>
        </div>
      </div>
    </div>
  );
};

export default Map;
