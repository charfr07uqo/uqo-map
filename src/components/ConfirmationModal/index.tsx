/**
 * Composant de modale de confirmation - Gestion des actions de confirmation utilisateur
 *
 * Fonctionnalités métier :
 * - Affichage d'une modale de confirmation avec titre et message personnalisés
 * - Gestion des actions de confirmation et d'annulation
 * - Interface accessible avec navigation clavier et fermeture par clic extérieur
 * - Support des textes personnalisés pour les boutons
 *
 * Objectif : Fournir une interface standardisée pour les confirmations
 * d'actions importantes, améliorant l'expérience utilisateur et
 * réduisant les erreurs d'action involontaire.
 *
 * @created 2025-01-15
 * @author Équipe Développement
 */

import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { Button } from '../ui/button';

interface ConfirmationModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
  confirmText?: string;
  cancelText?: string;
}

const ConfirmationModal: React.FC<ConfirmationModalProps> = ({
  isOpen,
  title,
  message,
  onConfirm,
  onCancel,
  confirmText = 'Confirmer',
  cancelText = 'Annuler',
}) => {
  return (
    <Dialog open={isOpen} onOpenChange={onCancel}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{message}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>
            {cancelText}
          </Button>
          <Button variant="destructive" onClick={onConfirm}>
            {confirmText}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ConfirmationModal;