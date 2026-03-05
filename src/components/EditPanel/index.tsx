/**
 * Composant EditPanel - Édition des propriétés des locaux
 *
 * Fonctionnalités métier :
 * - Modification des propriétés générales du local (code, libellé, secteur, type spécial)
 * - Édition des propriétés géométriques pour les locaux simples (position, dimensions, rotation)
 * - Gestion complète des portes (ajout, modification des paramètres, suppression)
 * - Actions administratives sur le local (division en sous-parties, suppression)
 *
 * Objectif : Fournir une interface utilisateur intuitive et complète
 * pour l'édition des propriétés des locaux dans l'application de cartographie,
 * permettant aux utilisateurs de modifier facilement tous les aspects
 * géométriques et fonctionnels des espaces.
 *
 * @created 2025-01-15
 * @author Équipe Développement
 */

import React from 'react';
import type { Room, SectorInfo, RoomPart, Door, SpecialTypeInfo, SpecialRoomType } from '../../types/index.ts';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Button } from '../ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Slider } from '../ui/slider';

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
    <div className="w-full space-y-4">
      <div className="flex items-center gap-2 pb-3 border-b border-border/30">
        <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
          <i className="fa-solid fa-pen-to-square text-primary text-sm"></i>
        </div>
        <h3 className="text-sm font-semibold text-foreground">Édition du Local</h3>
      </div>

      <div className="space-y-3">
        <div className="space-y-2">
          <Label htmlFor="room-code" className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Code</Label>
          <Input
            id="room-code"
            name="code"
            type="text"
            value={room.code}
            onChange={handleGenericChange}
            className="h-9 bg-muted/30 border-border/50 rounded-lg text-sm"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="room-label" className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Libellé</Label>
          <Input
            id="room-label"
            name="label"
            type="text"
            value={room.label || ''}
            onChange={handleGenericChange}
            className="h-9 bg-muted/30 border-border/50 rounded-lg text-sm"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="room-sector" className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Secteur</Label>
          <Select
            value={room.sector}
            onValueChange={(value) => handleGenericChange({ target: { name: 'sector', value } } as any)}
          >
            <SelectTrigger className="h-9 bg-muted/30 border-border/50 rounded-lg text-sm">
              <SelectValue placeholder="Sélectionner" />
            </SelectTrigger>
            <SelectContent className="glass rounded-xl">
              {Object.entries(sectors).map(([key, sector]) => (
                <SelectItem key={key} value={key} className="rounded-lg">
                  {(sector as any).name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="room-specialType" className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Type</Label>
          <Select
            value={room.specialType || ''}
            onValueChange={(value) => handleSpecialTypeChange({ target: { value } } as any)}
          >
            <SelectTrigger className="h-9 bg-muted/30 border-border/50 rounded-lg text-sm">
              <SelectValue placeholder="Sélectionner" />
            </SelectTrigger>
            <SelectContent className="glass rounded-xl">
              <SelectItem value="standard" className="rounded-lg">Standard</SelectItem>
              {Object.entries(specialTypes).map(([key, specialType]) => (
                <SelectItem key={key} value={key} className="rounded-lg">
                  {(specialType as any).name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {!isMultiPart && (
            <>
                <div className="space-y-2">
                  <Label htmlFor="room-shape" className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Forme</Label>
                  <Select
                    value={singlePart.shape}
                    onValueChange={(value) => handlePartChange({ target: { name: 'shape', value } } as any)}
                  >
                    <SelectTrigger className="h-9 bg-muted/30 border-border/50 rounded-lg text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="glass rounded-xl">
                      <SelectItem value="rectangle" className="rounded-lg">Rectangle</SelectItem>
                      <SelectItem value="triangle" className="rounded-lg">Triangle</SelectItem>
                      <SelectItem value="semicircle" className="rounded-lg">Demi-cercle</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="room-x" className="text-xs font-medium text-muted-foreground uppercase tracking-wide">X</Label>
                    <Input id="room-x" name="x" type="number" value={Math.round(singlePart.x)} onChange={handleGeometricChange} className="h-9 bg-muted/30 border-border/50 rounded-lg text-sm" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="room-y" className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Y</Label>
                    <Input id="room-y" name="y" type="number" value={Math.round(singlePart.y)} onChange={handleGeometricChange} className="h-9 bg-muted/30 border-border/50 rounded-lg text-sm" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="room-width" className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Largeur</Label>
                    <Input id="room-width" name="width" type="number" value={Math.round(singlePart.width)} onChange={handleGeometricChange} className="h-9 bg-muted/30 border-border/50 rounded-lg text-sm" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="room-height" className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Hauteur</Label>
                    <Input id="room-height" name="height" type="number" value={Math.round(singlePart.height)} onChange={handleGeometricChange} className="h-9 bg-muted/30 border-border/50 rounded-lg text-sm" />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="room-rotation" className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Rotation (°)</Label>
                  <Input
                    id="room-rotation"
                    name="rotation"
                    type="number"
                    min="0"
                    max="360"
                    value={Math.round(singlePart.rotation || 0)}
                    onChange={handleGeometricChange}
                    className="h-9 bg-muted/30 border-border/50 rounded-lg text-sm"
                  />
                </div>
            </>
        )}

        <div className="space-y-3 pt-2">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center">
              <i className="fa-solid fa-door-open text-primary text-xs"></i>
            </div>
            <h4 className="text-xs font-semibold uppercase tracking-wide">Portes</h4>
          </div>
          {room.doors && room.doors.length > 0 && (
            <div className="space-y-2">
              {room.doors.map(door => (
                <div key={door.id} className="p-3 border border-border/30 rounded-xl space-y-3 bg-muted/20">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-2">
                      <Label className="text-xs">Pièce</Label>
                      <Select
                        value={door.partId}
                        onValueChange={(value) => handleDoorChange(door.id, 'partId', value)}
                      >
                        <SelectTrigger className="h-8 bg-background/50 border-border/50 rounded-lg text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="glass rounded-xl">
                          {room.parts.map(p => (
                            <SelectItem key={p.id} value={p.id} className="rounded-lg text-xs">
                              {p.id.substring(0, 8)}...
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label className="text-xs">Sens</Label>
                      <Select
                        value={door.swingDirection}
                        onValueChange={(value) => handleDoorChange(door.id, 'swingDirection', value)}
                      >
                        <SelectTrigger className="h-8 bg-background/50 border-border/50 rounded-lg text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="glass rounded-xl">
                          <SelectItem value="left" className="rounded-lg text-xs">Gauche</SelectItem>
                          <SelectItem value="right" className="rounded-lg text-xs">Droite</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs">Position ({Math.round(door.perimeterOffset * 100)}%)</Label>
                    <Slider
                      value={[door.perimeterOffset]}
                      onValueChange={(value) => handleDoorChange(door.id, 'perimeterOffset', value[0])}
                      min={0}
                      max={1}
                      step={0.01}
                      className="w-full"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 space-y-2">
                      <Label htmlFor={`door-width-${door.id}`} className="text-xs">Largeur</Label>
                      <Input
                        id={`door-width-${door.id}`}
                        type="number"
                        min="5"
                        value={door.width}
                        onChange={(e) => handleDoorChange(door.id, 'width', e.target.value)}
                        className="h-8 bg-background/50 border-border/50 rounded-lg text-xs"
                      />
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDeleteDoor(door.id)}
                      className="mt-5 h-8 w-8 rounded-lg hover:bg-destructive/10 hover:text-destructive"
                    >
                      <i className="fa-solid fa-trash text-xs"></i>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <Button onClick={handleAddDoor} variant="outline" className="w-full h-9 rounded-lg border-dashed hover:bg-primary/5 hover:border-primary/50">
            <i className="fa-solid fa-plus mr-2 text-xs"></i>
            <span className="text-xs">Ajouter une Porte</span>
          </Button>
        </div>
        
        <div className="flex flex-col gap-2 pt-3 border-t border-border/30">
          {isMultiPart && (
            <Button variant="outline" onClick={() => onSplit(room.id)} className="h-9 rounded-lg text-xs">
              <i className="fa-solid fa-scissors mr-2 text-xs"></i>
              Diviser la Salle
            </Button>
          )}
          <Button variant="destructive" onClick={() => onDelete()} className="h-9 rounded-lg text-xs">
            <i className="fa-solid fa-trash mr-2 text-xs"></i>
            Supprimer le Local
          </Button>
        </div>
      </div>
    </div>
  );
};

export default EditPanel;