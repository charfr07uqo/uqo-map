/**
 * Barre de recherche - Recherche interactive de locaux et portes
 *
 * Fonctionnalités métier :
 * - Recherche en temps réel par code ou nom de local/porte
 * - Suggestions automatiques avec autocomplétion
 * - Interface accessible avec labels et gestion du focus
 * - Gestion des états désactivé et suggestions vides
 * - Fermeture automatique des suggestions lors de clic extérieur
 *
 * Objectif : Permettre aux utilisateurs de trouver rapidement
 * les locaux et portes dans le plan en utilisant une recherche
 * intuitive avec suggestions contextuelles.
 *
 * @created 2025-01-15
 * @author Équipe Développement
 */

import React, { useState, useEffect, useRef } from 'react';
import { Input } from '../ui/input';
import type { SearchableItem } from '../../types/index.ts';

interface SearchBarProps {
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  isDisabled: boolean;
  suggestions: SearchableItem[];
}

const SearchBar: React.FC<SearchBarProps> = ({ searchTerm, setSearchTerm, isDisabled, suggestions: rawSuggestions }) => {
  const [suggestions, setSuggestions] = useState<SearchableItem[]>([]);
  const [isFocused, setIsFocused] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  /**
   * Met à jour les suggestions en fonction du terme de recherche
   * Limite à 10 suggestions pour des performances optimales
   */
  useEffect(() => {
    if (searchTerm.trim().length > 0 && !isDisabled) {
        setSuggestions(rawSuggestions.slice(0, 10));
    } else {
        setSuggestions([]);
    }
  }, [searchTerm, rawSuggestions, isDisabled]);

  /**
   * Gère la fermeture des suggestions lors d'un clic extérieur
   * Améliore l'expérience utilisateur en évitant les interactions parasites
   */
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsFocused(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  /**
   * Gère la sélection d'une suggestion
   * Met à jour le terme de recherche et ferme les suggestions
   */
  const handleSuggestionClick = (displayName: string) => {
    setSearchTerm(displayName);
    setIsFocused(false);
  };

  const showSuggestions = isFocused && suggestions.length > 0;

  return (
    <div
      className={`relative flex w-full max-w-md transition-opacity ${isDisabled ? 'opacity-50 pointer-events-none' : ''}`}
      ref={containerRef}
    >
      <div className="relative w-full">
        <div className="absolute left-3 top-1/2 -translate-y-1/2 flex items-center gap-2">
          <i className="fa-solid fa-search text-muted-foreground/70 text-xs"></i>
        </div>
        <Input
          type="text"
          placeholder="Rechercher un local..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          onFocus={() => setIsFocused(true)}
          aria-label="Nom du local ou de la porte"
          disabled={isDisabled}
          autoComplete="off"
          className="pl-9 h-9 bg-muted/50 border-border/30 rounded-xl text-sm placeholder:text-foreground/40 focus:bg-card/80 focus:border-primary/50 transition-all"
        />
        {searchTerm && (
          <button
            onClick={() => setSearchTerm('')}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground/50 hover:text-foreground transition-colors"
          >
            <i className="fa-solid fa-times text-xs"></i>
          </button>
        )}
      </div>
      {showSuggestions && (
        <ul className="absolute top-full left-0 right-0 z-50 mt-2 max-h-64 overflow-y-auto glass rounded-xl shadow-2xl animate-slide-down">
          {suggestions.map((item, index) => (
            <li
              key={item.id}
              className={`cursor-pointer px-4 py-2.5 hover:bg-primary/10 transition-all text-sm ${
                index !== suggestions.length - 1 ? 'border-b border-border/30' : ''
              }`}
              onMouseDown={() => handleSuggestionClick(item.displayName)}
            >
              <div className="flex items-center gap-3">
                <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                  <i className="fa-solid fa-door-closed text-primary text-xs"></i>
                </div>
                <span className="text-foreground/90">{item.displayName}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default SearchBar;