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
import { useAppLogic } from './hooks/useAppLogic.ts';
import './App.css';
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
    <div className="app-container">
      <header className="app-header">
        <h1>Plan de Bâtiment Interactif</h1>
        <div className="header-controls">
          {isEditMode && (
            <>
              <button onClick={handleUndo} className="control-button" disabled={!canUndo} aria-label="Annuler (Ctrl+Z)" title="Annuler (Ctrl+Z)">
                <i className="fa-solid fa-rotate-left"></i>
              </button>
              <button onClick={handleRedo} className="control-button" disabled={!canRedo} aria-label="Rétablir (Ctrl+Y)" title="Rétablir (Ctrl+Y)">
                <i className="fa-solid fa-rotate-right"></i>
              </button>
              <div className="control-separator"></div>
            </>
          )}
          <button onClick={() => setView(view === 'map' ? 'json' : 'map')} className="control-button" aria-label={view === 'map' ? 'Afficher les données JSON' : 'Retourner à la carte'}>
            {view === 'map' ? 'Afficher JSON' : 'Retour à la Carte'}
          </button>
          <button onClick={toggleEditMode} className={`control-button ${isEditMode ? 'active' : ''}`} aria-pressed={isEditMode}>
            {isEditMode ? 'Quitter le Mode Édition' : 'Mode Édition'}
          </button>
        </div>
      </header>

      {view === 'map' ? (
        <main className="main-content">
          <div className="map-and-editor">
            <div className="top-controls-container">
                <div className="search-and-path">
                    <SearchBar searchTerm={searchTerm} setSearchTerm={setSearchTerm} isDisabled={isEditMode} suggestions={searchResults} />
                    {!isEditMode && searchResults.length === 1 && !path && !startPoint && (
                    <PathPanel onSetStartPoint={() => setActiveTool('set-start-point')} />
                    )}
                </div>
                <FloorSelector floors={floorConfig} floorOrder={floorOrder} currentFloor={currentFloorId} onSelectFloor={(id) => handleFloorChange(id as FloorId)} />
            </div>
            <p className="error-message">{errorMessage}</p>
            <div className="map-wrapper">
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
            <aside className="sidebar">
                <div className="sidebar-tabs">
                    <button 
                        className={`sidebar-tab ${activeSidebarTab === 'edit' ? 'active' : ''}`}
                        onClick={() => setActiveSidebarTab('edit')}
                        aria-pressed={activeSidebarTab === 'edit'}
                    >
                        <i className="fa-solid fa-pen-to-square"></i> Édition
                    </button>
                    <button 
                        className={`sidebar-tab ${activeSidebarTab === 'log' ? 'active' : ''}`}
                        onClick={() => setActiveSidebarTab('log')}
                        aria-pressed={activeSidebarTab === 'log'}
                    >
                        <i className="fa-solid fa-clipboard-list"></i> Journal
                    </button>
                </div>
                <div className="sidebar-content">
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
                        <ul className="log-list-panel">
                            {actionLog.length > 0 ? (
                            actionLog.map((log, index) => (
                                <li key={index} className="log-item">{log}</li>
                            ))
                            ) : (
                            <li className="log-item" style={{ color: '#7f8c8d' }}>Aucune action récente.</li>
                            )}
                        </ul>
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
