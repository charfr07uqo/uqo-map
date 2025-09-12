import React from 'react';
import '../EditPanel/EditPanel.css'; // Reuse some styles
import './GroupTransformPanel.css';

interface GroupTransformPanelProps {
  transform: { dx: number, dy: number, scale: number };
  onTransformChange: (transform: { dx: number, dy: number, scale: number }) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

const GroupTransformPanel: React.FC<GroupTransformPanelProps> = ({ transform, onTransformChange, onConfirm, onCancel }) => {
  const { dx, dy, scale } = transform;

  const handleChange = (field: 'dx' | 'dy' | 'scale', value: number) => {
    onTransformChange({ ...transform, [field]: value });
  };

  return (
    <div className="edit-panel" aria-labelledby="group-transform-title">
      <h3 id="group-transform-title">Transformation de Groupe</h3>
      <p>Ajustez la position et la taille de tous les éléments du plan.</p>
      <div className="edit-panel-form">
        <h4>Déplacement (Offset)</h4>
        <div className="form-group-grid">
          <div className="form-group">
            <label htmlFor="group-dx">Décalage X</label>
            <input id="group-dx" name="dx" type="number" value={dx} onChange={(e) => handleChange('dx', parseFloat(e.target.value) || 0)} />
          </div>
          <div className="form-group">
            <label htmlFor="group-dy">Décalage Y</label>
            <input id="group-dy" name="dy" type="number" value={dy} onChange={(e) => handleChange('dy', parseFloat(e.target.value) || 0)} />
          </div>
        </div>

        <h4>Mise à l'échelle (depuis le centre)</h4>
        <div className="form-group">
          <label htmlFor="group-scale">Échelle</label>
          <div className="scale-input-group">
            <input
              id="group-scale"
              name="scale"
              type="range"
              min="0.01"
              max="5"
              step="0.01"
              value={scale}
              onChange={(e) => handleChange('scale', parseFloat(e.target.value))}
            />
            <span>{Math.round(scale * 100)}%</span>
          </div>
        </div>

        <div className="panel-actions">
          <button className="action-button" onClick={onCancel}>Annuler</button>
          <button className="confirm-button" onClick={onConfirm}>Confirmer</button>
        </div>
      </div>
    </div>
  );
};

export default GroupTransformPanel;