import React from 'react';
import './MergePanel.css';

interface MergePanelProps {
  count: number;
  onMerge: () => void;
  onDelete: () => void;
}

const MergePanel: React.FC<MergePanelProps> = ({ count, onMerge, onDelete }) => {
  return (
    <div className="merge-panel" aria-labelledby="merge-panel-title">
      <h3 id="merge-panel-title">Actions sur la Sélection</h3>
      <p>{count} locaux sont sélectionnés.</p>
      <div className="merge-panel-actions">
        <button className="merge-button" onClick={onMerge}>
          Fusionner
        </button>
         <button className="delete-button" onClick={onDelete}>
          Supprimer la Sélection
        </button>
      </div>
    </div>
  );
};

export default MergePanel;