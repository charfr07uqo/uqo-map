import React from 'react';
import type { Room, SectorInfo, RoomPart, Door, SpecialTypeInfo, SpecialRoomType } from '../../types/index.ts';
import './EditPanel.css';

interface EditPanelProps {
  room: Room;
  sectors: SectorInfo;
  specialTypes: SpecialTypeInfo;
  onUpdate: (updatedRoom: Room) => void;
  onSplit: (roomId: string) => void;
  onDelete: () => void;
}

const EditPanel: React.FC<EditPanelProps> = ({ room, sectors, specialTypes, onUpdate, onSplit, onDelete }) => {

  const handleGenericChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    onUpdate({ ...room, [name]: value });
  };
  
  const handleSpecialTypeChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const { value } = e.target;
    if (value) {
      onUpdate({ ...room, specialType: value as SpecialRoomType });
    } else {
      const { specialType, ...updatedRoom } = room;
      onUpdate(updatedRoom);
    }
  };

  const handleGeometricChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (room.parts.length !== 1) return;
    const { name, value } = e.target;
    
    const updatedPart = {
        ...room.parts[0],
        [name]: parseFloat(value) || 0
    };
    onUpdate({
        ...room,
        parts: [updatedPart]
    });
  };

  const handlePartChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    if (room.parts.length !== 1) return;
    const { name, value } = e.target;
    
    let updatedPart: RoomPart = {
        ...room.parts[0],
        [name]: value,
    };

    onUpdate({
        ...room,
        parts: [updatedPart]
    });
  };

  const handleAddDoor = () => {
    if (room.parts.length === 0) return;
    const newDoor: Door = {
      id: `door-${Date.now()}`,
      partId: room.parts[0].id,
      perimeterOffset: 0.1,
      width: 15,
      swingDirection: 'left',
    };
    const updatedDoors = [...(room.doors || []), newDoor];
    onUpdate({ ...room, doors: updatedDoors });
  };

  const handleDoorChange = (id: string, field: keyof Door, value: string | number) => {
    const updatedDoors = (room.doors || []).map(door => {
      if (door.id === id) {
        const parsedValue = (field === 'width' || field === 'perimeterOffset') ? parseFloat(value as string) : value;
        return { ...door, [field]: parsedValue };
      }
      return door;
    });
    onUpdate({ ...room, doors: updatedDoors });
  };
  
  const handleDeleteDoor = (id: string) => {
    const updatedDoors = (room.doors || []).filter(door => door.id !== id);
    onUpdate({ ...room, doors: updatedDoors });
  };
  
  const isMultiPart = room.parts.length > 1;
  const singlePart = room.parts[0];

  return (
    <div className="edit-panel" aria-labelledby="edit-panel-title">
      <h3 id="edit-panel-title">Édition du Local</h3>
      <div className="edit-panel-form">
        <div className="form-group">
          <label htmlFor="room-code">Code</label>
          <input
            id="room-code"
            name="code"
            type="text"
            value={room.code}
            onChange={handleGenericChange}
          />
        </div>
        <div className="form-group">
          <label htmlFor="room-label">Libellé (optionnel)</label>
          <input
            id="room-label"
            name="label"
            type="text"
            value={room.label || ''}
            onChange={handleGenericChange}
          />
        </div>
        <div className="form-group">
          <label htmlFor="room-sector">Secteur</label>
          <select
            id="room-sector"
            name="sector"
            value={room.sector}
            onChange={handleGenericChange}
          >
            {Object.entries(sectors).map(([key, { name }]) => (
              <option key={key} value={key}>{name}</option>
            ))}
          </select>
        </div>

        <div className="form-group">
          <label htmlFor="room-specialType">Type de local</label>
          <select
            id="room-specialType"
            name="specialType"
            value={room.specialType || ''}
            onChange={handleSpecialTypeChange}
          >
            <option value="">Standard</option>
            {Object.entries(specialTypes).map(([key, { name }]) => (
              <option key={key} value={key}>{name}</option>
            ))}
          </select>
        </div>

        {!isMultiPart && (
            <>
                <div className="form-group">
                    <label htmlFor="room-shape">Forme</label>
                    <select
                        id="room-shape"
                        name="shape"
                        value={singlePart.shape}
                        onChange={handlePartChange}
                    >
                        <option value="rectangle">Rectangle</option>
                        <option value="triangle">Triangle</option>
                        <option value="semicircle">Demi-cercle</option>
                    </select>
                </div>

                <div className="form-group-grid">
                    <div className="form-group">
                        <label htmlFor="room-x">X</label>
                        <input id="room-x" name="x" type="number" value={Math.round(singlePart.x)} onChange={handleGeometricChange} />
                    </div>
                    <div className="form-group">
                        <label htmlFor="room-y">Y</label>
                        <input id="room-y" name="y" type="number" value={Math.round(singlePart.y)} onChange={handleGeometricChange} />
                    </div>
                    <div className="form-group">
                        <label htmlFor="room-width">Largeur</label>
                        <input id="room-width" name="width" type="number" value={Math.round(singlePart.width)} onChange={handleGeometricChange} />
                    </div>
                    <div className="form-group">
                        <label htmlFor="room-height">Hauteur</label>
                        <input id="room-height" name="height" type="number" value={Math.round(singlePart.height)} onChange={handleGeometricChange} />
                    </div>
                </div>
                 <div className="form-group">
                    <label htmlFor="room-rotation">Rotation (°)</label>
                    <input
                        id="room-rotation"
                        name="rotation"
                        type="number"
                        min="0"
                        max="360"
                        value={Math.round(singlePart.rotation || 0)}
                        onChange={handleGeometricChange}
                    />
                </div>
            </>
        )}

        <div className="doors-section">
            <h4>Portes</h4>
            {room.doors && room.doors.length > 0 && (
            <div className="doors-list">
                {room.doors.map(door => (
                <div key={door.id} className="door-editor">
                    <select
                        value={door.partId}
                        onChange={(e) => handleDoorChange(door.id, 'partId', e.target.value)}
                        aria-label="Pièce de la porte"
                        title="Pièce de la porte"
                    >
                        {room.parts.map(p => <option key={p.id} value={p.id}>{p.id.substring(0, 8)}...</option>)}
                    </select>
                    <select
                        value={door.swingDirection}
                        onChange={(e) => handleDoorChange(door.id, 'swingDirection', e.target.value)}
                        aria-label="Sens d'ouverture"
                        title="Sens d'ouverture"
                    >
                        <option value="left">Gauche</option>
                        <option value="right">Droite</option>
                    </select>
                    <input
                        type="range" min="0" max="1" step="0.01"
                        value={door.perimeterOffset}
                        onChange={(e) => handleDoorChange(door.id, 'perimeterOffset', e.target.value)}
                        aria-label="Position de la porte"
                        title={`Position: ${Math.round(door.perimeterOffset * 100)}%`}
                    />
                    <input
                        type="number" min="5"
                        value={door.width}
                        onChange={(e) => handleDoorChange(door.id, 'width', e.target.value)}
                        className="door-width-input"
                        aria-label="Largeur de la porte"
                        title="Largeur"
                    />
                    <button onClick={() => handleDeleteDoor(door.id)} className="delete-door-button" aria-label="Supprimer la porte">&times;</button>
                </div>
                ))}
            </div>
            )}
            <button onClick={handleAddDoor} className="add-door-button">Ajouter une Porte</button>
        </div>
        
         <div className="panel-actions">
            {isMultiPart && (
                 <button className="action-button" onClick={() => onSplit(room.id)}>Diviser la Salle</button>
            )}
            <button className="delete-button" onClick={() => onDelete()}>Supprimer le Local</button>
        </div>
      </div>
    </div>
  );
};

export default EditPanel;