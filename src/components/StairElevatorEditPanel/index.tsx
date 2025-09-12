import React from 'react';
import type { VerticalConnector, FloorId } from '../../types/index.ts';
import '../EditPanel/EditPanel.css';
import './StairElevatorEditPanel.css';

interface StairElevatorEditPanelProps {
  connector: VerticalConnector;
  floorConfig: Record<FloorId, { name: string }>;
  floorOrder: FloorId[];
  onUpdate: (updatedConnector: VerticalConnector) => void;
  onDelete: () => void;
}

const StairElevatorEditPanel: React.FC<StairElevatorEditPanelProps> = ({ connector, floorConfig, floorOrder, onUpdate, onDelete }) => {
  const handleCodeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onUpdate({ ...connector, code: e.target.value });
  };
  
  const handleFloorConnectionChange = (floorId: FloorId, isChecked: boolean) => {
    const currentFloors = new Set(connector.connectedFloors);
    if (isChecked) {
      currentFloors.add(floorId);
    } else {
      currentFloors.delete(floorId);
    }
    const updatedFloors = Array.from(currentFloors).sort((a, b) => floorOrder.indexOf(a) - floorOrder.indexOf(b));
    onUpdate({ ...connector, connectedFloors: updatedFloors });
  };
  
  const typeName = connector.type === 'stair' ? 'Escalier' : 'Ascenseur';

  return (
    <div className="edit-panel" aria-labelledby="vc-edit-panel-title">
      <h3 id="vc-edit-panel-title">Édition: {typeName}</h3>
      <div className="edit-panel-form">
        <div className="form-group">
          <label htmlFor="vc-code">Code</label>
          <input
            id="vc-code"
            name="code"
            type="text"
            value={connector.code}
            onChange={handleCodeChange}
          />
        </div>

        <div className="form-group">
          <label>Étages Connectés</label>
          <div className="floor-checkbox-group">
            {floorOrder.map(floorId => (
              <div key={floorId} className="floor-checkbox-item">
                <input
                  type="checkbox"
                  id={`floor-cb-${floorId}`}
                  checked={connector.connectedFloors.includes(floorId)}
                  onChange={(e) => handleFloorConnectionChange(floorId, e.target.checked)}
                />
                <label htmlFor={`floor-cb-${floorId}`}>{floorConfig[floorId].name}</label>
              </div>
            ))}
          </div>
        </div>
        
        <div className="panel-actions">
          <button className="delete-button" onClick={onDelete}>Supprimer l'{typeName}</button>
        </div>
      </div>
    </div>
  );
};

export default StairElevatorEditPanel;
