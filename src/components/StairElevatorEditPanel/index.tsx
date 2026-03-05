/**
 * Panneau d'édition des connecteurs verticaux - Gestion des escaliers et ascenseurs
 *
 * Fonctionnalités métier :
 * - Édition du code d'identification des connecteurs verticaux
 * - Gestion des connexions entre étages pour escaliers et ascenseurs
 * - Suppression des connecteurs verticaux
 * - Interface utilisateur intuitive avec validation en temps réel
 *
 * Objectif : Permettre aux utilisateurs de configurer et gérer
 * les éléments de connexion verticale (escaliers, ascenseurs)
 * dans la carte interactive avec une interface moderne et accessible.
 *
 * @created 2025-01-15
 * @author Équipe Développement
 */

import React from 'react';
import type { VerticalConnector, FloorId } from '../../types/index.ts';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { Label } from '../ui/label';
import { Checkbox } from '../ui/checkbox';

interface StairElevatorEditPanelProps {
  connector: VerticalConnector;
  floorConfig: Record<FloorId, { name: string }>;
  floorOrder: FloorId[];
  onUpdate: (updatedConnector: VerticalConnector) => void;
  onDelete: () => void;
}

/**
 * Composant de panneau d'édition pour les connecteurs verticaux
 * Gère l'affichage et la modification des propriétés des escaliers et ascenseurs
 */
const StairElevatorEditPanel: React.FC<StairElevatorEditPanelProps> = ({
  connector,
  floorConfig,
  floorOrder,
  onUpdate,
  onDelete
}) => {
  /**
   * Gère les changements du code du connecteur
   * Met à jour le code d'identification du connecteur vertical
   */
  const handleCodeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onUpdate({ ...connector, code: e.target.value });
  };

  /**
   * Gère les changements de connexion des étages
   * Ajoute ou retire un étage des connexions du connecteur
   */
  const handleFloorConnectionChange = (floorId: FloorId, isChecked: boolean) => {
    const currentFloors = new Set(connector.connectedFloors);
    if (isChecked) {
      currentFloors.add(floorId);
    } else {
      currentFloors.delete(floorId);
    }
    const updatedFloors = Array.from(currentFloors).sort((a, b) => floorOrder.indexOf(a) - floorOrder.indexOf(b));
    onUpdate({ ...connector, connectedFloors: updatedFloors });
  };

  const typeName = connector.type === 'stair' ? 'Escalier' : 'Ascenseur';

  return (
    <Card className="w-full max-w-md mx-auto">
      <CardHeader>
        <CardTitle id="vc-edit-panel-title" className="text-lg font-semibold">
          Édition: {typeName}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-2">
          <Label htmlFor="vc-code" className="text-sm font-medium">
            Code
          </Label>
          <Input
            id="vc-code"
            name="code"
            type="text"
            value={connector.code}
            onChange={handleCodeChange}
            className="w-full"
          />
        </div>

        <div className="space-y-3">
          <Label className="text-sm font-medium">Étages Connectés</Label>
          <div className="space-y-3 p-4 bg-gray-50 rounded-lg border">
            {floorOrder.map(floorId => (
              <div key={floorId} className="flex items-center space-x-3">
                <Checkbox
                  id={`floor-cb-${floorId}`}
                  checked={connector.connectedFloors.includes(floorId)}
                  onCheckedChange={(checked) => handleFloorConnectionChange(floorId, checked as boolean)}
                />
                <Label
                  htmlFor={`floor-cb-${floorId}`}
                  className="text-sm font-normal cursor-pointer flex-1"
                >
                  {floorConfig[floorId].name}
                </Label>
              </div>
            ))}
          </div>
        </div>

        <div className="pt-4 border-t">
          <Button
            variant="destructive"
            onClick={onDelete}
            className="w-full"
          >
            Supprimer l'{typeName}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};

export default StairElevatorEditPanel;
