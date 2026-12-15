import { CircleX, Eye, Map, RotateCw, Trophy } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { hasFlag, isAtlasPlaceCode, loadAtlas, type Atlas, type Country, type FlaggedCountry } from './atlas'
import { listNotedPlaces, subscribeToNoteChanges, type ThemePreference } from './country-notes'
import { ExploreTools } from './components/ExploreTools'
import { FlagGallery } from './components/FlagGallery'
import { OptionsMenu } from './components/OptionsMenu'
import { QuizPanel, type Round } from './components/QuizPanel'
import { ResultDialog } from './components/ResultDialog'
import { WorldMap } from './components/WorldMap'
import { useTheme } from './theme'

const masteredKey = 'worldmap.mastered'
const clearsKey = 'worldmap.clears'
const themeKey = 'worldmap.theme'
const noCountries: Country[] = []
const noNotes: ReadonlySet<string> = new Set()
// A revealed answer is zoomed in, but its surrounding region stays in view.
const revealZoom = 5.6

type QuizProgress = { solved: ReadonlySet<string>; clears: number }

function readMastered(): Set<string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(masteredKey) ?? '[]')
    if (Array.isArray(saved)) {
      return new Set(saved.filter(isAtlasPlaceCode))
    }
  } catch {
    // The quiz also works if the browser blocks storage.
  }
  return new Set()
}

function readClears() {
  try {
    const saved = Number(localStorage.getItem(clearsKey))
    if (Number.isSafeInteger(saved) && saved > 0) return saved
  } catch {
    // Clears are still counted for the current session.
  }
  return 0
}

function readProgress(): QuizProgress {
  return { solved: readMastered(), clears: readClears() }
}

// Solving every quiz country counts as a clear and starts the solved count again.
function addSolved(progress: QuizProgress, codes: Iterable<string>, quizCodes: readonly string[]): QuizProgress {
  const solved = new Set([...progress.solved, ...codes])
  if (quizCodes.length > 0 && quizCodes.every((code) => solved.has(code))) {
    return { solved: new Set(), clears: progress.clears + 1 }
  }
  return solved.size === progress.solved.size ? progress : { ...progress, solved }
}

function readThemePreference(): ThemePreference {
  try {
    const saved = localStorage.getItem(themeKey)
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    // The theme can still be changed for the current session.
  }
  return null
}

function focusElement(id: string, scroll = false) {
  requestAnimationFrame(() => {
    const element = document.getElementById(id)
    element?.focus({ preventScroll: true })
    if (scroll || window.matchMedia('(max-width: 800px)').matches) {
      element?.scrollIntoView({ block: 'start' })
    }
  })
}

function focusMapCountry(code: string) {
  const previousFocus = document.activeElement
  requestAnimationFrame(() => {
    if (document.activeElement !== previousFocus && document.activeElement !== document.body) return
    document.querySelector<SVGGElement>(`[data-country-code="${code}"]`)?.focus({ preventScroll: true })
  })
}

