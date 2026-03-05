import React from 'react';
import type { SectorInfo, SpecialTypeInfo } from './types/index.ts';
import Map from './components/Map/index.tsx';
import Toolbar from './components/Toolbar/index.tsx';
import SearchBar from './components/SearchBar/index.tsx';
import PathPanel from './components/PathPanel/index.tsx';
import Legend from './components/Legend/index.tsx';
import EditPanel from './components/EditPanel/index.tsx';
import CorridorEditPanel from './components/CorridorEditPanel/index.tsx';
import AnchorEditPanel from './components/AnchorEditPanel/index.tsx';
import ExteriorDoorEditPanel from './components/ExteriorDoorEditPanel/index.tsx';
import StairElevatorEditPanel from './components/StairElevatorEditPanel/index.tsx';
import JsonViewer from './components/JsonViewer/index.tsx';
import MergePanel from './components/MergePanel/index.tsx';
import ConfirmationModal from './components/ConfirmationModal/index.tsx';
import FloorSelector from './components/FloorSelector/index.tsx';
import DisplayOptionsPanel from './components/DisplayOptionsPanel/index.tsx';
import GroupTransformPanel from './components/GroupTransformPanel/index.tsx';
import { Button } from './components/ui/button';
import { useAppLogic } from './hooks/useAppLogic.ts';
import type { FloorId } from './types/index.ts';

export const floorConfig = {
  'sous-sol': { name: 'Sous-sol', imageUrl: './assets/065001_sesh_pro_14012014_mbh_plansuqo_tache-images-0.jpg' },
  'rdc': { name: 'RDC', imageUrl: './assets/065001_sesh_pro_14012014_mbh_plansuqo_tache-images-1.jpg' },
  '1': { name: 'Étage 1', imageUrl: './assets/065001_sesh_pro_14012014_mbh_plansuqo_tache-images-2.jpg' },
  '2': { name: 'Étage 2', imageUrl: './assets/065001_sesh_pro_14012014_mbh_plansuqo_tache-images-3.jpg' },
  '3': { name: 'Étage 3', imageUrl: './assets/065001_sesh_pro_14012014_mbh_plansuqo_tache-images-4.jpg' },
};
export const floorOrder: FloorId[] = ['sous-sol', 'rdc', '1', '2', '3'];

const sectorInfo: SectorInfo = {
  secteurA: { name: 'Secteur A', color: 'var(--uqo-sector-a)' },
  secteurB: { name: 'Secteur B', color: 'var(--uqo-sector-b)' },
  secteurC: { name: 'Secteur C', color: 'var(--uqo-sector-c)' },
  secteurD: { name: 'Secteur D', color: 'var(--uqo-sector-d)' },
  secteurE: { name: 'Secteur E', color: 'var(--uqo-sector-e)' },
  secteurF: { name: 'Secteur F', color: 'var(--uqo-sector-f)' },
};

const displayInfo: SpecialTypeInfo = {
  toilet: { name: 'Toilettes', icon: 'fa-solid fa-restroom', unicode: '\uf7d8' },
  parking: { name: 'Stationnement', icon: 'fa-solid fa-car', unicode: '\uf1b9' },
  finance: { name: 'Finance', icon: 'fa-solid fa-piggy-bank', unicode: '\uf4d3' },
  security: { name: 'Sécurité', icon: 'fa-solid fa-user-shield', unicode: '\uf505' },
  stair: { name: 'Escalier', icon: 'fa-solid fa-stairs', unicode: '\ue03d' },
  elevator: { name: 'Ascenseur', icon: 'fa-solid fa-elevator', unicode: '\ue169' },
};

