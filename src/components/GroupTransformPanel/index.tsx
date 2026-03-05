/**
 * Panneau de transformation de groupe - Gestion des transformations collectives d'éléments
 *
 * Fonctionnalités métier :
 * - Déplacement collectif de tous les éléments du plan (offset X/Y)
 * - Mise à l'échelle proportionnelle depuis le centre
 * - Interface utilisateur intuitive avec contrôles visuels
 * - Validation et confirmation des transformations
 *
 * Objectif : Permettre aux utilisateurs d'ajuster rapidement
 * la position et la taille de tous les éléments du plan
 * de manière cohérente et contrôlée.
 *
 * @created 2025-01-15
 * @author Équipe Développement
 */

import React from 'react';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Slider } from '../ui/slider';

interface GroupTransformPanelProps {
  transform: { dx: number, dy: number, scale: number };
  onTransformChange: (transform: { dx: number, dy: number, scale: number }) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

const GroupTransformPanel: React.FC<GroupTransformPanelProps> = ({ transform, onTransformChange, onConfirm, onCancel }) => {
  const { dx, dy, scale } = transform;

  /**
   * Gère les changements de valeur pour les champs de transformation
   * Met à jour l'état avec la nouvelle valeur pour le champ spécifié
   */
  const handleChange = (field: 'dx' | 'dy' | 'scale', value: number) => {
    onTransformChange({ ...transform, [field]: value });
  };

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle>Transformation de Groupe</CardTitle>
        <CardDescription>
          Ajustez la position et la taille de tous les éléments du plan.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* Section Déplacement */}
        <div className="space-y-4">
          <h4 className="text-sm font-semibold text-foreground">Déplacement (Offset)</h4>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="group-dx">Décalage X</Label>
              <Input
                id="group-dx"
                type="number"
                value={dx}
                onChange={(e) => handleChange('dx', parseFloat(e.target.value) || 0)}
                className="w-full"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="group-dy">Décalage Y</Label>
              <Input
                id="group-dy"
                type="number"
                value={dy}
                onChange={(e) => handleChange('dy', parseFloat(e.target.value) || 0)}
                className="w-full"
              />
            </div>
          </div>
        </div>

        {/* Section Mise à l'échelle */}
        <div className="space-y-4">
          <h4 className="text-sm font-semibold text-foreground">Mise à l'échelle (depuis le centre)</h4>
          <div className="space-y-3">
            <Label htmlFor="group-scale">Échelle</Label>
            <div className="flex items-center space-x-4">
              <Slider
                id="group-scale"
                min={0.01}
                max={5}
                step={0.01}
                value={[scale]}
                onValueChange={(value) => handleChange('scale', value[0])}
                className="flex-1"
              />
              <span className="text-sm font-medium min-w-[45px] text-right">
                {Math.round(scale * 100)}%
              </span>
            </div>
          </div>
        </div>
      </CardContent>

      <CardFooter className="flex justify-end space-x-2">
        <Button variant="outline" onClick={onCancel}>
          Annuler
        </Button>
        <Button onClick={onConfirm}>
          Confirmer
        </Button>
      </CardFooter>
    </Card>
  );
};

export default GroupTransformPanel;