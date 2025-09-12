import React from 'react';
import './CorridorEditPanel.css';
import '../EditPanel/EditPanel.css'; // Re-use some styles

interface CorridorEditPanelProps {
  corridorId: string;
  onDelete: () => void;
  onSplit: (corridorId: string) => void;
}

const CorridorEditPanel: React.FC<CorridorEditPanelProps> = ({ corridorId, onDelete, onSplit }) => {
  return (
    <div className="edit-panel" aria-labelledby="corridor-edit-panel-title">
      <h3 id="corridor-edit-panel-title">Édition du Corridor</h3>
      <div className="edit-panel-form">
        <div className="form-group">
          <label htmlFor="corridor-id">ID du Corridor</label>
          <input
            id="corridor-id"
            type="text"
            value={corridorId}
            readOnly
            className="readonly-input"
          />
        </div>
        <div className="panel-actions">
          <button className="action-button" onClick={() => onSplit(corridorId)}>
            Scinder en deux
          </button>
          <button className="delete-button" onClick={onDelete}>
            Supprimer le Corridor
          </button>
        </div>
      </div>
    </div>
  );
};

export default CorridorEditPanel;