const App = () => {
    const {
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
        handlers,
    } = useAppLogic({ floorConfig, sectorInfo, specialRoomTypesInfo: displayInfo });

    const {
        setSearchTerm,
        setIsEditMode,
        setView,
        setRoomOpacity,
        setActiveTool,
        setActiveSidebarTab,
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
    } = handlers;

  const selectedRoom = selectedRoomIds.length === 1 ? mapData.rooms.find(r => r.id === selectedRoomIds[0]) : null;
  const selectedExteriorDoor = selectedExteriorDoorId ? mapData.exteriorDoors?.find(d => d.id === selectedExteriorDoorId) : null;
  const selectedVerticalConnector = selectedVerticalConnectorId ? mapData.verticalConnectors?.find(vc => vc.id === selectedVerticalConnectorId) : null;

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <header className="border-b border-border/50 bg-card/50 backdrop-blur-xl">
        <div className="px-6 py-3 flex justify-between items-center">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 bg-gradient-to-br from-primary to-primary/70 rounded-xl flex items-center justify-center shadow-lg">
                <i className="fa-solid fa-map-location-dot text-white text-base"></i>
              </div>
              <div>
                <h1 className="text-base font-semibold text-foreground tracking-tight">UQO Navigation</h1>
                <p className="text-[10px] text-muted-foreground">Éditeur de plan interactif</p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isEditMode && (
              <>
                <div className="flex items-center gap-1 mr-2">
                  <Button
                    onClick={handleUndo}
                    variant="ghost"
                    size="icon"
                    disabled={!canUndo}
                    aria-label="Annuler (Ctrl+Z)"
                    title="Annuler"
                    className="h-8 w-8 hover:bg-muted/50"
                  >
                    <i className="fa-solid fa-rotate-left text-sm"></i>
                  </Button>
                  <Button
                    onClick={handleRedo}
                    variant="ghost"
                    size="icon"
                    disabled={!canRedo}
                    aria-label="Rétablir (Ctrl+Y)"
                    title="Rétablir"
                    className="h-8 w-8 hover:bg-muted/50"
                  >
                    <i className="fa-solid fa-rotate-right text-sm"></i>
                  </Button>
                </div>
                <div className="w-px h-5 bg-border/50"></div>
              </>
            )}
            <Button
              onClick={() => setView(view === 'map' ? 'json' : 'map')}
              variant="ghost"
              size="sm"
              aria-label={view === 'map' ? 'Afficher les données JSON' : 'Retourner à la carte'}
              className="h-8 text-xs hover:bg-muted/50"
            >
              <i className={`fa-solid ${view === 'map' ? 'fa-code' : 'fa-map'} mr-1.5 text-xs`}></i>
              {view === 'map' ? 'JSON' : 'Carte'}
            </Button>
            <Button
              onClick={toggleEditMode}
              variant={isEditMode ? "default" : "outline"}
              size="sm"
              aria-pressed={isEditMode}
              className="h-8 text-xs"
            >
              <i className={`fa-solid ${isEditMode ? 'fa-check' : 'fa-pen-to-square'} mr-1.5 text-xs`}></i>
              {isEditMode ? 'Terminer' : 'Éditer'}
            </Button>
          </div>
        </div>
      </header>

      {view === 'map' ? (
        <main className="flex-1 flex overflow-hidden">
          <div className="flex-1 flex flex-col">
            <div className="flex justify-between items-center px-6 py-3 bg-card/30 border-b border-border/50">
                <div className="flex items-center gap-3 relative z-10">
                    <SearchBar searchTerm={searchTerm} setSearchTerm={setSearchTerm} isDisabled={isEditMode} suggestions={searchResults} />
                    {!isEditMode && searchResults.length === 1 && !path && !startPoint && (
                    <PathPanel onSetStartPoint={() => setActiveTool('set-start-point')} />
                    )}
                </div>
                <div className="relative z-20">
                  <FloorSelector floors={floorConfig} floorOrder={floorOrder} currentFloor={currentFloorId} onSelectFloor={(id) => handleFloorChange(id as FloorId)} />
                </div>
            </div>
            {errorMessage && (
              <div className="px-6 py-2 bg-destructive/10 border-b border-destructive/20">
                <p className="text-destructive text-sm flex items-center gap-2">
                  <i className="fa-solid fa-circle-exclamation"></i>
                  {errorMessage}
                </p>
              </div>
            )}
            <div className="flex-1 relative">
              <Toolbar activeTool={activeTool} onToolSelect={setActiveTool} isEditMode={isEditMode} />
              <Map 
                  rooms={displayedMapData.rooms}
                  corridors={displayedMapData.corridors}
                  exteriorDoors={displayedMapData.exteriorDoors || []}
                  verticalConnectors={displayedMapData.verticalConnectors || []}
                  highlightedRoomIds={highlightedRoomIds}
                  highlightedDoorIds={highlightedDoorIds}
                  highlightedCorridorIds={highlightedCorridorIds}
                  selectedRoomIds={selectedRoomIds}
                  selectedCorridorId={selectedCorridorId}
                  selectedAnchorPoint={selectedAnchorPoint}
                  selectedExteriorDoorId={selectedExteriorDoorId}
                  selectedVerticalConnectorId={selectedVerticalConnectorId}
                  onRoomClick={handleRoomClick}
                  onCorridorClick={handleCorridorClick}
                  onAnchorClick={handleAnchorClick}
                  onExteriorDoorClick={handleExteriorDoorClick}
                  onVerticalConnectorClick={handleVerticalConnectorClick}
                  onRoomUpdate={handleRoomUpdate}
                  onCorridorsUpdate={handleCorridorsUpdate}
                  onExteriorDoorMove={handleExteriorDoorMove}
                  onVerticalConnectorUpdate={handleVerticalConnectorUpdate}
                  onVerticalConnectorMove={handleVerticalConnectorMove}
                  isEditMode={isEditMode}
                  activeTool={activeTool}
                  displayInfo={displayInfo}
                  roomOpacity={roomOpacity}
                  onRoomOpacityChange={setRoomOpacity}
                  onAddRoomFromDrop={handleAddRoomFromDrop}
                  onAddStairOrElevator={handleAddStairOrElevator}
                  onAddExteriorDoor={handleAddExteriorDoor}
                  startPoint={startPoint}
                  onStartPointUpdate={handleStartPointUpdate}
                  path={path}
                  onClearSelection={() => { handlers.setSelectedRoomIds([]); handlers.setSelectedCorridorId(null); handlers.setSelectedAnchorPoint(null); handlers.setSelectedExteriorDoorId(null); handlers.setSelectedVerticalConnectorId(null); }}
                  onInteractionStart={saveStateToHistory}
                  initialViewBox={contentBBox}
                  backgroundImageUrl={floorConfig[currentFloorId].imageUrl}
                  layout={displayedMapData.layout}
                  currentFloorId={currentFloorId}
              />
              <Legend sectors={sectorInfo} specialTypes={displayInfo} />
            </div>
          </div>
          {isEditMode && (
            <aside className="w-80 bg-card/30 border-l border-border/50 backdrop-blur-xl flex flex-col">
                <div className="flex border-b border-border/50">
                    <Button
                        variant={activeSidebarTab === 'edit' ? 'default' : 'ghost'}
                        className="flex-1 rounded-none h-10 text-xs font-medium"
                        onClick={() => setActiveSidebarTab('edit')}
                        aria-pressed={activeSidebarTab === 'edit'}
                    >
                        <i className="fa-solid fa-pen-to-square mr-2 text-xs"></i>
                        Édition
                    </Button>
                    <Button
                        variant={activeSidebarTab === 'log' ? 'default' : 'ghost'}
                        className="flex-1 rounded-none h-10 text-xs font-medium"
                        onClick={() => setActiveSidebarTab('log')}
                        aria-pressed={activeSidebarTab === 'log'}
                    >
                        <i className="fa-solid fa-clipboard-list mr-2 text-xs"></i>
                        Journal
                    </Button>
                </div>
                <div className="flex-1 overflow-auto p-4">
                    {activeSidebarTab === 'edit' && (
                        <>
                          {isGroupSelectionActive ? (
                            <GroupTransformPanel 
                                transform={groupTransform}
                                onTransformChange={handleGroupTransformChange}
                                onConfirm={handleApplyGroupTransform} 
                                onCancel={handleCancelGroupTransform} 
                            />
                          ) : (
                            <>
                                {selectedRoom && <EditPanel room={selectedRoom} sectors={sectorInfo} specialTypes={displayInfo} onUpdate={handleRoomUpdate} onSplit={handleSplitRoom} onDelete={requestDeleteConfirmation} />}
                                {selectedCorridorId && <CorridorEditPanel corridorId={selectedCorridorId} onDelete={requestDeleteConfirmation} onSplit={handleSplitCorridor} />}
                                {selectedAnchorPoint && <AnchorEditPanel point={selectedAnchorPoint} onDelete={requestDeleteConfirmation} />}
                                {selectedExteriorDoor && <ExteriorDoorEditPanel door={selectedExteriorDoor} onUpdate={handleExteriorDoorUpdate} onDelete={requestDeleteConfirmation} />}
                                {selectedVerticalConnector && <StairElevatorEditPanel connector={selectedVerticalConnector} floorConfig={floorConfig} floorOrder={floorOrder} onUpdate={handleVerticalConnectorUpdate} onDelete={requestDeleteConfirmation} />}
                                {selectedRoomIds.length > 1 && <MergePanel count={selectedRoomIds.length} onMerge={handleMergeRooms} onDelete={requestDeleteConfirmation} />}
                                {selectedRoomIds.length === 0 && !selectedCorridorId && !selectedAnchorPoint && !selectedExteriorDoorId && !selectedVerticalConnectorId && mapData.layout &&(
                                    <DisplayOptionsPanel layout={mapData.layout} onUpdate={handleLayoutUpdate} onSelectAll={handleSelectAll} />
                                )}
                            </>
                          )}
                        </>
                    )}
                    {activeSidebarTab === 'log' && (
                        <div className="space-y-2">
                            {actionLog.length > 0 ? (
                            actionLog.map((log, index) => (
                                <div key={index} className="text-xs p-2.5 bg-muted/30 rounded-lg border border-border/30 text-muted-foreground">
                                  {log}
                                </div>
                            ))
                            ) : (
                            <p className="text-xs p-3 text-muted-foreground text-center">Aucune action récente</p>
                            )}
                        </div>
                    )}
                </div>
            </aside>
          )}
        </main>
      ) : (
        <JsonViewer data={jsonViewData} />
      )}
      <ConfirmationModal isOpen={deleteModalState.isOpen} title="Confirmation de Suppression" message={`Êtes-vous sûr de vouloir supprimer le(s) item(s) suivant(s) : ${deleteModalState.itemNames} ? Cette action est irréversible.`} onConfirm={confirmDelete} onCancel={cancelDelete} confirmText="Supprimer" />
    </div>
  );
};

export default App;
