/**
 * Champ de recherche avec liste de résultats, utilisable au clavier
 * (flèches, Entrée, Échap) comme au toucher.
 */
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { useApp } from '../state/AppContext.tsx'
import { searchPlaces, type Place } from '../utils/search.ts'
import { Icon } from './Icon.tsx'
import { PlaceSummary } from './PlaceRow.tsx'

interface SearchBoxProps {
  label: string
  onSelect: (place: Place) => void
  onCancel?: () => void
  onFocus?: () => void
  autoFocus?: boolean
  /** Contenu montré tant que rien n'est tapé. */
  children?: ReactNode
  filter?: (place: Place) => boolean
}

export function ResultList({ query, results, active = -1, listId, onSelect }: { query: string; results: Place[]; active?: number; listId?: string; onSelect: (place: Place) => void }) {
  const { t } = useApp()
  const list = useRef<HTMLUListElement>(null)
  useEffect(() => {
    // accolades requises : scrollIntoView renvoie une promesse dans les navigateurs récents
    void list.current?.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [active])
  if (!results.length)
    return (
      <div className="empty">
        <p>
          {t.noResult} « {query.trim()} ».
        </p>
        <p>{t.noResultHint}</p>
      </div>
    )
  return (
    <ul className="results" role="listbox" id={listId} ref={list}>
      {results.map((place, i) => (
        <li key={place.id} role="option" id={`${listId}-${i}`} aria-selected={i === active} className="place-row" onClick={() => onSelect(place)}>
          <PlaceSummary place={place} />
        </li>
      ))}
    </ul>
  )
}

export function SearchBox({ label, onSelect, onCancel, onFocus, autoFocus = false, children, filter }: SearchBoxProps) {
  const { index, t } = useApp()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const listId = useId()
  const results = useMemo(() => {
    const found = searchPlaces(index, query)
    return filter ? found.filter(filter) : found
  }, [index, query, filter])
  const open = query.trim() !== ''

  useEffect(() => {
    if (autoFocus) input.current?.focus({ preventScroll: true })
  }, [autoFocus])

  const choose = (place: Place) => {
    setQuery('')
    input.current?.blur()
    onSelect(place)
  }

  return (
    <div className="search">
      <div className="search__field">
        <Icon name="search" />
        <input
          ref={input}
          type="text"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          role="combobox"
          aria-label={label}
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open && results.length ? `${listId}-${active}` : undefined}
          placeholder={label}
          value={query}
          onFocus={onFocus}
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(0)
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') setActive((i) => Math.min(i + 1, results.length - 1))
            else if (event.key === 'ArrowUp') setActive((i) => Math.max(i - 1, 0))
            else if (event.key === 'Enter' && open && results[active]) choose(results[active])
            else if (event.key === 'Escape') {
              if (query) setQuery('')
              else onCancel?.()
            } else return
            event.preventDefault()
          }}
        />
        {(query || onCancel) && (
          <button
            type="button"
            className="icon-button"
            aria-label={query ? t.clear : t.close}
            onClick={() => {
              if (query) {
                setQuery('')
                input.current?.focus()
              } else onCancel?.()
            }}
          >
            <Icon name="close" size={18} />
          </button>
        )}
      </div>
      <p className="visually-hidden" role="status">
        {open && t.results(results.length)}
      </p>
      {open ? <ResultList query={query} results={results} active={active} listId={listId} onSelect={choose} /> : children}
    </div>
  )
}
