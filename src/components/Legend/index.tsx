/**
 * Composant de légende - Affichage des secteurs et icônes spéciales
 *
 * Fonctionnalités métier :
 * - Affichage des secteurs avec leurs couleurs respectives
 * - Présentation des types spéciaux avec leurs icônes
 * - Interface positionnée en bas à gauche de la carte
 * - Design responsive avec fond semi-transparent
 *
 * Objectif : Fournir une référence visuelle pour identifier
 * les différents secteurs et types de pièces sur la carte,
 * améliorant la compréhension et la navigation utilisateur.
 *
 * @created 2025-10-09
 * @author Équipe Développement
 */

import React from 'react';
import type { SectorInfo, SpecialTypeInfo } from '../../types/index.ts';

interface LegendProps {
  sectors: SectorInfo;
  specialTypes: SpecialTypeInfo;
}

/**
 * Composant Legend - Affiche la légende des secteurs et icônes
 * Positionné en bas à gauche avec un fond semi-transparent
 */
const Legend: React.FC<LegendProps> = ({ sectors, specialTypes }) => {
  return (
    <div className="absolute bottom-4 left-4 z-10 glass rounded-2xl shadow-2xl overflow-hidden animate-fade-in max-w-sm">
      {/* Section des secteurs */}
      <div className="px-4 py-3 border-b border-border/30">
        <h2 className="text-[10px] font-bold mb-2.5 text-muted-foreground uppercase tracking-widest flex items-center gap-2">
          <i className="fa-solid fa-palette text-primary"></i>
          Secteurs
        </h2>
        <div className="grid grid-cols-3 gap-2">
          {Object.entries(sectors).map(([key, sector]) => {
            const { name, color } = sector as { name: string; color: string };
            return (
              <div key={key} className="flex items-center gap-2 text-xs group">
                <div
                  className="w-3 h-3 rounded-md shadow-sm transition-transform group-hover:scale-110"
                  style={{ backgroundColor: color }}
                ></div>
                <span className="text-foreground/90 text-[11px]">{name}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Section des icônes spéciales */}
      <div className="px-4 py-3">
        <h2 className="text-[10px] font-bold mb-2.5 text-muted-foreground uppercase tracking-widest flex items-center gap-2">
          <i className="fa-solid fa-icons text-primary"></i>
          Types spéciaux
        </h2>
        <div className="grid grid-cols-2 gap-2">
          {Object.entries(specialTypes).map(([key, specialType]) => {
            const { name, icon } = specialType as { name: string; icon: string; unicode: string };
            return (
              <div key={key} className="flex items-center gap-2 text-xs group">
                <div className="w-6 h-6 rounded-lg bg-primary/10 flex items-center justify-center transition-all group-hover:bg-primary/20 group-hover:scale-110">
                  <i className={`text-sm text-primary ${icon}`}></i>
                </div>
                <span className="text-foreground/90 text-[11px]">{name}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default Legend;