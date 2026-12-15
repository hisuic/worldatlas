import { Check, MapPin, MessageCircle, Shuffle, Trophy, X } from 'lucide-react'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { atlasUrl, type AtlasGeography, type City, type Country } from '../atlas'
import type { NoteStore } from '../country-notes'
import type { NotesCloseState } from './CountryNotes'
import { CountryMap } from './WorldMap'

const CountryNotes = lazy(async () => ({ default: (await import('./CountryNotes')).CountryNotes }))

type ResultDialogProps = {
  country: Country
  geography: AtlasGeography
  onClose: () => void
  onNext?: () => void
  correct?: boolean
  fullClear?: { count: number; total: number }
  showNotes?: boolean
  noteStore: NoteStore
}

function CityName({ city }: { city: City }) {
  return (
    <span className="city-name">
      {city.nameEn}{city.nameLocal && <> (<bdi>{city.nameLocal}</bdi>)</>}
    </span>
  )
}

export function ResultDialog({
  country,
  geography,
  onClose,
  onNext,
  correct = false,
  fullClear,
  showNotes = false,
  noteStore,
}: ResultDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [notesCloseState, setNotesCloseState] = useState<NotesCloseState>('idle')
  const { capital, cities, greeting, languageEn, languageTag } = country
  const capitalLabel = country.capitalLabelEn ?? 'Capital'
  const placesHeading = capital ? (cities.length ? 'Capital and major cities' : capitalLabel) : 'Places'
  const hasPlaces = Boolean(capital || cities.length)
  const savingNotes = showNotes && notesCloseState === 'saving'

  useEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
  }, [])

  function requestClose() {
    if (savingNotes) return
    if (showNotes && notesCloseState === 'dirty' && !window.confirm('Discard unsaved changes?')) return
    onClose()
  }

  return (
    <dialog
      ref={dialog}
      className={`result-dialog${showNotes ? ' result-dialog--notes' : ''}`}
      aria-labelledby="result-title"
      onCancel={(event) => {
        event.preventDefault()
        requestClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) requestClose()
      }}
    >
      <article className="result-card">
        <header className="result-header">
          {country.flag && (
            <div className="result-flag"><img src={atlasUrl(country.flag)} alt={country.flagLabel ?? `Flag of ${country.nameEn}`} /></div>
          )}
          <div>
            {correct && <p className="result-success answer-correct"><Check size={14} strokeWidth={3} aria-hidden="true" /> Correct!</p>}
            {fullClear && (
              <p className="result-clear">
                <Trophy size={14} aria-hidden="true" /> All {fullClear.total} places solved! Clears: {fullClear.count}
              </p>
            )}
            <h2 id="result-title">{country.nameEn}</h2>
          </div>
          <button
            type="button"
            className="icon-button close-result"
            aria-label="Close country details"
            disabled={savingNotes}
            onClick={requestClose}
          >
            <X size={22} aria-hidden="true" />
          </button>
        </header>
        <div className="result-layout">
          <div
            className="result-body"
            role={showNotes ? 'region' : undefined}
            aria-label={showNotes ? 'Country information' : undefined}
            tabIndex={showNotes ? 0 : undefined}
          >
            <div className="result-map"><CountryMap country={country} geography={geography} /></div>
            {(greeting || hasPlaces) && (
              <div className="result-facts">
                {greeting && (
                  <section className="greeting" aria-labelledby="greeting-title">
                    <h3 id="greeting-title"><MessageCircle size={16} aria-hidden="true" /> {languageEn ? `Greeting in ${languageEn}` : 'Greeting'}</h3>
                    <p lang={languageTag} dir="auto">{greeting}</p>
                  </section>
                )}
                {hasPlaces && (
                  <section className="result-cities" aria-labelledby="cities-title">
                    <h3 id="cities-title"><MapPin size={16} aria-hidden="true" /> {placesHeading}</h3>
                    <ul>
                      {capital && (
                        <li><span className="city-dot capital-dot" /><CityName city={capital} /><span className="capital-label">{capitalLabel}</span></li>
                      )}
                      {cities.map((city) => <li key={city.name}><span className="city-dot" /><CityName city={city} /></li>)}
                    </ul>
                    {capital && country.capitalNoteEn && <p className="capital-note">{country.capitalNoteEn}</p>}
                  </section>
                )}
              </div>
            )}
          </div>
          {showNotes && (
            <div className="result-notes">
              <Suspense fallback={<p className="result-notes-loading" role="status">Loading notes…</p>}>
                <CountryNotes key={country.code} countryCode={country.code} store={noteStore} onCloseStateChange={setNotesCloseState} />
              </Suspense>
            </div>
          )}
        </div>
        <footer className="result-footer">
          <button type="button" className="button button-secondary" disabled={savingNotes} onClick={requestClose}>Close</button>
          {onNext && (
            <button type="button" className="button button-primary" onClick={onNext}><Shuffle size={17} aria-hidden="true" /> Next question</button>
          )}
        </footer>
      </article>
    </dialog>
  )
}
