/**
 * Panneau de recherche de chemin - Interface de définition du point de départ
 *
 * Fonctionnalités métier :
 * - Affichage des instructions pour la recherche de chemin
 * - Bouton d'action pour définir le point de départ sur la carte
 * - Interface utilisateur intuitive pour guider l'utilisateur
 *
 * Objectif : Permettre aux utilisateurs de définir facilement
 * leur point de départ avant de rechercher un chemin sur la carte,
 * en fournissant une interface claire et accessible.
 *
 * @created 2025-01-15
 * @author Équipe Développement
 */

import React from 'react';
import { Card, CardContent } from '../ui/card';
import { Button } from '../ui/button';

interface PathPanelProps {
  onSetStartPoint: () => void;
}

/**
 * Composant PathPanel - Affiche le panneau de recherche de chemin
 * Gère l'affichage des instructions et du bouton de définition du départ
 */
const PathPanel: React.FC<PathPanelProps> = ({ onSetStartPoint }) => {
  return (
    <Card className="absolute top-full left-0 w-full max-w-md mt-2 p-4 bg-slate-50 border border-slate-200 rounded-lg shadow-md flex justify-between items-center gap-4 animate-in slide-in-from-top-2 duration-300 z-10">
      <CardContent className="p-0 flex-1">
        <p className="text-sm text-slate-700 m-0">
          Pour trouver un chemin, veuillez d'abord définir votre point de départ.
        </p>
      </CardContent>
      <div className="flex gap-2">
        <Button
          variant="outline"
          onClick={onSetStartPoint}
          className="px-3 py-2 text-sm font-medium"
        >
          Définir le départ
        </Button>
      </div>
    </Card>
  );
};

export default PathPanel;
