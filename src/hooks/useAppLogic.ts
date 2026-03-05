import React, { useState, useEffect, useCallback, useMemo } from 'react';
import type { Room, SectorInfo, SpecialTypeInfo, RoomPart, Corridor, Point, ActiveTool, ExteriorDoor, SearchableItem, MapData, LayoutConfig, FloorId, VerticalConnector, VerticalConnectorType } from '../types/index.ts';
import { findShortestPath } from '../utils/pathfinding.ts';
import * as mapService from '../services/mapService.ts';

interface AppLogicProps {
    floorConfig: Record<FloorId, { name: string; imageUrl: string; }>;
    sectorInfo: SectorInfo;
    specialRoomTypesInfo: SpecialTypeInfo;
}

interface HistoryState {
    perFloorData: Record<string, Omit<MapData, 'verticalConnectors'>>;
    globalVerticalConnectors: VerticalConnector[];
}

export const useAppLogic = ({ floorConfig, sectorInfo, specialRoomTypesInfo }: AppLogicProps) => {
  const [perFloorData, setPerFloorData] = useState<Record<string, Omit<MapData, 'verticalConnectors'>> | null>(null);
  const [globalVerticalConnectors, setGlobalVerticalConnectors] = useState<VerticalConnector[]>([]);
  const [mapData, setMapData] = useState<MapData>({ rooms: [], corridors: [], exteriorDoors: [], verticalConnectors: [] });
  const [history, setHistory] = useState<{ past: HistoryState[], future: HistoryState[] }>({ past: [], future: [] });
  const [currentFloorId, setCurrentFloorId] = useState<FloorId>('rdc');
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<SearchableItem[]>([]);
  const [highlightedRoomIds, setHighlightedRoomIds] = useState<string[]>([]);
  const [highlightedDoorIds, setHighlightedDoorIds] = useState<string[]>([]);
  const [highlightedCorridorIds, setHighlightedCorridorIds] = useState<string[]>([]);
  const [errorMessage, setErrorMessage] = useState('');
  const [isEditMode, setIsEditMode] = useState(true);
  const [selectedRoomIds, setSelectedRoomIds] = useState<string[]>([]);
  const [selectedCorridorId, setSelectedCorridorId] = useState<string | null>(null);
  const [selectedAnchorPoint, setSelectedAnchorPoint] = useState<Point | null>(null);
  const [selectedExteriorDoorId, setSelectedExteriorDoorId] = useState<string | null>(null);
  const [selectedVerticalConnectorId, setSelectedVerticalConnectorId] = useState<string | null>(null);
  const [view, _setView] = useState<'map' | 'json'>('map');
  const [actionLog, setActionLog] = useState<string[]>([]);
  const [deleteModalState, setDeleteModalState] = useState({ isOpen: false, itemType: '', itemNames: '' });
  const [roomOpacity, setRoomOpacity] = useState(1);
  const [activeTool, setActiveTool] = useState<ActiveTool>('select');
  const [startPoint, setStartPoint] = useState<Point | null>(null);
  const [path, setPath] = useState<Point[] | null>(null);
  const [activeSidebarTab, setActiveSidebarTab] = useState<'edit' | 'log'>('edit');
  const [isGroupSelectionActive, setIsGroupSelectionActive] = useState(false);
  const [groupTransform, setGroupTransform] = useState({ dx: 0, dy: 0, scale: 1 });

  const { rooms: roomsData, corridors, exteriorDoors } = mapData;

  const contentBBox = useMemo(() => {
    const { rooms, corridors, exteriorDoors, verticalConnectors, layout } = mapData;

    // Check if there is anything to calculate bbox from
    const hasVectorData = rooms.length > 0 || corridors.length > 0 || (exteriorDoors || []).length > 0 || (verticalConnectors || []).length > 0;
    const hasLayoutData = layout && layout.image.width > 0 && layout.image.height > 0;

    if (!hasVectorData && !hasLayoutData) {
      return { x: 0, y: 0, width: 1800, height: 1200 };
    }

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

    // Helper to expand bbox to include a point
    const expandBboxWithPoint = (x: number, y: number) => {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
    };

    // Include background image in bounding box calculation
    if (hasLayoutData) {
      expandBboxWithPoint(layout.image.x, layout.image.y);
      expandBboxWithPoint(layout.image.x + layout.image.width, layout.image.y + layout.image.height);
    }
    
    // Include vector data
    rooms.forEach(room => room.parts.forEach(part => {
      expandBboxWithPoint(part.x, part.y);
      expandBboxWithPoint(part.x + part.width, part.y + part.height);
    }));
    corridors.forEach(corridor => {
      expandBboxWithPoint(corridor.p1.x, corridor.p1.y);
      expandBboxWithPoint(corridor.p2.x, corridor.p2.y);
    });
    (exteriorDoors || []).forEach(door => {
      expandBboxWithPoint(door.position.x, door.position.y);
    });
    (verticalConnectors || []).forEach(vc => vc.parts.forEach(part => {
        expandBboxWithPoint(part.x, part.y);
        expandBboxWithPoint(part.x + part.width, part.y + part.height);
    }));

    if (minX === Infinity) {
        return { x: 0, y: 0, width: 1800, height: 1200 };
    }

    const padding = 50;
    const finalX = minX - padding;
    const finalY = minY - padding;
    const width = (maxX - minX) + (padding * 2);
    const height = (maxY - minY) + (padding * 2);
    
    return { 
        x: finalX, 
        y: finalY, 
        width: width > 0 ? width : 1800, 
        height: height > 0 ? height : 1200 
    };
  }, [mapData]);

  const elementsBBox = useMemo(() => {
    const { rooms, corridors, exteriorDoors, verticalConnectors } = mapData;
    const hasVectorData = rooms.length > 0 || corridors.length > 0 || (exteriorDoors || []).length > 0 || (verticalConnectors || []).length > 0;
    if (!hasVectorData) return null;

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const expandBboxWithPoint = (p: Point) => {
        minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
        maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
    };

    rooms.forEach(room => room.parts.forEach(part => {
        expandBboxWithPoint({x: part.x, y: part.y});
        expandBboxWithPoint({x: part.x + part.width, y: part.y + part.height});
    }));
    corridors.forEach(c => { expandBboxWithPoint(c.p1); expandBboxWithPoint(c.p2); });
    (exteriorDoors || []).forEach(d => expandBboxWithPoint(d.position));
    (verticalConnectors || []).forEach(vc => vc.parts.forEach(part => {
        expandBboxWithPoint({x: part.x, y: part.y});
        expandBboxWithPoint({x: part.x + part.width, y: part.y + part.height});
    }));

    if (minX === Infinity) return null;
    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  }, [mapData]);
  
  const displayedMapData = useMemo(() => {
    if (!isGroupSelectionActive || (groupTransform.dx === 0 && groupTransform.dy === 0 && groupTransform.scale === 1)) {
      return mapData;
    }

    if (!elementsBBox) {
      return mapData;
    }

    const { dx, dy, scale } = groupTransform;
    const centerX = elementsBBox.x + elementsBBox.width / 2;
    const centerY = elementsBBox.y + elementsBBox.height / 2;

    const transformPoint = (p: Point): Point => ({
      x: centerX + (p.x - centerX) * scale + dx,
      y: centerY + (p.y - centerY) * scale + dy,
    });
    
    const transformedData = { ...mapData };

    transformedData.rooms = mapData.rooms.map(room => ({
        ...room,
        parts: room.parts.map(part => {
            const newPos = transformPoint({ x: part.x, y: part.y });
            return { ...part, x: newPos.x, y: newPos.y, width: part.width * scale, height: part.height * scale };
        }),
    }));
    transformedData.corridors = mapData.corridors.map(corridor => ({ ...corridor, p1: transformPoint(corridor.p1), p2: transformPoint(corridor.p2) }));
    transformedData.exteriorDoors = (mapData.exteriorDoors || []).map(door => ({ ...door, position: transformPoint(door.position) }));
    
    transformedData.verticalConnectors = (mapData.verticalConnectors || []).map(vc => ({
      ...vc,
      parts: vc.parts.map(part => {
        const newPos = transformPoint({ x: part.x, y: part.y });
        return { ...part, x: newPos.x, y: newPos.y, width: part.width * scale, height: part.height * scale };
      }),
    }));
    return transformedData;
  }, [mapData, isGroupSelectionActive, groupTransform, elementsBBox]);


  const setView = (newView: 'map' | 'json') => {
    _setView(newView);
  };
  
  const jsonViewData = useMemo(() => {
      if (!perFloorData) return null;
      const { verticalConnectors, ...currentFloorSpecificData } = mapData;
      const updatedFloorsData = { ...perFloorData, [currentFloorId]: currentFloorSpecificData };

      return {
          ...updatedFloorsData,
          verticalConnectors: globalVerticalConnectors,
      };
  }, [perFloorData, currentFloorId, mapData, globalVerticalConnectors]);

  const logAction = useCallback((message: string) => {
    const timestamp = new Date().toLocaleTimeString('fr-FR');
    setActionLog(prevLog => [`[${timestamp}] ${message}`, ...prevLog].slice(0, 50));
  }, []);

  const saveStateToHistory = useCallback(() => {
    if (!perFloorData) return;
    const { verticalConnectors, ...currentFloorSpecificData } = mapData;
    const historyEntry: HistoryState = {
      perFloorData: { ...perFloorData, [currentFloorId]: currentFloorSpecificData },
      globalVerticalConnectors: globalVerticalConnectors,
    };
    setHistory(h => ({
      past: [...h.past, historyEntry],
      future: [],
    }));
  }, [mapData, perFloorData, currentFloorId, globalVerticalConnectors]);

  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;

  const handleUndo = useCallback(() => {
    if (!canUndo) return;
    const { past, future } = history;
    const previousState = past[past.length - 1];
    const newPast = past.slice(0, past.length - 1);
    
    if (!perFloorData) return;

    const { verticalConnectors, ...currentFloorSpecificData } = mapData;
    const currentStateForRedo: HistoryState = {
        perFloorData: { ...perFloorData, [currentFloorId]: currentFloorSpecificData },
        globalVerticalConnectors: globalVerticalConnectors,
    };
    
    setHistory({
      past: newPast,
      future: [currentStateForRedo, ...future],
    });
    
    setPerFloorData(previousState.perFloorData);
    setGlobalVerticalConnectors(previousState.globalVerticalConnectors);

    const floorData = previousState.perFloorData[currentFloorId];
    setMapData({
      ...floorData,
      verticalConnectors: previousState.globalVerticalConnectors.filter(vc => vc.connectedFloors.includes(currentFloorId)),
    });
    
    logAction("Action annulée.");
  }, [canUndo, history, mapData, perFloorData, currentFloorId, globalVerticalConnectors, logAction]);

  const handleRedo = useCallback(() => {
    if (!canRedo) return;
    const { past, future } = history;
    const nextState = future[0];
    const newFuture = future.slice(1);

    if (!perFloorData) return;

    const { verticalConnectors, ...currentFloorSpecificData } = mapData;
    const currentStateForUndo: HistoryState = {
      perFloorData: { ...perFloorData, [currentFloorId]: currentFloorSpecificData },
      globalVerticalConnectors: globalVerticalConnectors,
    };

    setHistory({
      past: [...past, currentStateForUndo],
      future: newFuture,
    });

    setPerFloorData(nextState.perFloorData);
    setGlobalVerticalConnectors(nextState.globalVerticalConnectors);

    const floorData = nextState.perFloorData[currentFloorId];
    setMapData({
      ...floorData,
      verticalConnectors: nextState.globalVerticalConnectors.filter(vc => vc.connectedFloors.includes(currentFloorId)),
    });
    
    logAction("Action rétablie.");
  }, [canRedo, history, mapData, perFloorData, currentFloorId, globalVerticalConnectors, logAction]);

    const calculateAndSetPath = useCallback((start: Point, destination: { roomId?: string, point?: Point, name?: string }) => {
    let destinationPoint: Point | null = null;
    let destinationName = '';

    if (destination.roomId) {
        const destinationRoom = roomsData.find(r => r.id === destination.roomId);
        if (!destinationRoom) {
            logAction("Calcul du chemin annulé: destination introuvable.");
            setPath(null);
            return false;
        }
        destinationName = `${destinationRoom.code}${destinationRoom.label ? ` (${destinationRoom.label})` : ''}`;
        destinationPoint = mapService.getRoomCenter(destinationRoom);
        if (!destinationPoint) {
            logAction("Impossible de trouver le centre de la destination.");
            setPath(null);
            return false;
        }
    } else if (destination.point) {
        destinationPoint = destination.point;
        destinationName = destination.name || `Point (${destination.point.x.toFixed(0)}, ${destination.point.y.toFixed(0)})`;
    }

    if (!destinationPoint) {
        logAction("Destination invalide.");
        setPath(null);
        return false;
    }
    
    logAction(`Calcul du chemin vers "${destinationName}"...`);
    const calculatedPath = findShortestPath(start, destinationPoint, corridors);
    
    if (calculatedPath && calculatedPath.length > 0) {
        setPath(calculatedPath);
        logAction("Chemin trouvé et affiché.");
        return true;
    } else {
        setPath(null);
        logAction("Aucun chemin n'a pu être trouvé vers la destination.");
        return false;
    }
  }, [roomsData, corridors, logAction]);

  useEffect(() => {
    const loadInitialData = async () => {
      try {
        logAction(`Chargement de toutes les données du plan...`);
        
        const response = await fetch('./src/data/map-data.json');
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
        
        const data = await response.json();
        const { verticalConnectors, ...floors } = data;

        setPerFloorData(floors);
        setGlobalVerticalConnectors(verticalConnectors || []);
        
        const initialFloorData = floors[currentFloorId];
        setMapData({
            ...initialFloorData,
            verticalConnectors: (verticalConnectors || []).filter((vc: VerticalConnector) => vc.connectedFloors.includes(currentFloorId))
        });

        // Reset UI state for initial floor
        setSelectedRoomIds([]);
        setSelectedCorridorId(null);
        setSelectedAnchorPoint(null);
        setSelectedExteriorDoorId(null);
        setSelectedVerticalConnectorId(null);
        setPath(null);
        setStartPoint(null);
        setHighlightedRoomIds([]);
        setHighlightedDoorIds([]);
        setSearchResults([]);
        setSearchTerm('');
        setErrorMessage('');
        setHistory({ past: [], future: [] });

        const defaultStartDoor = initialFloorData.exteriorDoors?.find((door: ExteriorDoor) => door.name === '1');
        if (defaultStartDoor) {
          setStartPoint(defaultStartDoor.position);
          logAction("Point de départ initialisé par défaut sur la porte 1.");
        }
        
        logAction("Données chargées avec succès.");
      } catch (e) {
        const errorMsg = "Erreur: Impossible de charger les données.";
        console.error("Failed to load data", e);
        setErrorMessage(errorMsg);
        logAction(errorMsg);
      }
    };
    loadInitialData();
  }, [logAction]); // Only runs once on mount

  useEffect(() => {
    if (isEditMode) return;
    setPath(null);
    const trimmedSearch = searchTerm.trim().toLowerCase();
    
    if (!trimmedSearch) {
      setHighlightedRoomIds([]); setHighlightedDoorIds([]); setErrorMessage(''); setSearchResults([]); return;
    }

    const searchableRooms: SearchableItem[] = roomsData.map(room => ({ id: room.id, type: 'room', name: `${room.code} ${room.label || ''}`, displayName: `Local ${room.code}${room.label ? ` - ${room.label}` : ''}` }));
    const searchableDoors: SearchableItem[] = (exteriorDoors || []).map(door => ({ id: door.id, type: 'door', name: door.name, displayName: `Porte ${door.name}` }));
    const allSearchableItems = [...searchableRooms, ...searchableDoors];
    const foundItems = allSearchableItems.filter(item => item.displayName.toLowerCase().includes(trimmedSearch) || item.name.toLowerCase().includes(trimmedSearch));
    
    setSearchResults(foundItems);

    if (foundItems.length > 0) {
      setHighlightedRoomIds(foundItems.filter(i => i.type === 'room').map(i => i.id));
      setHighlightedDoorIds(foundItems.filter(i => i.type === 'door').map(i => i.id));
      setErrorMessage('');
      logAction(`Recherche : ${foundItems.length} résultat(s) trouvé(s).`);

      if (foundItems.length === 1 && startPoint) {
        const item = foundItems[0];
        if (item.type === 'room') calculateAndSetPath(startPoint, { roomId: item.id });
        else if (item.type === 'door') { const door = exteriorDoors?.find(d => d.id === item.id); if (door) calculateAndSetPath(startPoint, { point: door.position, name: `Porte ${door.name}` }); }
      }
    } else {
      setHighlightedRoomIds([]); setHighlightedDoorIds([]); setSearchResults([]); setErrorMessage('Aucun local ou porte trouvé.');
    }
  }, [searchTerm, roomsData, exteriorDoors, isEditMode, logAction, startPoint, calculateAndSetPath]);

  useEffect(() => {
    const corridorsToHighlight = new Set<string>();
    if (!mapData.corridors || mapData.corridors.length === 0) {
        setHighlightedCorridorIds([]);
        return;
    }

    const tolerance = 0.1;
    const isClose = (p1: Point, p2: Point) => Math.abs(p1.x - p2.x) < tolerance && Math.abs(p1.y - p2.y) < tolerance;

    let connectionPoints: Point[] = [];

    if (selectedExteriorDoorId) {
        const door = mapData.exteriorDoors?.find(d => d.id === selectedExteriorDoorId);
        if (door) connectionPoints.push(door.position);
    }

    if (selectedVerticalConnectorId) {
        const connector = mapData.verticalConnectors?.find(vc => vc.id === selectedVerticalConnectorId);
        if (connector) {
            const center = mapService.getVerticalConnectorCenter(connector);
            if (center) connectionPoints.push(center);
        }
    }

    if (selectedAnchorPoint) {
        connectionPoints.push(selectedAnchorPoint);
    }
    
    if (selectedCorridorId) {
        const corridor = mapData.corridors.find(c => c.id === selectedCorridorId);
        if (corridor) {
            connectionPoints.push(corridor.p1);
            connectionPoints.push(corridor.p2);
        }
    }

    if (connectionPoints.length > 0) {
        mapData.corridors.forEach(c => {
            for (const p of connectionPoints) {
                if (isClose(c.p1, p) || isClose(c.p2, p)) {
                    corridorsToHighlight.add(c.id);
                    break;
                }
            }
        });
    }
    
    if (selectedCorridorId) {
        corridorsToHighlight.delete(selectedCorridorId);
    }
    
    setHighlightedCorridorIds(Array.from(corridorsToHighlight));
  }, [selectedExteriorDoorId, selectedVerticalConnectorId, selectedAnchorPoint, selectedCorridorId, mapData]);

  const handleStartPointUpdate = useCallback((newPoint: Point | null) => {
    setStartPoint(newPoint);
    if (newPoint && activeTool === 'set-start-point') setActiveTool('select');
  }, [activeTool]);

  const toggleEditMode = () => {
    const newEditMode = !isEditMode;
    setIsEditMode(newEditMode);
    if (!newEditMode) {
      setSelectedRoomIds([]); setSelectedCorridorId(null); setSelectedAnchorPoint(null); setSelectedExteriorDoorId(null); setSelectedVerticalConnectorId(null);
      setHistory({ past: [], future: [] });
    } else {
      setActiveTool('select'); setPath(null);
    }
    setHighlightedRoomIds([]); setHighlightedDoorIds([]); setSearchResults([]); setSearchTerm(''); setErrorMessage('');
    logAction(newEditMode ? 'Mode édition activé.' : 'Mode édition désactivé.');
  };

  const handleRoomClick = (e: React.MouseEvent, roomId: string) => {
    if (!isEditMode || activeTool !== 'select') return;
    setSelectedCorridorId(null); setSelectedAnchorPoint(null); setSelectedExteriorDoorId(null); setSelectedVerticalConnectorId(null);
    logAction(`Clic sur le local ID: ${roomId}.`);
    const isCtrlOrMetaPressed = e.metaKey || e.ctrlKey;
    const isSelected = selectedRoomIds.includes(roomId);
    if (isCtrlOrMetaPressed) setSelectedRoomIds(isSelected ? selectedRoomIds.filter(id => id !== roomId) : [...selectedRoomIds, roomId]);
    else setSelectedRoomIds(isSelected && selectedRoomIds.length === 1 ? [] : [roomId]);
    setHighlightedRoomIds([]);
  };

  const handleCorridorClick = (corridorId: string) => { if (!isEditMode || activeTool !== 'select') return; logAction(`Sélection du corridor ID: ${corridorId}`); setSelectedRoomIds([]); setSelectedAnchorPoint(null); setSelectedExteriorDoorId(null); setSelectedVerticalConnectorId(null); setSelectedCorridorId(prev => (prev === corridorId ? null : corridorId)); };
  const handleAnchorClick = (point: Point) => { if (!isEditMode || activeTool !== 'select') return; logAction(`Sélection du point de jonction (${point.x.toFixed(0)}, ${point.y.toFixed(0)}).`); setSelectedRoomIds([]); setSelectedCorridorId(null); setSelectedExteriorDoorId(null); setSelectedVerticalConnectorId(null); setSelectedAnchorPoint(prev => (prev && prev.x === point.x && prev.y === point.y) ? null : point); };
  const handleExteriorDoorClick = (doorId: string) => { if (!isEditMode || activeTool !== 'select') return; logAction(`Sélection de la porte extérieure ID: ${doorId}`); setSelectedRoomIds([]); setSelectedCorridorId(null); setSelectedAnchorPoint(null); setSelectedVerticalConnectorId(null); setSelectedExteriorDoorId(prev => (prev === doorId ? null : doorId)); };
  const handleVerticalConnectorClick = (e: React.MouseEvent, id: string) => {
    if (!isEditMode || activeTool !== 'select') return;
    setSelectedRoomIds([]);
    setSelectedCorridorId(null);
    setSelectedAnchorPoint(null);
    setSelectedExteriorDoorId(null);
    setSelectedVerticalConnectorId(prev => (prev === id ? null : id));
    logAction(`Sélection du connecteur vertical ID: ${id}.`);
  };
  
  const handleAddExteriorDoor = (position: Point) => {
    saveStateToHistory();
    const newDoor = mapService.addExteriorDoor(exteriorDoors, position);
    setMapData(d => ({ ...d, exteriorDoors: [...(d.exteriorDoors || []), newDoor] }));
    setSelectedExteriorDoorId(newDoor.id);
    setSelectedRoomIds([]); setSelectedCorridorId(null); setSelectedAnchorPoint(null);
    setActiveTool('select');
    logAction(`Nouvelle porte extérieure '${newDoor.name}' ajoutée.`);
  };

  const handleRoomUpdate = (updatedRoom: Room) => { setMapData(data => ({ ...data, rooms: data.rooms.map(room => room.id === updatedRoom.id ? updatedRoom : room) })); logAction(`Local "${updatedRoom.code}" mis à jour.`); };
  const handleCorridorsUpdate = (updatedCorridors: Corridor[]) => { setMapData(data => ({...data, corridors: updatedCorridors})); if (selectedAnchorPoint) { const stillExists = updatedCorridors.some(c => (c.p1.x === selectedAnchorPoint.x && c.p1.y === selectedAnchorPoint.y) || (c.p2.x === selectedAnchorPoint.x && c.p2.y === selectedAnchorPoint.y)); if (!stillExists) setSelectedAnchorPoint(null); } };
  const handleExteriorDoorUpdate = (updatedDoor: ExteriorDoor) => { setMapData(d => ({...d, exteriorDoors: (d.exteriorDoors || []).map(door => door.id === updatedDoor.id ? updatedDoor : door)})); logAction(`Porte extérieure "${updatedDoor.name}" mise à jour.`); };
  
  const handleVerticalConnectorUpdate = (updatedConnector: VerticalConnector) => {
    const updatedGlobalVCs = globalVerticalConnectors.map(vc =>
      vc.id === updatedConnector.id ? updatedConnector : vc
    );
    setGlobalVerticalConnectors(updatedGlobalVCs);

    setMapData(data => ({
      ...data,
      verticalConnectors: updatedGlobalVCs.filter(vc => vc.connectedFloors.includes(currentFloorId)),
    }));
    logAction(`Connecteur vertical "${updatedConnector.code}" mis à jour.`);
  };
  
  const handleLayoutUpdate = useCallback((updatedLayout: LayoutConfig) => {
    saveStateToHistory();
    setMapData(d => ({ ...d, layout: updatedLayout }));
    logAction('Mise en page mise à jour.');
  }, [saveStateToHistory, logAction]);

  const handleExteriorDoorMove = useCallback((movedDoor: ExteriorDoor, newPosition: Point) => {
    setMapData(currentData => {
      const { updatedCorridors, updatedDoors } = mapService.moveExteriorDoor(
        currentData.corridors,
        currentData.exteriorDoors || [],
        movedDoor,
        newPosition
      );
      return { ...currentData, corridors: updatedCorridors, exteriorDoors: updatedDoors };
    });
  }, []);

  const handleVerticalConnectorMove = useCallback((movedConnector: VerticalConnector, dx: number, dy: number) => {
    // Calculate the new state once and update atomically to avoid multiple re-renders
    const oldCenter = mapService.getVerticalConnectorCenter(movedConnector);

    setGlobalVerticalConnectors(currentGlobalVCs => {
        const updatedGlobalVCs = currentGlobalVCs.map(vc =>
            vc.id === movedConnector.id
                ? { ...vc, parts: movedConnector.parts.map(p => ({ ...p, x: p.x + dx, y: p.y + dy })) }
                : vc
        );

        // Update current floor data atomically
        setPerFloorData(currentPerFloorData => {
            if (!currentPerFloorData) return currentPerFloorData;

            const currentFloorData = currentPerFloorData[currentFloorId];
            if (!currentFloorData) return currentPerFloorData;

            let updatedFloorData = { ...currentFloorData };
            let updatedPerFloorData = { ...currentPerFloorData };

            if (oldCenter) {
                const newCenter = { x: oldCenter.x + dx, y: oldCenter.y + dy };

                // Update corridors connected to the old center
                const isClose = (p1: Point, p2: Point) => Math.abs(p1.x - p2.x) < 0.1 && Math.abs(p1.y - p2.y) < 0.1;
                const updatedCorridors = currentFloorData.corridors.map(c => {
                    const p1Matches = isClose(c.p1, oldCenter);
                    const p2Matches = isClose(c.p2, oldCenter);
                    if (p1Matches || p2Matches) {
                        return { ...c, p1: p1Matches ? newCenter : c.p1, p2: p2Matches ? newCenter : c.p2 };
                    }
                    return c;
                });

                updatedFloorData = { ...currentFloorData, corridors: updatedCorridors };
                updatedPerFloorData = { ...currentPerFloorData, [currentFloorId]: updatedFloorData };
            }

            setPerFloorData(updatedPerFloorData);

            // Update mapData with the calculated state
            const currentFloorVerticalConnectors = updatedGlobalVCs.filter(vc => vc.connectedFloors.includes(currentFloorId));
            setMapData(currentMapData => ({
                ...updatedFloorData,
                verticalConnectors: currentFloorVerticalConnectors,
            }));

            return updatedPerFloorData;
        });

        return updatedGlobalVCs;
    });
  }, [currentFloorId]);

  const handleMergeRooms = () => {
    if (selectedRoomIds.length < 2) return;
    saveStateToHistory();
    const { remainingRooms, mergedRoom } = mapService.mergeRooms(roomsData, selectedRoomIds);
    setMapData(d => ({ ...d, rooms: [...remainingRooms, mergedRoom] }));
    setSelectedRoomIds([mergedRoom.id]);
    logAction(`Locaux fusionnés en "${mergedRoom.code}".`);
  };

  const handleSplitRoom = (roomToSplitId: string) => {
    saveStateToHistory();
    const result = mapService.splitRoom(roomsData, roomToSplitId);
    if (!result) { logAction(`Division annulée : le local n'est pas composite.`); return; }
    const { remainingRooms, updatedOriginalRoom, newRooms } = result;
    setMapData(d => ({ ...d, rooms: [...remainingRooms, updatedOriginalRoom, ...newRooms] }));
    setSelectedRoomIds([updatedOriginalRoom.id]);
    logAction(`Local "${updatedOriginalRoom.code}" divisé en ${newRooms.length + 1} parties.`);
  };

  const handleSplitCorridor = useCallback((corridorId: string) => {
    saveStateToHistory();
    const updatedCorridors = mapService.splitCorridor(corridors, corridorId);
    if (!updatedCorridors) { logAction(`Division annulée : corridor non trouvé.`); return; }
    setMapData(d => ({ ...d, corridors: updatedCorridors }));
    logAction(`Corridor ${corridorId} divisé en deux.`);
    setSelectedCorridorId(null); setSelectedAnchorPoint(null);
  }, [logAction, saveStateToHistory, corridors]);

  const handleAddRoomFromDrop = (shape: RoomPart['shape'], pos: {x: number, y: number}) => {
    saveStateToHistory();
    const determinedSector = mapService.determineSectorFromPosition(pos, roomsData);
    const newRoom = mapService.addDroppedRoom(determinedSector, shape, pos);
    setMapData(d => ({ ...d, rooms: [...d.rooms, newRoom] }));
    setSelectedRoomIds([newRoom.id]);
    setSelectedCorridorId(null); setSelectedAnchorPoint(null); setSelectedVerticalConnectorId(null);
    setActiveTool('select');
    logAction(`Nouveau local '${newRoom.code}' ajouté par glisser-déposer.`);
  };

  const handleAddStairOrElevator = (type: VerticalConnectorType, pos: { x: number; y: number }) => {
    saveStateToHistory();
    const newConnector = mapService.addDroppedStairOrElevator(type, pos, currentFloorId);
    
    const updatedGlobalVCs = [...globalVerticalConnectors, newConnector];
    setGlobalVerticalConnectors(updatedGlobalVCs);

    setMapData(d => ({ ...d, verticalConnectors: updatedGlobalVCs.filter(vc => vc.connectedFloors.includes(currentFloorId)) }));
    
    setSelectedVerticalConnectorId(newConnector.id);
    setSelectedRoomIds([]);
    setSelectedCorridorId(null);
    setSelectedAnchorPoint(null);
    setSelectedExteriorDoorId(null);
    setActiveTool('select');
    logAction(`Nouveau connecteur vertical '${newConnector.code}' ajouté.`);
  };

  const requestDeleteConfirmation = useCallback(() => {
    let itemType = '', itemNames = '';
    if (selectedRoomIds.length > 0) { itemType = 'room'; itemNames = selectedRoomIds.length === 1 ? `le local "${roomsData.find(r => r.id === selectedRoomIds[0])?.code || 'inconnu'}"` : `${selectedRoomIds.length} locaux`; } 
    else if (selectedCorridorId) { itemType = 'corridor'; itemNames = `le corridor ID: ${selectedCorridorId.substring(0, 15)}...`; } 
    else if (selectedAnchorPoint) { itemType = 'anchor'; const connected = corridors.filter(c => (c.p1.x === selectedAnchorPoint.x && c.p1.y === selectedAnchorPoint.y) || (c.p2.x === selectedAnchorPoint.x && c.p2.y === selectedAnchorPoint.y)); itemNames = `le point de jonction et ses ${connected.length} corridor(s) connecté(s)`; } 
    else if (selectedExteriorDoorId) { itemType = 'exteriorDoor'; itemNames = `la porte extérieure "${exteriorDoors?.find(d => d.id === selectedExteriorDoorId)?.name || 'inconnue'}"`; }
    else if (selectedVerticalConnectorId) { itemType = 'verticalConnector'; itemNames = `le connecteur vertical "${mapData.verticalConnectors?.find(vc => vc.id === selectedVerticalConnectorId)?.code || 'inconnu'}"`; }
    if (itemType) { logAction(`Demande de confirmation pour supprimer: ${itemNames}`); setDeleteModalState({ isOpen: true, itemType, itemNames }); }
  }, [selectedRoomIds, selectedCorridorId, selectedAnchorPoint, selectedExteriorDoorId, roomsData, corridors, exteriorDoors, logAction, selectedVerticalConnectorId, mapData.verticalConnectors]);

  const handleMoveSelectedAnchor = useCallback((dx: number, dy: number) => { if (!selectedAnchorPoint) return; const newPoint = { x: selectedAnchorPoint.x + dx, y: selectedAnchorPoint.y + dy }; setMapData(d => ({ ...d, corridors: d.corridors.map(c => { const p1Matches = c.p1.x === selectedAnchorPoint.x && c.p1.y === selectedAnchorPoint.y; const p2Matches = c.p2.x === selectedAnchorPoint.x && c.p2.y === selectedAnchorPoint.y; if (p1Matches || p2Matches) return { ...c, p1: p1Matches ? newPoint : c.p1, p2: p2Matches ? newPoint : c.p2 }; return c; })})); setSelectedAnchorPoint(newPoint); }, [selectedAnchorPoint]);
  const handleMoveSelectedExteriorDoor = useCallback((dx: number, dy: number) => { if (!selectedExteriorDoorId) return; const doorToMove = exteriorDoors?.find(d => d.id === selectedExteriorDoorId); if (!doorToMove) return; const newPosition = { x: doorToMove.position.x + dx, y: doorToMove.position.y + dy }; handleExteriorDoorMove(doorToMove, newPosition); }, [selectedExteriorDoorId, exteriorDoors, handleExteriorDoorMove]);
  const handleMoveSelectedRooms = useCallback((dx: number, dy: number) => { if (selectedRoomIds.length === 0) return; setMapData(d => ({...d, rooms: d.rooms.map(room => { if (selectedRoomIds.includes(room.id)) return { ...room, parts: room.parts.map(part => ({ ...part, x: part.x + dx, y: part.y + dy })) }; return room; })})); }, [selectedRoomIds]);
  const handleMoveSelectedVerticalConnector = useCallback((dx: number, dy: number) => {
    if (!selectedVerticalConnectorId) return;
    const connectorToMove = globalVerticalConnectors.find(vc => vc.id === selectedVerticalConnectorId);
    if (connectorToMove) {
        handleVerticalConnectorMove(connectorToMove, dx, dy);
    }
  }, [selectedVerticalConnectorId, globalVerticalConnectors, handleVerticalConnectorMove]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName) || !isEditMode) return;
      const isCtrlOrMeta = e.ctrlKey || e.metaKey;
      if (isCtrlOrMeta && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) handleRedo(); else handleUndo(); return; }
      if (isCtrlOrMeta && e.key.toLowerCase() === 'y') { e.preventDefault(); handleRedo(); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { if (selectedRoomIds.length > 0 || selectedCorridorId || selectedAnchorPoint || selectedExteriorDoorId || selectedVerticalConnectorId) { e.preventDefault(); requestDeleteConfirmation(); } return; }
      const isMoveOp = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key);
      if (isMoveOp && (selectedAnchorPoint || selectedRoomIds.length > 0 || selectedExteriorDoorId || selectedVerticalConnectorId)) saveStateToHistory();
      const step = e.shiftKey ? 10 : 1;
      const moveActions = { 'ArrowUp': [0, -step], 'ArrowDown': [0, step], 'ArrowLeft': [-step, 0], 'ArrowRight': [step, 0] };
      if (e.key in moveActions) {
        const [dx, dy] = moveActions[e.key as keyof typeof moveActions];
        if (selectedAnchorPoint) { handleMoveSelectedAnchor(dx, dy); e.preventDefault(); }
        else if (selectedRoomIds.length > 0) { handleMoveSelectedRooms(dx, dy); e.preventDefault(); }
        else if (selectedExteriorDoorId) { handleMoveSelectedExteriorDoor(dx, dy); e.preventDefault(); }
        else if (selectedVerticalConnectorId) { handleMoveSelectedVerticalConnector(dx, dy); e.preventDefault(); }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isEditMode, selectedRoomIds, selectedCorridorId, selectedAnchorPoint, selectedExteriorDoorId, selectedVerticalConnectorId, requestDeleteConfirmation, handleMoveSelectedAnchor, handleMoveSelectedRooms, handleMoveSelectedExteriorDoor, handleMoveSelectedVerticalConnector, handleUndo, handleRedo, saveStateToHistory]);

  const confirmDelete = () => {
    saveStateToHistory();
    logAction("Utilisateur a confirmé la suppression.");
    if (deleteModalState.itemType === 'room') { setMapData(d => ({...d, rooms: d.rooms.filter(room => !selectedRoomIds.includes(room.id))})); setSelectedRoomIds([]); } 
    else if (deleteModalState.itemType === 'corridor') { setMapData(d => ({...d, corridors: d.corridors.filter(c => c.id !== selectedCorridorId)})); setSelectedCorridorId(null); } 
    else if (deleteModalState.itemType === 'anchor' && selectedAnchorPoint) { setMapData(d => ({...d, corridors: d.corridors.filter(c => !(c.p1.x === selectedAnchorPoint.x && c.p1.y === selectedAnchorPoint.y) && !(c.p2.x === selectedAnchorPoint.x && c.p2.y === selectedAnchorPoint.y))})); setSelectedAnchorPoint(null); } 
    else if (deleteModalState.itemType === 'exteriorDoor') {
        const doorToDelete = exteriorDoors?.find(d => d.id === selectedExteriorDoorId);
        if (doorToDelete) {
            const remainingDoors = exteriorDoors?.filter(d => d.id !== selectedExteriorDoorId);
            const remainingCorridors = corridors.filter(c => !(c.p1.x === doorToDelete.position.x && c.p1.y === doorToDelete.position.y) && !(c.p2.x === doorToDelete.position.x && c.p2.y === doorToDelete.position.y));
            setMapData(d => ({...d, exteriorDoors: remainingDoors, corridors: remainingCorridors }));
        }
        setSelectedExteriorDoorId(null);
    }
    else if (deleteModalState.itemType === 'verticalConnector') {
        const updatedGlobalVCs = globalVerticalConnectors.filter(vc => vc.id !== selectedVerticalConnectorId);
        setGlobalVerticalConnectors(updatedGlobalVCs);
        setMapData(d => ({...d, verticalConnectors: updatedGlobalVCs.filter(vc => vc.connectedFloors.includes(currentFloorId)) }));
        setSelectedVerticalConnectorId(null);
    }
    setDeleteModalState({ isOpen: false, itemType: '', itemNames: '' });
  };
  
  const cancelDelete = () => { logAction("Suppression annulée."); setDeleteModalState({ isOpen: false, itemType: '', itemNames: '' }); };
  
  const handleFloorChange = (floorId: FloorId) => {
    if (floorId === currentFloorId || !perFloorData) return;

    logAction(`Changement vers l'étage : ${floorConfig[floorId].name}`);
    
    const { verticalConnectors, ...currentFloorSpecificData } = mapData;
    setPerFloorData(prev => ({ ...prev!, [currentFloorId]: currentFloorSpecificData }));

    const newFloorData = perFloorData[floorId];
    setMapData({
        ...newFloorData,
        verticalConnectors: globalVerticalConnectors.filter(vc => vc.connectedFloors.includes(floorId))
    });
    setCurrentFloorId(floorId);
    
    // Reset UI state for the new floor
    setSelectedRoomIds([]);
    setSelectedCorridorId(null);
    setSelectedAnchorPoint(null);
    setSelectedExteriorDoorId(null);
    setSelectedVerticalConnectorId(null);
    setPath(null);
    setHighlightedRoomIds([]);
    setHighlightedDoorIds([]);
    setSearchResults([]);
    setSearchTerm('');
    setErrorMessage('');
    setHistory({ past: [], future: [] });

    // Set default start point for new floor
    const defaultStartDoor = newFloorData.exteriorDoors?.find(door => door.name === '1');
    if (defaultStartDoor) {
      setStartPoint(defaultStartDoor.position);
      logAction("Point de départ initialisé par défaut sur la porte 1.");
    } else {
      setStartPoint(null);
    }
  };

  const handleSelectAll = useCallback(() => {
    setSelectedRoomIds([]);
    setSelectedCorridorId(null);
    setSelectedAnchorPoint(null);
    setSelectedExteriorDoorId(null);
    setSelectedVerticalConnectorId(null);
    setIsGroupSelectionActive(true);
    logAction("Mode de transformation de groupe activé.");
  }, [logAction]);

  const handleGroupTransformChange = useCallback((transform: { dx: number, dy: number, scale: number }) => {
    setGroupTransform(transform);
  }, []);

  const handleCancelGroupTransform = useCallback(() => {
    setIsGroupSelectionActive(false);
    setGroupTransform({ dx: 0, dy: 0, scale: 1 });
    logAction("Transformation de groupe annulée.");
  }, [logAction]);

  const handleApplyGroupTransform = useCallback(() => {
    if (!elementsBBox) {
        logAction("Aucun élément à transformer.");
        setIsGroupSelectionActive(false);
        return;
    }
    saveStateToHistory();

    const { dx, dy, scale } = groupTransform;
    const centerX = elementsBBox.x + elementsBBox.width / 2;
    const centerY = elementsBBox.y + elementsBBox.height / 2;

    const transformPoint = (p: Point): Point => ({
        x: centerX + (p.x - centerX) * scale + dx,
        y: centerY + (p.y - centerY) * scale + dy,
    });
    
    const transformedData = { ...mapData };

    transformedData.rooms = mapData.rooms.map(room => ({
        ...room,
        parts: room.parts.map(part => {
            const newPos = transformPoint({ x: part.x, y: part.y });
            return {
                ...part,
                x: newPos.x,
                y: newPos.y,
                width: part.width * scale,
                height: part.height * scale,
            };
        }),
    }));

    transformedData.corridors = mapData.corridors.map(corridor => ({
        ...corridor,
        p1: transformPoint(corridor.p1),
        p2: transformPoint(corridor.p2),
    }));

    transformedData.exteriorDoors = (mapData.exteriorDoors || []).map(door => ({
        ...door,
        position: transformPoint(door.position),
    }));

    const currentFloorVCIds = new Set((mapData.verticalConnectors || []).map(vc => vc.id));
    const transformedGlobalVCs = globalVerticalConnectors.map(vc => {
        if (currentFloorVCIds.has(vc.id)) {
            return {
                ...vc,
                parts: vc.parts.map(part => {
                    const newPos = transformPoint({ x: part.x, y: part.y });
                    return { ...part, x: newPos.x, y: newPos.y, width: part.width * scale, height: part.height * scale };
                }),
            };
        }
        return vc;
    });

    setGlobalVerticalConnectors(transformedGlobalVCs);
    setMapData({
        ...transformedData,
        verticalConnectors: transformedGlobalVCs.filter(vc => vc.connectedFloors.includes(currentFloorId)),
    });
    
    setIsGroupSelectionActive(false);
    setGroupTransform({ dx: 0, dy: 0, scale: 1 });
    logAction(`Transformation de groupe confirmée: Décalage(${dx}, ${dy}), Échelle(${scale}).`);
  }, [mapData, elementsBBox, globalVerticalConnectors, currentFloorId, saveStateToHistory, logAction, groupTransform]);

  return {
    mapData,
    displayedMapData,
    currentFloorId,
    searchTerm,
    searchResults,
    highlightedRoomIds,
    highlightedDoorIds,
    highlightedCorridorIds,
    errorMessage,
    isEditMode,
    selectedRoomIds,
    selectedCorridorId,
    selectedAnchorPoint,
    selectedExteriorDoorId,
    selectedVerticalConnectorId,
    view,
    jsonViewData,
    actionLog,
    deleteModalState,
    roomOpacity,
    activeTool,
    startPoint,
    path,
    activeSidebarTab,
    contentBBox,
    canUndo,
    canRedo,
    isGroupSelectionActive,
    groupTransform,
    handlers: {
        setSearchTerm,
        setIsEditMode,
        setView,
        setRoomOpacity,
        setActiveTool,
        setActiveSidebarTab,
        setSelectedRoomIds,
        setSelectedCorridorId,
        setSelectedAnchorPoint,
        setSelectedExteriorDoorId,
        setSelectedVerticalConnectorId,
        handleUndo,
        handleRedo,
        toggleEditMode,
        handleRoomClick,
        handleCorridorClick,
        handleAnchorClick,
        handleExteriorDoorClick,
        handleVerticalConnectorClick,
        handleAddExteriorDoor,
        handleRoomUpdate,
        handleCorridorsUpdate,
        handleExteriorDoorUpdate,
        handleVerticalConnectorUpdate,
        handleExteriorDoorMove,
        handleVerticalConnectorMove,
        handleMergeRooms,
        handleSplitRoom,
        handleSplitCorridor,
        handleAddRoomFromDrop,
        handleAddStairOrElevator,
        requestDeleteConfirmation,
        confirmDelete,
        cancelDelete,
        handleFloorChange,
        handleStartPointUpdate,
        saveStateToHistory,
        handleLayoutUpdate,
        handleSelectAll,
        handleCancelGroupTransform,
        handleApplyGroupTransform,
        handleGroupTransformChange,
    }
  };
};
