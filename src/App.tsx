import { CircleX, Eye, Map, RotateCw, Trophy } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { hasFlag, loadAtlas, type Atlas, type Country, type FlaggedCountry } from './atlas'
import { browserNotes, exportAppBackup, importAppBackup } from './country-notes'
import { ExploreTools } from './components/ExploreTools'
import { FlagGallery } from './components/FlagGallery'
import { OptionsMenu } from './components/OptionsMenu'
import { QuizPanel, type Round } from './components/QuizPanel'
import { ResultDialog } from './components/ResultDialog'
import { WorldMap } from './components/WorldMap'
import { addSolved, mergeBackupSettings, readBrowserSettings, saveBrowserSettings, settingsForBackup } from './study-settings'
import { useTheme } from './theme'

const noCountries: Country[] = []
const noNotes: ReadonlySet<string> = new Set()
// A revealed answer is zoomed in, but its surrounding region stays in view.
const revealZoom = 5.6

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
  const [progress, setProgress] = useState(readBrowserSettings)
  const theme = useTheme(progress.theme)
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
      browserNotes.listNotedPlaces().then(
        (codes) => {
          if (active) setNotedCodes(new Set(codes))
        },
        () => {
          // The map still works without note highlights if storage is blocked.
        },
      )
    }

    refresh()
    const unsubscribe = browserNotes.subscribeToNoteChanges(refresh)
    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    saveBrowserSettings(progress)
  }, [progress])

  const countries = atlas?.countries ?? noCountries
  const quizCountries = useMemo(() => countries.filter(hasFlag), [countries])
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

  async function importBackup(file: File) {
    const backup = await importAppBackup(file)
    setProgress((current) => mergeBackupSettings(current, backup, quizCodes))
    return backup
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

  function selectName(country: FlaggedCountry) {
    if (round?.stage !== 'name') return

    if (round.country.flag === country.flag) {
      setRound({ stage: 'map', country })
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
              <progress max={quizCountries.length} value={completedCount} aria-label="Places solved" />
              <span className="clear-count" title={`Times all ${quizCountries.length} places were solved`}>
                <Trophy size={15} aria-hidden="true" />
                <span><span className="progress-label">Clears </span><strong>{progress.clears}</strong></span>
              </span>
            </div>
          )}
          <OptionsMenu
            theme={theme}
            onThemeChange={(theme) => setProgress((current) => ({ ...current, theme }))}
            solvedCount={completedCount}
            quizTotal={quizCountries.length}
            clears={progress.clears}
            onExport={() => exportAppBackup(settingsForBackup(progress))}
            onImport={importBackup}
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
          noteStore={browserNotes}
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
