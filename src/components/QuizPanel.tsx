import { Check, CircleCheck, CircleX, Eye, Flag, Search } from 'lucide-react'
import { useState } from 'react'
import { atlasUrl, searchCountries, type FlaggedCountry } from '../atlas'

export type Round =
  | { stage: 'name'; country: FlaggedCountry; feedback?: { code: string; reason: 'incorrect' | 'solved' } }
  | { stage: 'map'; country: FlaggedCountry; wrongCode?: string }
  // fullClear is the new clear count when this answer solved the last country.
  | { stage: 'done'; country: FlaggedCountry; fullClear?: number }
  | { stage: 'revealed'; country: FlaggedCountry; nameSolved: boolean }

type QuizPanelProps = {
  countries: FlaggedCountry[]
  round: Round
  onRandom: () => void
  onName: (country: FlaggedCountry) => void
  onFlags: () => void
  onGiveUp: () => void
  onResult: () => void
}

function NameChoices({
  countries,
  wrongName,
  onName,
}: {
  countries: FlaggedCountry[]
  wrongName?: string
  onName: (country: FlaggedCountry) => void
}) {
  const [query, setQuery] = useState('')
  const choices = searchCountries(countries, query)

  return (
    <>
      <label className="name-search">
        <Search size={16} aria-hidden="true" />
        <input
          type="search"
          aria-label="Search places"
          placeholder="Search places"
          value={query}
          onChange={({ target }) => setQuery(target.value)}
        />
      </label>
      <ul className="name-choices" aria-label="Places">
        {choices.map((country) => (
          <li key={country.code}>
            <button
              type="button"
              className={country.code === wrongName ? 'wrong-choice' : undefined}
              onClick={() => onName(country)}
            >
              {country.nameEn}
            </button>
          </li>
        ))}
        {choices.length === 0 && <li className="empty-choices">No places found.</li>}
      </ul>
    </>
  )
}

export function QuizPanel({ countries, round, onRandom, onName, onFlags, onGiveUp, onResult }: QuizPanelProps) {
  const nameDone = round.stage === 'map' || round.stage === 'done' || (round.stage === 'revealed' && round.nameSolved)
  const finished = round.stage === 'done' || round.stage === 'revealed'
  const sharedFlag = countries.some((country) => country.code !== round.country.code && country.flag === round.country.flag)
  const nameFeedback = round.stage === 'name' ? round.feedback : undefined

  return (
    <section className="panel quiz-panel" aria-labelledby="quiz-title">
      <header className="panel-header">
        <h2 id="quiz-title" tabIndex={-1}><Flag size={18} aria-hidden="true" />Quiz</h2>
        <button className="text-button change-flag" type="button" onClick={onFlags}>Choose another flag</button>
      </header>
      <ol className="quiz-steps" aria-label="Quiz steps">
        <li className={nameDone ? 'step-complete' : round.stage === 'name' ? 'step-active' : ''} aria-current={round.stage === 'name' ? 'step' : undefined}>
          <span>{nameDone ? <Check size={13} strokeWidth={3} aria-hidden="true" /> : '1'}</span>
          Name the place
        </li>
        <li className={round.stage === 'map' ? 'step-active' : round.stage === 'done' ? 'step-complete' : ''} aria-current={round.stage === 'map' ? 'step' : undefined}>
          <span>{round.stage === 'done' ? <Check size={13} strokeWidth={3} aria-hidden="true" /> : '2'}</span>
          Find it on the map
        </li>
      </ol>
      <div className="quiz-round">
        <div className="round-prompt">
          <div className="round-flag">
            <img src={atlasUrl(round.country.flag)} alt="" />
          </div>
          {round.stage === 'name' ? (
            <div>
              <h3>Which place uses this flag?</h3>
              {sharedFlag && <p>Choose an unsolved place that uses this flag.</p>}
            </div>
          ) : (
            <div>
              {round.stage === 'revealed' ? (
                <p className="answer-status">
                  <Eye size={16} aria-hidden="true" /> Answer
                </p>
              ) : (
                <p className="answer-status answer-correct" role="status">
                  <CircleCheck size={16} aria-hidden="true" /> Correct!
                </p>
              )}
              <h3>{round.country.nameEn}</h3>
            </div>
          )}
        </div>
        {round.stage === 'name' && (
          <>
            <NameChoices
              key={round.country.code}
              countries={countries}
              wrongName={nameFeedback?.reason === 'incorrect' ? nameFeedback.code : undefined}
              onName={onName}
            />
            <div className={nameFeedback?.reason === 'incorrect' ? 'name-feedback answer-incorrect' : 'name-feedback'} role="status">
              {nameFeedback?.reason === 'incorrect' && <><CircleX size={15} aria-hidden="true" /> Incorrect!</>}
              {nameFeedback?.reason === 'solved' && 'Already solved. Choose another place that uses this flag.'}
            </div>
          </>
        )}
        <div className="quiz-actions">
          {finished ? (
            <>
              <button className="button button-secondary" type="button" onClick={onResult}>View details</button>
              <button className="button button-primary" type="button" onClick={onRandom}>Next question</button>
            </>
          ) : (
            <button className="button button-secondary" type="button" onClick={onGiveUp}>Give up</button>
          )}
        </div>
      </div>
    </section>
  )
}