export default function App() {
  const [atlas, setAtlas] = useState<Atlas | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [progress, setProgress] = useState(readProgress)
  const [themePreference, setThemePreference] = useState(readThemePreference)
  const theme = useTheme(themePreference)
  const [mode, setMode] = useState<'quiz' | 'explore'>('explore')
  const [countryFocus, setCountryFocus] = useState<{ code: string }>()
  const [round, setRound] = useState<Round | null>(null)
  const [details, setDetails] = useState<Country | null>(null)
  const [notedCodes, setNotedCodes] = useState(noNotes)

  useEffect(() => {
    const controller = new AbortController()
    loadAtlas(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) {
          const collator = new Intl.Collator('en')
          data.countries.sort((first, second) => collator.compare(first.nameEn, second.nameEn))
          setAtlas(data)
        }
      },
      () => {
        if (!controller.signal.aborted) setLoadFailed(true)
      },
    )
    return () => controller.abort()
  }, [attempt])

  useEffect(() => {
    let active = true
    function refresh() {
      listNotedPlaces().then(
        (codes) => {
          if (active) setNotedCodes(new Set(codes))
        },
        () => {
          // The map still works without note highlights if storage is blocked.
        },
      )
    }

    refresh()
    const unsubscribe = subscribeToNoteChanges(refresh)
    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(masteredKey, JSON.stringify([...progress.solved]))
      localStorage.setItem(clearsKey, String(progress.clears))
    } catch {
      // Storage restrictions do not affect the current session.
    }
  }, [progress])

  useEffect(() => {
    try {
      if (themePreference) localStorage.setItem(themeKey, themePreference)
      else localStorage.removeItem(themeKey)
    } catch {
      // Keep the selected theme available for the current session.
    }
  }, [themePreference])

  const countries = atlas?.countries ?? noCountries
  const quizCountries = useMemo(() => countries.filter((country) => !country.exploreOnly).filter(hasFlag), [countries])
  const quizCodes = useMemo(() => quizCountries.map((country) => country.code), [quizCountries])
  const mastered = progress.solved
  const completedCount = quizCountries.filter((country) => mastered.has(country.code)).length
  const revealFocus = useMemo(
    () => round?.stage === 'revealed' ? { code: round.country.code, maxScale: revealZoom } : undefined,
    [round],
  )
  const exploring = mode === 'explore'

  useEffect(() => {
    // Progress saved before clears were counted can already include every country.
    setProgress((current) => addSolved(current, [], quizCodes))
  }, [quizCodes])

  function applyBackup({ solvedCountries, clears, theme }: {
    solvedCountries: string[]
    clears?: number
    theme?: ThemePreference
  }) {
    // Keep the higher clear count so importing the same backup twice does not add clears.
    setProgress((current) => addSolved(
      clears !== undefined && clears > current.clears ? { ...current, clears } : current,
      solvedCountries,
      quizCodes,
    ))
    if (theme !== undefined) setThemePreference(theme)
  }

  function resetSolved() {
    setProgress((current) => ({ ...current, solved: new Set() }))
  }

  function selectFlag(country: FlaggedCountry) {
    setDetails(null)
    setRound({ stage: 'name', country })
    focusElement('quiz-title')
  }

  function selectRandom() {
    const others = quizCountries.filter((country) => country.code !== round?.country.code)
    const unanswered = others.filter((country) => !mastered.has(country.code))
    const pool = unanswered.length ? unanswered : others
    const country = pool[Math.floor(Math.random() * pool.length)]
    if (country) selectFlag(country)
  }

  function selectName(country: Country) {
    if (round?.stage !== 'name') return

    if (round.country.code === country.code) {
      setRound({ stage: 'map', country: round.country })
      focusElement('map-panel')
    } else {
      setRound({ ...round, wrongName: country.code })
    }
  }

  function selectLocation(code: string) {
    if (exploring) {
      const country = countries.find((entry) => entry.code === code)
      if (country) setDetails(country)
      return
    }
    if (round?.stage !== 'map') return

    if (round.country.code === code) {
      const next = addSolved(progress, [code], quizCodes)
      setProgress(next)
      setRound({
        stage: 'done',
        country: round.country,
        fullClear: next.clears > progress.clears ? next.clears : undefined,
      })
      setDetails(round.country)
    } else {
      setRound({ ...round, wrongCode: code })
    }
  }

  function giveUp() {
    if (round?.stage !== 'name' && round?.stage !== 'map') return

    // A revealed answer does not count as solved, so the country can come up again.
    setRound({ stage: 'revealed', country: round.country, nameSolved: round.stage === 'map' })
    focusElement('map-panel')
  }

  function showFlags() {
    setRound(null)
    focusElement('flags-title', true)
  }

  function focusExploreCountry(country: Country) {
    setCountryFocus({ code: country.code })
    focusMapCountry(country.code)
  }

  function closeResult() {
    setDetails(null)
    if (exploring && details) {
      focusMapCountry(details.code)
    } else {
      focusElement('quiz-title')
    }
  }

  return (
    <>
      <header className="site-header">
        <h1>
          <a className="brand" href={import.meta.env.BASE_URL} aria-label="World Atlas">
            <span className="brand-icon"><Map size={18} strokeWidth={1.8} aria-hidden="true" /></span>
            <span className="brand-name">World Atlas</span>
          </a>
        </h1>
        <div className="mode-switch" role="group" aria-label="Atlas mode">
          <button type="button" aria-pressed={!exploring} onClick={() => setMode('quiz')}>Quiz</button>
          <button type="button" aria-pressed={exploring} onClick={() => setMode('explore')}>Explore</button>
        </div>
        <div className="header-tools">
          {atlas && !exploring && (
            <div className="progress-summary">
              <span><span className="progress-label">Solved </span><strong>{completedCount}</strong> / {quizCountries.length}</span>
              <progress max={quizCountries.length} value={completedCount} aria-label="Countries solved" />
              <span className="clear-count" title={`Times all ${quizCountries.length} countries were solved`}>
                <Trophy size={15} aria-hidden="true" />
                <span><span className="progress-label">Clears </span><strong>{progress.clears}</strong></span>
              </span>
            </div>
          )}
          <OptionsMenu
            theme={theme}
            themePreference={themePreference}
            onThemeChange={setThemePreference}
            solvedCountries={mastered}
            solvedCount={completedCount}
            quizTotal={quizCountries.length}
            clears={progress.clears}
            onImport={applyBackup}
            onResetSolved={resetSolved}
          />
        </div>
      </header>

      <main className={exploring ? 'workspace is-exploring' : atlas ? 'workspace' : 'workspace is-loading'}>
        <section className="panel map-panel" id="map-panel" tabIndex={-1} aria-label="World map">
          {exploring && atlas && (
            <ExploreTools countries={countries} selectedCode={countryFocus?.code} onSelect={focusExploreCountry} />
          )}
          <div className="map-stage">
            {atlas ? (
              <WorldMap
                geography={atlas.geography}
                countries={exploring ? countries : quizCountries}
                interactive={exploring || round?.stage === 'map'}
                showHoverNames={exploring}
                onSelectCountry={selectLocation}
                countryFocus={exploring ? countryFocus : revealFocus}
                solvedCountryCodes={exploring ? undefined : mastered}
                notedCountryCodes={exploring ? notedCodes : undefined}
                incorrectCountryId={!exploring && round?.stage === 'map' ? round.wrongCode : undefined}
                correctCountryId={!exploring && round?.stage === 'done' ? round.country.code : undefined}
              />
            ) : (
              <div className="atlas-loading" role="status">
                {loadFailed ? (
                  <>
                    <p>Could not load the atlas.</p>
                    <button
                      className="button button-secondary"
                      type="button"
                      onClick={() => {
                        setLoadFailed(false)
                        setAttempt((previous) => previous + 1)
                      }}
                    >
                      <RotateCw size={16} aria-hidden="true" /> Try again
                    </button>
                  </>
                ) : <p>Loading map…</p>}
              </div>
            )}
            <div className="map-feedback" role="status">
              {!exploring && round?.stage === 'map' && (
                <span>
                  {round.wrongCode && (
                    <strong className="answer-incorrect"><CircleX size={15} aria-hidden="true" /> Incorrect!</strong>
                  )}
                  <span>Find {round.country.nameEn} on the map.</span>
                </span>
              )}
              {!exploring && round?.stage === 'revealed' && (
                <span>
                  <strong><Eye size={15} aria-hidden="true" /> Answer</strong>
                  <span>{round.country.nameEn}</span>
                </span>
              )}
            </div>
          </div>
        </section>

        {!exploring && round && (
          <QuizPanel
            countries={quizCountries}
            round={round}
            onRandom={selectRandom}
            onName={selectName}
            onFlags={showFlags}
            onGiveUp={giveUp}
            onResult={() => setDetails(round.country)}
          />
        )}

        {!exploring && atlas && (
          <FlagGallery
            countries={quizCountries}
            mastered={mastered}
            selectedCode={round?.country.code}
            onSelect={selectFlag}
            onRandom={selectRandom}
          />
        )}
      </main>

      {atlas && details && (
        <ResultDialog
          country={details}
          geography={atlas.geography}
          showNotes={exploring}
          correct={!exploring && round?.stage === 'done'}
          fullClear={!exploring && round?.stage === 'done' && round.fullClear
            ? { count: round.fullClear, total: quizCountries.length }
            : undefined}
          onClose={closeResult}
          onNext={exploring ? undefined : selectRandom}
        />
      )}
    </>
  )
}
