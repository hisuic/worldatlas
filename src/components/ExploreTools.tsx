import { Flag, Search } from 'lucide-react'
import { useEffect, useId, useState, type KeyboardEvent } from 'react'
import { normalizeCountryName, searchCountries, type Country } from '../atlas'
import { FlagGallery } from './FlagGallery'

type ExploreToolsProps = {
  countries: Country[]
  selectedCode?: string
  onSelect: (country: Country) => void
}

export function ExploreTools({ countries, selectedCode, onSelect }: ExploreToolsProps) {
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [flagsOpen, setFlagsOpen] = useState(false)
  const listId = useId()
  const flagsId = useId()
  const searchTerm = normalizeCountryName(query.trim())
  const resultsOpen = searchOpen && searchTerm.length > 0
  const matches = searchTerm ? searchCountries(countries, query) : []
  const activeCountry = resultsOpen ? matches[activeIndex] : undefined
  const activeId = activeCountry ? `${listId}-${activeCountry.code}` : undefined

  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' })
  }, [activeId])

  function selectCountry(country: Country) {
    setQuery(country.nameEn)
    setSearchOpen(false)
    setActiveIndex(-1)
    onSelect(country)
  }

  function handleSearchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape' && resultsOpen) {
      event.preventDefault()
      setSearchOpen(false)
      setActiveIndex(-1)
      return
    }
    if (!matches.length) return

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setSearchOpen(true)
      const direction = event.key === 'ArrowDown' ? 1 : -1
      setActiveIndex((index) => {
        if (index < 0) return direction > 0 ? 0 : matches.length - 1
        return (index + direction + matches.length) % matches.length
      })
    } else if (event.key === 'Enter' && resultsOpen) {
      event.preventDefault()
      selectCountry(activeCountry ?? matches[0])
    }
  }

  return (
    <div className="explore-tools">
      <div className="explore-toolbar">
        <div className="explore-search">
          <label className="name-search explore-search-field">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              role="combobox"
              aria-label="Find a place"
              aria-autocomplete="list"
              aria-expanded={resultsOpen}
              aria-controls={resultsOpen ? listId : undefined}
              aria-activedescendant={activeId}
              autoComplete="off"
              placeholder="Find a place"
              value={query}
              onFocus={(event) => {
                setSearchOpen(true)
                setActiveIndex(-1)
                event.currentTarget.select()
              }}
              onBlur={() => setSearchOpen(false)}
              onChange={(event) => {
                setQuery(event.target.value)
                setSearchOpen(true)
                setActiveIndex(-1)
              }}
              onKeyDown={handleSearchKey}
            />
          </label>
          {resultsOpen && (
            <div className="explore-results">
              <ul id={listId} role="listbox" aria-label="Places">
                {matches.map((country, index) => (
                  <li
                    id={`${listId}-${country.code}`}
                    key={country.code}
                    role="option"
                    aria-selected={activeIndex === index}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => selectCountry(country)}
                  >
                    {country.nameEn}
                  </li>
                ))}
              </ul>
              {matches.length === 0 && <p className="empty-choices" role="status">No places found.</p>}
            </div>
          )}
        </div>
        <button
          className="button button-secondary explore-flags-toggle"
          type="button"
          aria-expanded={flagsOpen}
          aria-controls={flagsId}
          onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true })
            setSearchOpen(false)
            setFlagsOpen((open) => !open)
          }}
        >
          <Flag size={16} aria-hidden="true" /> Flags
        </button>
      </div>
      <div className="explore-flags" id={flagsId} hidden={!flagsOpen}>
        {flagsOpen && <FlagGallery countries={countries} selectedCode={selectedCode} onSelect={selectCountry} />}
      </div>
    </div>
  )
}
