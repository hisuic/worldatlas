import { Check, Shuffle } from 'lucide-react'
import { useState } from 'react'
import { atlasUrl, hasFlag, type Country, type FlaggedCountry } from '../atlas'

const regions = [
  { key: 'all', label: 'All' },
  { key: 'アジア', label: 'Asia' },
  { key: 'ヨーロッパ', label: 'Europe' },
  { key: 'アフリカ', label: 'Africa' },
  { key: '北アメリカ', label: 'North America' },
  { key: '南アメリカ', label: 'South America' },
  { key: 'オセアニア', label: 'Oceania' },
]
const otherRegion = { key: 'その他の地域', label: 'Other' }

type FlagGalleryProps = {
  countries: Country[]
  selectedCode?: string
  onSelect: (country: FlaggedCountry) => void
} & (
  | { mastered: ReadonlySet<string>; onRandom: () => void }
  | { mastered?: never; onRandom?: never }
)

export function FlagGallery({ countries, mastered, selectedCode, onSelect, onRandom }: FlagGalleryProps) {
  const [region, setRegion] = useState('all')
  const flagged = countries.filter(hasFlag)
  const filters = flagged.some((country) => country.region === otherRegion.key) ? [...regions, otherRegion] : regions
  const visible = flagged.filter((country) => region === 'all' || country.region === region)

  return (
    <section className="gallery" id="flag-gallery" aria-labelledby="flags-title">
      <div className="gallery-heading">
        <h2 id="flags-title" tabIndex={-1}>Flags</h2>
        <span className="flag-count">{visible.length} {mastered ? 'places' : 'flags'}</span>
        {onRandom && !selectedCode && (
          <button className="button button-primary gallery-random" type="button" onClick={onRandom}>
            <Shuffle size={15} aria-hidden="true" /> Random flag
          </button>
        )}
      </div>
      <div className="region-filters" role="group" aria-label="Filter by region">
        {filters.map((filter) => (
          <button key={filter.key} type="button" aria-pressed={region === filter.key} onClick={() => setRegion(filter.key)}>
            {filter.label}
          </button>
        ))}
      </div>
      <div className="flag-scroll">
        <ul className="flag-grid">
          {visible.map((country, index) => {
            const completed = mastered?.has(country.code)
            return (
              <li key={country.code}>
                <button
                  type="button"
                  className="flag-tile"
                  aria-label={mastered ? `Flag ${index + 1}${completed ? ' (solved)' : ''}` : country.nameEn}
                  aria-pressed={country.code === selectedCode}
                  title={mastered ? undefined : country.flagLabel ? `${country.nameEn} · ${country.flagLabel}` : country.nameEn}
                  aria-description={mastered ? undefined : country.flagLabel}
                  onClick={() => onSelect(country)}
                >
                  <img className="flag-preview" src={atlasUrl(country.flag)} alt="" loading="lazy" decoding="async" />
                  {completed && <span className="flag-completed"><Check size={12} strokeWidth={3} aria-hidden="true" /></span>}
                </button>
              </li>
            )
          })}
        </ul>
        <footer className="site-footer">
          <a href={atlasUrl('atlas/credits.txt')}>Data sources and licenses</a>
        </footer>
      </div>
    </section>
  )
}
