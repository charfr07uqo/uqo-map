import React from 'react';
import './Toolbar.css';
import type { RoomPart, ActiveTool, VerticalConnectorType } from '../../types/index.ts';

interface ToolbarProps {
  activeTool: ActiveTool;
  onToolSelect: (tool: ActiveTool) => void;
  isEditMode: boolean;
}

const Toolbar: React.FC<ToolbarProps> = ({ activeTool, onToolSelect, isEditMode }) => {

  const handleDragStart = (e: React.DragEvent, shape: RoomPart['shape'] | VerticalConnectorType) => {
    e.dataTransfer.setData('shapeType', shape);
    onToolSelect('select'); // Switch back to select tool after dropping
  };

  return (
    <aside className="toolbar" aria-label="Barre d'outils">
       <div className="toolbar-section">
          <div 
            className={`toolbar-item ${activeTool === 'set-start-point' ? 'active' : ''} ${isEditMode ? 'disabled' : ''}`}
            onClick={() => !isEditMode && onToolSelect('set-start-point')}
            title="Définir le point de départ"
          >
            <i className="fa-solid fa-location-dot"></i>
          </div>
       </div>
       {isEditMode && (
         <>
          <div className="toolbar-separator"></div>
          <div className="toolbar-section">
            <div 
              className={`toolbar-item ${activeTool === 'select' ? 'active' : ''}`}
              onClick={() => onToolSelect('select')}
              title="Outil de Sélection (S)"
            >
              <i className="fa-solid fa-arrow-pointer"></i>
            </div>
            <div 
              className={`toolbar-item ${activeTool === 'draw-corridor' ? 'active' : ''}`}
              onClick={() => onToolSelect('draw-corridor')}
              title="Outil de Dessin de Corridors (C)"
            >
              <i className="fa-solid fa-route"></i>
            </div>
          </div>
          <div className="toolbar-separator"></div>
          <div className="toolbar-section">
            <div 
              className="toolbar-item" 
              draggable="true" 
              onDragStart={(e) => handleDragStart(e, 'rectangle')}
              title="Glisser pour ajouter un rectangle"
            >
              <i className="fa-solid fa-square"></i>
            </div>
             <div 
              className={`toolbar-item ${activeTool === 'add-exterior-door' ? 'active' : ''}`}
              onClick={() => onToolSelect('add-exterior-door')}
              title="Ajouter une porte extérieure"
            >
              <i className="fa-solid fa-door-open"></i>
            </div>
          </div>
          <div className="toolbar-separator"></div>
          <div className="toolbar-section">
            <div 
              className="toolbar-item" 
              draggable="true" 
              onDragStart={(e) => handleDragStart(e, 'stair')}
              title="Glisser pour ajouter un escalier"
            >
              <i className="fa-solid fa-stairs"></i>
            </div>
             <div 
              className="toolbar-item" 
              draggable="true" 
              onDragStart={(e) => handleDragStart(e, 'elevator')}
              title="Glisser pour ajouter un ascenseur"
            >
              <i className="fa-solid fa-elevator"></i>
            </div>
          </div>
         </>
       )}
    </aside>
  );
};

export default Toolbar;