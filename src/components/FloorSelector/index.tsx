import React from 'react';
import './FloorSelector.css';

interface FloorInfo {
  name: string;
}

interface FloorSelectorProps {
  floors: Record<string, FloorInfo>;
  floorOrder: string[];
  currentFloor: string;
  onSelectFloor: (floorId: string) => void;
}

const FloorSelector: React.FC<FloorSelectorProps> = ({ floors, floorOrder, currentFloor, onSelectFloor }) => {
  return (
    <div className="floor-selector">
      {floorOrder.map((id) => (
        <button
          key={id}
          className={`floor-button ${currentFloor === id ? 'active' : ''}`}
          onClick={() => onSelectFloor(id)}
          aria-pressed={currentFloor === id}
        >
          {floors[id]?.name}
        </button>
      ))}
    </div>
  );
};

export default FloorSelector;
