/**
 * Composant d'édition de point de jonction - Gestion des points d'ancrage sur la carte
 *
 * Fonctionnalités métier :
 * - Affichage des coordonnées du point de jonction sélectionné
 * - Suppression du point et des corridors associés
 * - Interface utilisateur cohérente avec le système de design
 *
 * Objectif : Permettre à l'utilisateur de visualiser et gérer
 * les points de jonction sur la carte de manière intuitive
 * et sécurisée avec confirmation de suppression.
 *
 * @created 2025-01-15
 * @author Équipe Développement
 */

import React from 'react';
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from '../ui/card';
import { Button } from '../ui/button';
import { Label } from '../ui/label';
import type { Point } from '../../types/index.ts';

interface AnchorEditPanelProps {
  point: Point;
  onDelete: () => void;
}

/**
 * Composant d'édition de point de jonction
 * Affiche les coordonnées et permet la suppression du point
 */
const AnchorEditPanel: React.FC<AnchorEditPanelProps> = ({ point, onDelete }) => {
  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle className="text-lg">
          Édition du Point de Jonction
        </CardTitle>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="coordinates">Coordonnées</Label>
          <div
            id="coordinates"
            className="font-mono bg-muted p-3 rounded-md text-sm text-center text-muted-foreground"
          >
            X: {point.x.toFixed(2)}, Y: {point.y.toFixed(2)}
          </div>
        </div>
      </CardContent>

      <CardFooter>
        <Button
          variant="destructive"
          onClick={onDelete}
          className="w-full"
        >
          Supprimer le Point et Corridors Associés
        </Button>
      </CardFooter>
    </Card>
  );
};

export default AnchorEditPanel;
