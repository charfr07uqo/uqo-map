/**
 * Panneau de fusion - Gestion des actions sur la sélection de locaux
 *
 * Fonctionnalités métier :
 * - Affichage du nombre de locaux sélectionnés
 * - Fusion des locaux sélectionnés en un seul élément
 * - Suppression de la sélection courante
 * - Interface utilisateur intuitive pour les opérations groupées
 *
 * Objectif : Permettre aux utilisateurs de gérer efficacement
 * les sélections multiples de locaux dans l'application de cartographie,
 * en offrant des actions de fusion et de suppression sécurisées.
 *
 * @created 2025-01-15
 * @author Équipe Développement
 */

import React from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '../ui/card';
import { Button } from '../ui/button';

interface MergePanelProps {
  count: number;
  onMerge: () => void;
  onDelete: () => void;
}

/**
 * Composant MergePanel - Affiche les actions disponibles pour la sélection de locaux
 * Permet la fusion ou la suppression des éléments sélectionnés
 */
const MergePanel: React.FC<MergePanelProps> = ({ count, onMerge, onDelete }) => {
  return (
    <Card className="w-full max-w-md mx-auto">
      <CardHeader>
        <CardTitle className="text-center">
          Actions sur la Sélection
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-center text-muted-foreground">
          {count} locaux sont sélectionnés.
        </p>
        <div className="flex gap-3 justify-center">
          <Button
            onClick={onMerge}
            className="flex-1"
            size="lg"
          >
            Fusionner
          </Button>
          <Button
            variant="destructive"
            onClick={onDelete}
            className="flex-1"
            size="lg"
          >
            Supprimer la Sélection
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};

export default MergePanel;