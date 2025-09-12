import React from 'react';
import '../EditPanel/EditPanel.css'; // Re-use styles
import './ExteriorDoorEditPanel.css';
import type { ExteriorDoor } from '../../types/index.ts';

interface ExteriorDoorEditPanelProps {
  door: ExteriorDoor;
  onUpdate: (updatedDoor: ExteriorDoor) => void;
  onDelete: () => void;
}

const ExteriorDoorEditPanel: React.FC<ExteriorDoorEditPanelProps> = ({ door, onUpdate, onDelete }) => {
  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onUpdate({ ...door, name: e.target.value });
  };

  return (
    <div className="edit-panel" aria-labelledby="ext-door-edit-panel-title">
      <h3 id="ext-door-edit-panel-title">Édition de la Porte Extérieure</h3>
      <div className="edit-panel-form">
        <div className="form-group">
          <label htmlFor="ext-door-name">Numéro / Nom</label>
          <input
            id="ext-door-name"
            type="text"
            value={door.name}
            onChange={handleNameChange}
          />
        </div>
        <div className="form-group">
          <label>Coordonnées</label>
          <p className="coordinates-display">
            X: {door.position.x.toFixed(2)}, Y: {door.position.y.toFixed(2)}
          </p>
        </div>
        <div className="panel-actions">
          <button className="delete-button" onClick={onDelete}>
            Supprimer la Porte
          </button>
        </div>
      </div>
    </div>
  );
};

export default ExteriorDoorEditPanel;
