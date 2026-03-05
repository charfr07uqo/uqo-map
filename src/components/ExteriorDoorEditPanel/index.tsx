/**
 * Composant d'édition de porte extérieure - Gestion des propriétés et actions de la porte
 *
 * Fonctionnalités métier :
 * - Modification du numéro/nom de la porte extérieure
 * - Affichage des coordonnées de position
 * - Actions de suppression de la porte
 * - Interface utilisateur cohérente avec le système de design
 *
 * Objectif : Permettre aux utilisateurs de consulter et modifier
 * les propriétés des portes extérieures de manière intuitive et sécurisée.
 *
 * @created 2025-01-15
 * @author Équipe Développement
 */

import React from 'react';
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from '../ui/card';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { Label } from '../ui/label';
import type { ExteriorDoor } from '../../types/index.ts';

interface ExteriorDoorEditPanelProps {
  door: ExteriorDoor;
  onUpdate: (updatedDoor: ExteriorDoor) => void;
  onDelete: () => void;
}

const ExteriorDoorEditPanel: React.FC<ExteriorDoorEditPanelProps> = ({ door, onUpdate, onDelete }) => {
  /**
   * Gère les changements du nom de la porte
   * Met à jour l'objet porte avec la nouvelle valeur
   */
  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onUpdate({ ...door, name: e.target.value });
  };

  return (
    <Card aria-labelledby="ext-door-edit-panel-title">
      <CardHeader>
        <CardTitle id="ext-door-edit-panel-title">Édition de la Porte Extérieure</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="ext-door-name">Numéro / Nom</Label>
          <Input
            id="ext-door-name"
            type="text"
            value={door.name}
            onChange={handleNameChange}
            placeholder="Entrez le numéro ou nom de la porte"
          />
        </div>
        <div className="space-y-2">
          <Label>Coordonnées</Label>
          <Input
            type="text"
            value={`X: ${door.position.x.toFixed(2)}, Y: ${door.position.y.toFixed(2)}`}
            readOnly
            className="bg-muted cursor-not-allowed font-mono text-sm"
          />
        </div>
      </CardContent>
      <CardFooter className="flex justify-end">
        <Button variant="destructive" onClick={onDelete}>
          Supprimer la Porte
        </Button>
      </CardFooter>
    </Card>
  );
};

export default ExteriorDoorEditPanel;
