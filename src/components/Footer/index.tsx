/**
 * Composant Footer - Affichage du journal d'activité de l'application
 *
 * Fonctionnalités métier :
 * - Affichage du titre du journal d'activité
 * - Liste des logs d'activité avec défilement
 * - Gestion des états vides avec message approprié
 * - Interface responsive et accessible
 *
 * Objectif : Fournir une vue claire et organisée des actions
 * récentes effectuées dans l'application pour faciliter
 * le suivi et le débogage des opérations utilisateur.
 *
 * @created 2025-01-15
 * @author Équipe Développement
 */

import React from 'react'

interface FooterProps {
  logs: string[];
}

/**
 * Composant Footer affichant le journal d'activité
 * Utilise Tailwind CSS pour le styling
 */
const Footer: React.FC<FooterProps> = ({ logs }) => {
  return (
    <footer className="mt-4 pt-4 border-t border-border">
      <h3 className="text-base font-medium text-muted-foreground mb-2">
        Journal d'Activité
      </h3>
      <ul className="list-none font-mono text-xs text-foreground max-h-25 overflow-y-auto bg-muted border border-border rounded-lg p-2 px-4">
        {logs.length > 0 ? (
          logs.map((log, index) => (
            <li key={index} className="py-1 border-b border-border last:border-b-0">
              {log}
            </li>
          ))
        ) : (
          <li className="py-1 border-b border-border last:border-b-0 text-muted-foreground">
            Aucune action récente.
          </li>
        )}
      </ul>
    </footer>
  );
};

export default Footer;