/**
 * Composant d'édition de corridor - Gestion des propriétés et actions du corridor
 *
 * Fonctionnalités métier :
 * - Affichage de l'identifiant unique du corridor
 * - Actions de modification du corridor (scission, suppression)
 * - Interface utilisateur cohérente avec le système de design
 *
 * Objectif : Permettre aux utilisateurs de consulter et modifier
 * les propriétés des corridors de manière intuitive et sécurisée.
 *
 * @created 2025-01-15
 * @author Équipe Développement
 */

import React from 'react';
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from '../ui/card';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { Label } from '../ui/label';

interface CorridorEditPanelProps {
  corridorId: string;
  onDelete: () => void;
  onSplit: (corridorId: string) => void;
}

const CorridorEditPanel: React.FC<CorridorEditPanelProps> = ({ corridorId, onDelete, onSplit }) => {
  return (
    <Card aria-labelledby="corridor-edit-panel-title">
      <CardHeader>
        <CardTitle id="corridor-edit-panel-title">Édition du Corridor</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="corridor-id">ID du Corridor</Label>
          <Input
            id="corridor-id"
            type="text"
            value={corridorId}
            readOnly
            className="bg-muted cursor-not-allowed"
          />
        </div>
      </CardContent>
      <CardFooter className="flex gap-2 justify-end">
        <Button variant="outline" onClick={() => onSplit(corridorId)}>
          Scinder en deux
        </Button>
        <Button variant="destructive" onClick={onDelete}>
          Supprimer le Corridor
        </Button>
      </CardFooter>
    </Card>
  );
};

export default CorridorEditPanel;
