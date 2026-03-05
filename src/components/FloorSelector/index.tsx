/**
 * Composant FloorSelector - Sélection de l'étage actif sur la carte
 *
 * Fonctionnalités métier :
 * - Affichage des étages disponibles dans un menu déroulant
 * - Sélection de l'étage actuel avec indication visuelle
 * - Navigation fluide entre les étages de la carte interactive
 * - Interface accessible avec support clavier
 *
 * Objectif : Permettre à l'utilisateur de changer rapidement
 * d'étage sur la carte interactive avec une interface
 * intuitive et accessible utilisant les composants shadcn/ui.
 *
 * @created 2025-01-15
 * @author Équipe Développement
 */

import React from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select';

interface FloorInfo {
  name: string;
}

interface FloorSelectorProps {
  floors: Record<string, FloorInfo>;
  floorOrder: string[];
  currentFloor: string;
  onSelectFloor: (floorId: string) => void;
}

const FloorSelector: React.FC<FloorSelectorProps> = ({
  floors,
  floorOrder,
  currentFloor,
  onSelectFloor
}) => {
  return (
    <div className="flex items-center gap-2">
      <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
        <i className="fa-solid fa-layer-group text-primary text-sm"></i>
      </div>
      <Select value={currentFloor} onValueChange={onSelectFloor}>
        <SelectTrigger className="w-[160px] h-9 bg-muted/50 border-border/30 rounded-xl text-sm">
          <SelectValue placeholder="Étage" />
        </SelectTrigger>
        <SelectContent className="glass rounded-xl z-[100]">
          {floorOrder.map((id) => (
            <SelectItem key={id} value={id} className="rounded-lg">
              <div className="flex items-center gap-2">
                <i className="fa-solid fa-building text-xs text-muted-foreground"></i>
                <span className="text-sm">{floors[id]?.name}</span>
              </div>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
};

export default FloorSelector;
