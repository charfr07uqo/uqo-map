import React from 'react';
import './AnchorEditPanel.css';
import '../EditPanel/EditPanel.css'; // Re-use styles
import type { Point } from '../../types/index.ts';

interface AnchorEditPanelProps {
  point: Point;
  onDelete: () => void;
}

const AnchorEditPanel: React.FC<AnchorEditPanelProps> = ({ point, onDelete }) => {
  return (
    <div className="edit-panel" aria-labelledby="anchor-edit-panel-title">
      <h3 id="anchor-edit-panel-title">Édition du Point de Jonction</h3>
      <div className="edit-panel-form">
        <div className="form-group">
          <label>Coordonnées</label>
          <p className="coordinates-display">
            X: {point.x.toFixed(2)}, Y: {point.y.toFixed(2)}
          </p>
        </div>
        <div className="panel-actions">
          <button className="delete-button" onClick={onDelete}>
            Supprimer le Point et Corridors Associés
          </button>
        </div>
      </div>
    </div>
  );
};

export default AnchorEditPanel;
