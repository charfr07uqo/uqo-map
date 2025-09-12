import React, { useState, useEffect, useRef } from 'react';
import type { SearchableItem } from '../../types/index.ts';
import './SearchBar.css';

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

  useEffect(() => {
    if (searchTerm.trim().length > 0 && !isDisabled) {
        setSuggestions(rawSuggestions.slice(0, 10));
    } else {
        setSuggestions([]);
    }
  }, [searchTerm, rawSuggestions, isDisabled]);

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

  const handleSuggestionClick = (displayName: string) => {
    setSearchTerm(displayName);
    setIsFocused(false);
  };
  
  const showSuggestions = isFocused && suggestions.length > 0;

  return (
    <div className={`search-container ${isDisabled ? 'disabled' : ''}`} ref={containerRef}>
      <input
        type="text"
        className="search-input"
        placeholder="Entrez un code ou un nom de local (ex: B-0224, Cafétéria)"
        value={searchTerm}
        onChange={(e) => setSearchTerm(e.target.value)}
        onFocus={() => setIsFocused(true)}
        aria-label="Nom du local ou de la porte"
        disabled={isDisabled}
        autoComplete="off"
      />
      {showSuggestions && (
        <ul className="autocomplete-suggestions">
          {suggestions.map(item => (
            <li 
              key={item.id} 
              className="suggestion-item"
              onMouseDown={() => handleSuggestionClick(item.displayName)}
            >
              {item.displayName}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default SearchBar;