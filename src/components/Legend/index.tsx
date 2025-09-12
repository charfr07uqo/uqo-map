import React from 'react';
import type { SectorInfo, SpecialTypeInfo } from '../../types/index.ts';
import './Legend.css';

interface LegendProps {
  sectors: SectorInfo;
  specialTypes: SpecialTypeInfo;
}

const Legend: React.FC<LegendProps> = ({ sectors, specialTypes }) => {
  return (
    <div className="legend">
      <div className="legend-section">
        <h2 className="legend-title">Secteurs</h2>
        <ul className="legend-list">
          {Object.entries(sectors).map(([key, { name, color }]) => (
            <li key={key} className="legend-item">
              <div className="legend-color-box" style={{ backgroundColor: color }}></div>
              <span>{name}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="legend-section">
        <h2 className="legend-title">Icônes</h2>
        <ul className="legend-list">
          {Object.entries(specialTypes).map(([key, { name, icon }]) => (
            <li key={key} className="legend-item">
              <i className={`legend-icon ${icon}`}></i>
              <span>{name}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};

export default Legend;