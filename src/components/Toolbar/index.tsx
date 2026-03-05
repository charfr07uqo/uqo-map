/**
 * Composant Toolbar - Barre d'outils de l'application de cartographie
 *
 * Fonctionnalités métier :
 * - Sélection d'outils pour l'interaction avec la carte (point de départ, sélection, dessin de corridors)
 * - Ajout d'éléments via glisser-déposer (rectangles, portes extérieures, escaliers, ascenseurs)
 * - Gestion des états actifs et désactivés selon le mode d'édition
 * - Interface utilisateur intuitive avec icônes et info-bulles
 *
 * Objectif : Fournir une interface de contrôle centralisée permettant
 * aux utilisateurs de naviguer et modifier la carte de manière efficace
 * et ergonomique, en adaptant les outils disponibles selon le contexte
 * d'édition.
 *
 * @created 2025-01-15
 * @author Équipe Développement
 */

import React from 'react';
import { Button } from '../ui/button';
import type { RoomPart, ActiveTool, VerticalConnectorType } from '../../types/index.ts';

interface ToolbarProps {
  activeTool: ActiveTool;
  onToolSelect: (tool: ActiveTool) => void;
  isEditMode: boolean;
}

const Toolbar: React.FC<ToolbarProps> = ({ activeTool, onToolSelect, isEditMode }) => {
  /**
   * Gère le début du glisser-déposer pour les éléments de forme
   * Définit le type de forme dans les données de transfert
   */
  const handleDragStart = (e: React.DragEvent, shape: RoomPart['shape'] | VerticalConnectorType) => {
    e.dataTransfer.setData('shapeType', shape);
    onToolSelect('select'); // Revenir à l'outil de sélection après le dépôt
  };

  return (
    <aside
      className="absolute top-4 left-4 z-20 glass rounded-2xl shadow-2xl flex flex-col p-1.5 animate-fade-in"
      aria-label="Barre d'outils"
    >
      {/* Section point de départ */}
      <div className="flex flex-col gap-1">
        <Button
          variant={activeTool === 'set-start-point' ? 'default' : 'ghost'}
          size="icon"
          className="h-11 w-11 rounded-xl transition-all hover:scale-105"
          onClick={() => !isEditMode && onToolSelect('set-start-point')}
          disabled={isEditMode}
          title="Définir le point de départ"
        >
          <i className="fa-solid fa-location-dot text-base"></i>
        </Button>
      </div>

      {isEditMode && (
        <>
          {/* Séparateur */}
          <div className="w-full h-px bg-gradient-to-r from-transparent via-border to-transparent my-2"></div>

          {/* Section outils de base */}
          <div className="flex flex-col gap-1">
            <Button
              variant={activeTool === 'select' ? 'default' : 'ghost'}
              size="icon"
              className="h-11 w-11 rounded-xl transition-all hover:scale-105"
              onClick={() => onToolSelect('select')}
              title="Sélection (S)"
            >
              <i className="fa-solid fa-arrow-pointer text-base"></i>
            </Button>
            <Button
              variant={activeTool === 'draw-corridor' ? 'default' : 'ghost'}
              size="icon"
              className="h-11 w-11 rounded-xl transition-all hover:scale-105"
              onClick={() => onToolSelect('draw-corridor')}
              title="Dessiner corridor (C)"
            >
              <i className="fa-solid fa-route text-base"></i>
            </Button>
          </div>

          {/* Séparateur */}
          <div className="w-full h-px bg-gradient-to-r from-transparent via-border to-transparent my-2"></div>

          {/* Section éléments à glisser */}
          <div className="flex flex-col gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="h-11 w-11 rounded-xl cursor-grab active:cursor-grabbing transition-all hover:scale-105 hover:bg-primary/10"
              draggable="true"
              onDragStart={(e) => handleDragStart(e, 'rectangle')}
              title="Ajouter rectangle"
            >
              <i className="fa-solid fa-square text-base"></i>
            </Button>
            <Button
              variant={activeTool === 'add-exterior-door' ? 'default' : 'ghost'}
              size="icon"
              className="h-11 w-11 rounded-xl transition-all hover:scale-105"
              onClick={() => onToolSelect('add-exterior-door')}
              title="Porte extérieure"
            >
              <i className="fa-solid fa-door-open text-base"></i>
            </Button>
          </div>

          {/* Séparateur */}
          <div className="w-full h-px bg-gradient-to-r from-transparent via-border to-transparent my-2"></div>

          {/* Section connecteurs verticaux */}
          <div className="flex flex-col gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="h-11 w-11 rounded-xl cursor-grab active:cursor-grabbing transition-all hover:scale-105 hover:bg-primary/10"
              draggable="true"
              onDragStart={(e) => handleDragStart(e, 'stair')}
              title="Ajouter escalier"
            >
              <i className="fa-solid fa-stairs text-base"></i>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-11 w-11 rounded-xl cursor-grab active:cursor-grabbing transition-all hover:scale-105 hover:bg-primary/10"
              draggable="true"
              onDragStart={(e) => handleDragStart(e, 'elevator')}
              title="Ajouter ascenseur"
            >
              <i className="fa-solid fa-elevator text-base"></i>
            </Button>
          </div>
        </>
      )}
    </aside>
  );
};

export default Toolbar;