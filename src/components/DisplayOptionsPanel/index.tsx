/**
 * Panneau d'options d'affichage - Configuration des paramètres visuels du plan
 *
 * Fonctionnalités métier :
 * - Configuration de la position et dimensions de l'image de fond
 * - Gestion du verrouillage du ratio d'aspect pour maintenir les proportions
 * - Ajustement de l'échelle des données du plan
 * - Actions de groupe pour transformer tous les éléments simultanément
 *
 * Objectif : Permettre à l'utilisateur de personnaliser l'affichage
 * du plan en contrôlant les paramètres visuels et les transformations
 * globales des éléments cartographiques.
 *
 * @created 2025-01-15
 * @author Équipe Développement
 */

import React, { useState, useMemo } from 'react';
import type { LayoutConfig } from '../../types/index.ts';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Label } from '../ui/label';
import { Input } from '../ui/input';

interface DisplayOptionsPanelProps {
  layout: LayoutConfig;
  onUpdate: (updatedLayout: LayoutConfig) => void;
  onSelectAll: () => void;
}

const DisplayOptionsPanel: React.FC<DisplayOptionsPanelProps> = ({ layout, onUpdate, onSelectAll }) => {
  // État pour le verrouillage du ratio d'aspect
  const [isAspectRatioLocked, setIsAspectRatioLocked] = useState(true);

  // Calcul du ratio d'aspect de l'image
  const aspectRatio = useMemo(() => {
    if (!layout.image || !layout.image.height) return 0;
    return layout.image.width / layout.image.height;
  }, [layout.image.width, layout.image.height]);

  /**
   * Gère les changements des paramètres de l'image
   * Met à jour la position et les dimensions avec gestion du ratio d'aspect
   */
  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    const numericValue = parseFloat(value) || 0;

    let newImageConfig = { ...layout.image, [name]: numericValue };

    // Appliquer le verrouillage du ratio d'aspect si activé
    if (isAspectRatioLocked) {
      if (name === 'width' && aspectRatio) {
        newImageConfig.height = numericValue / aspectRatio;
      } else if (name === 'height') {
        if (numericValue !== 0) {
            newImageConfig.width = numericValue * aspectRatio;
        } else {
            newImageConfig.width = 0;
        }
      }
    }

    onUpdate({
      ...layout,
      image: newImageConfig,
    });
  };

  /**
   * Gère les changements de l'échelle des données
   * Met à jour le facteur d'échelle pour tous les éléments du plan
   */
  const handleDataScaleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onUpdate({
      ...layout,
      dataScale: parseFloat(e.target.value) || 1,
    });
  };

  return (
    <div className="w-full space-y-4">
      <div className="flex items-center gap-2 pb-3 border-b border-border/30">
        <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
          <i className="fa-solid fa-sliders text-primary text-sm"></i>
        </div>
        <h3 className="text-sm font-semibold text-foreground">Options d'Affichage</h3>
      </div>

      <div className="space-y-4">
        {/* Section des actions de groupe */}
        <div className="space-y-2">
          <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Actions de Groupe</h4>
          <Button
            onClick={onSelectAll}
            className="w-full justify-center gap-2 h-9 text-xs rounded-lg"
            variant="outline"
          >
            <i className="fa-solid fa-object-group text-xs"></i>
            Transformer tous les éléments
          </Button>
        </div>

        {/* Séparateur */}
        <div className="border-t border-border/30" />

        {/* Section de l'image de fond */}
        <div className="space-y-3">
          <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Image de Fond</h4>

          {/* Position X et Y */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="image-x" className="text-xs">X</Label>
              <Input
                id="image-x"
                name="x"
                type="number"
                value={Math.round(layout.image.x)}
                onChange={handleImageChange}
                className="h-9 bg-muted/30 border-border/50 rounded-lg text-sm"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="image-y" className="text-xs">Y</Label>
              <Input
                id="image-y"
                name="y"
                type="number"
                value={Math.round(layout.image.y)}
                onChange={handleImageChange}
                className="h-9 bg-muted/30 border-border/50 rounded-lg text-sm"
              />
            </div>
          </div>

          {/* Dimensions avec verrouillage du ratio */}
          <div className="flex items-end gap-2">
            <div className="flex-1 space-y-2">
              <Label htmlFor="image-width" className="text-xs">Largeur</Label>
              <Input
                id="image-width"
                name="width"
                type="number"
                value={Math.round(layout.image.width)}
                onChange={handleImageChange}
                className="h-9 bg-muted/30 border-border/50 rounded-lg text-sm"
              />
            </div>

            <Button
              onClick={() => setIsAspectRatioLocked(!isAspectRatioLocked)}
              variant={isAspectRatioLocked ? "default" : "outline"}
              size="icon"
              title={isAspectRatioLocked ? "Dévérouiller le ratio" : "Vérouiller le ratio"}
              aria-pressed={isAspectRatioLocked}
              className="mb-0.5 h-9 w-9 rounded-lg"
            >
              <i className={`fa-solid ${isAspectRatioLocked ? 'fa-lock' : 'fa-lock-open'} text-xs`}></i>
            </Button>

            <div className="flex-1 space-y-2">
              <Label htmlFor="image-height" className="text-xs">Hauteur</Label>
              <Input
                id="image-height"
                name="height"
                type="number"
                value={Math.round(layout.image.height)}
                onChange={handleImageChange}
                className="h-9 bg-muted/30 border-border/50 rounded-lg text-sm"
              />
            </div>
          </div>
        </div>

        {/* Séparateur */}
        <div className="border-t border-border/30" />

        {/* Section des données du plan */}
        <div className="space-y-2">
          <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Données du Plan</h4>
          <div className="space-y-2">
            <Label htmlFor="data-scale" className="text-xs">Échelle des données</Label>
            <Input
              id="data-scale"
              name="dataScale"
              type="number"
              step="0.05"
              value={layout.dataScale}
              onChange={handleDataScaleChange}
              className="h-9 bg-muted/30 border-border/50 rounded-lg text-sm"
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export default DisplayOptionsPanel;