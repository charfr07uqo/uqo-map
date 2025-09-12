import React from 'react';
import './PathPanel.css';

interface PathPanelProps {
  onSetStartPoint: () => void;
}

const PathPanel: React.FC<PathPanelProps> = ({ onSetStartPoint }) => {
  return (
    <div className="path-panel">
      <p>Pour trouver un chemin, veuillez d'abord définir votre point de départ.</p>
      <div className="path-panel-actions">
        <button className="path-button secondary" onClick={onSetStartPoint}>Définir le départ</button>
      </div>
    </div>
  );
};

export default PathPanel;
