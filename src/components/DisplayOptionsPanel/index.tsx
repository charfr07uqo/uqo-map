import React, { useState, useMemo } from 'react';
import type { LayoutConfig } from '../../types/index.ts';
import './DisplayOptionsPanel.css';
import '../EditPanel/EditPanel.css'; // Reuse some styles

interface DisplayOptionsPanelProps {
  layout: LayoutConfig;
  onUpdate: (updatedLayout: LayoutConfig) => void;
  onSelectAll: () => void;
}

const DisplayOptionsPanel: React.FC<DisplayOptionsPanelProps> = ({ layout, onUpdate, onSelectAll }) => {
  const [isAspectRatioLocked, setIsAspectRatioLocked] = useState(true);

  const aspectRatio = useMemo(() => {
    if (!layout.image || !layout.image.height) return 0;
    return layout.image.width / layout.image.height;
  }, [layout.image.width, layout.image.height]);


  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    const numericValue = parseFloat(value) || 0;

    let newImageConfig = { ...layout.image, [name]: numericValue };

    if (isAspectRatioLocked) {
      if (name === 'width' && aspectRatio) {
        newImageConfig.height = numericValue / aspectRatio;
      } else if (name === 'height') {
        if (numericValue !== 0) {
            newImageConfig.width = numericValue * aspectRatio;
        } else {
            newImageConfig.width = 0;
        }
      }
    }
    
    onUpdate({
      ...layout,
      image: newImageConfig,
    });
  };

  const handleDataScaleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onUpdate({
      ...layout,
      dataScale: parseFloat(e.target.value) || 1,
    });
  };

  return (
    <div className="edit-panel" aria-labelledby="display-options-title">
      <h3 id="display-options-title">Options d'Affichage</h3>
      <div className="edit-panel-form">
        <div className="group-actions-section">
            <h4>Actions de Groupe</h4>
            <button onClick={onSelectAll} className="action-button full-width">
                <i className="fa-solid fa-object-group"></i>
                Transformer tous les éléments
            </button>
        </div>
        <div className="separator"></div>
        <h4>Image de Fond</h4>
        <div className="form-group-grid">
          <div className="form-group">
            <label htmlFor="image-x">X</label>
            <input id="image-x" name="x" type="number" value={Math.round(layout.image.x)} onChange={handleImageChange} />
          </div>
          <div className="form-group">
            <label htmlFor="image-y">Y</label>
            <input id="image-y" name="y" type="number" value={Math.round(layout.image.y)} onChange={handleImageChange} />
          </div>
        </div>
        <div className="dimension-group">
            <div className="form-group">
                <label htmlFor="image-width">Largeur</label>
                <input id="image-width" name="width" type="number" value={Math.round(layout.image.width)} onChange={handleImageChange} />
            </div>
            <div className="aspect-ratio-lock">
                <button 
                    onClick={() => setIsAspectRatioLocked(!isAspectRatioLocked)}
                    className={`lock-button ${isAspectRatioLocked ? 'locked' : ''}`}
                    title={isAspectRatioLocked ? "Dévérouiller le ratio" : "Vérouiller le ratio"}
                    aria-pressed={isAspectRatioLocked}
                >
                    <i className={`fa-solid ${isAspectRatioLocked ? 'fa-lock' : 'fa-lock-open'}`}></i>
                </button>
            </div>
            <div className="form-group">
                <label htmlFor="image-height">Hauteur</label>
                <input id="image-height" name="height" type="number" value={Math.round(layout.image.height)} onChange={handleImageChange} />
            </div>
        </div>
        <div className="separator"></div>
        <h4>Données du Plan</h4>
        <div className="form-group">
          <label htmlFor="data-scale">Échelle des données</label>
          <input
            id="data-scale"
            name="dataScale"
            type="number"
            step="0.05"
            value={layout.dataScale}
            onChange={handleDataScaleChange}
          />
        </div>
      </div>
    </div>
  );
};

export default DisplayOptionsPanel;