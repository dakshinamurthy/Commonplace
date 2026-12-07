import './learn.css'
import { useState } from 'react'
import { type AskResult, askCollection, type Kind, type Level, LEVELS, startLearning } from '../../learn/api'
import { logFailure } from '../logFailure'
import { routeHash } from '../routes'
import { SelectField } from '../SelectField'
import { Claims, SourcesList } from './Sources'
import { notifyLibraryChanged } from './useLibrary'

const NO_RESULTS = 'No results found'
const LEVEL_OPTIONS = LEVELS.map((level) => ({ value: level, label: level }))

// The Ask & Learn tab (prototype v2, layout A): ask a question of the whole collection, then turn
// the answer's topic into a course or deck; or name a topic straight away.
export function AskLearn() {
  const [level, setLevel] = useState<Level>('beginner')
  const learn = useStartLearning()
  return (
    <div className="learn-page">
      <AskCard onLearn={(kind, topic) => void learn.start(kind, topic, level)} />
      <LearnCard level={level} onLevel={setLevel} onLearn={(kind, topic) => void learn.start(kind, topic, level)} />
      {learn.message && (
        <p role="status" className="learn-status">
          {learn.message} <a href={routeHash({ screen: 'library' })}>Open the Library</a>
        </p>
      )}
    </div>
  )
}

function AskCard({ onLearn }: { onLearn: (kind: Kind, topic: string) => void }) {
  const [question, setQuestion] = useState('')
  const { asking, asked, error, ask } = useAsk()
  return (
    <section className="box" aria-label="Ask your collection">
      <h2>Ask your collection</h2>
      <form className="learn-row" onSubmit={(event) => (event.preventDefault(), question.trim() && void ask(question.trim()))}>
        <input type="text" aria-label="Question" placeholder="Ask anything about your notes…" value={question} onChange={(event) => setQuestion(event.target.value)} />
        <button type="submit" className="primary" disabled={asking || !question.trim()}>
          {asking ? 'Reading your notes…' : 'Ask'}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {asked && <AskAnswer question={asked.question} result={asked.result} onLearn={onLearn} />}
    </section>
  )
}

function AskAnswer({ question, result, onLearn }: { question: string; result: AskResult; onLearn: (kind: Kind, topic: string) => void }) {
  if (result.kind === 'no-match')
    return (
      <div className="learn-empty" role="status">
        <b>{NO_RESULTS}</b>
        <span>Nothing in your collection answers “{question}”.</span>
      </div>
    )
  return (
    <div className="learn-answer">
      <h3>Answer</h3>
      <Claims claims={result.sentences} />
      <SourcesList sources={result.sources} />
      <div className="learn-row learn-actions">
        <span>Learn this:</span>
        <button type="button" onClick={() => onLearn('course', question)}>Make a micro course</button>
        <button type="button" onClick={() => onLearn('deck', question)}>Make battle cards</button>
      </div>
    </div>
  )
}

function LearnCard({ level, onLevel, onLearn }: { level: Level; onLevel: (level: Level) => void; onLearn: (kind: Kind, topic: string) => void }) {
  const [topic, setTopic] = useState('')
  const [kind, setKind] = useState<Kind>('course')
  return (
    <section className="box" aria-label="Learn a topic">
      <h2>Learn a topic</h2>
      <form className="learn-form" onSubmit={(event) => (event.preventDefault(), topic.trim() && onLearn(kind, topic.trim()))}>
        <input type="text" aria-label="Topic" placeholder="Topic, e.g. negotiation" value={topic} onChange={(event) => setTopic(event.target.value)} />
        <div className="learn-seg" role="group" aria-label="Format">
          <button type="button" aria-pressed={kind === 'course'} onClick={() => setKind('course')}>Micro course · 3–5 lessons + quizzes</button>
          <button type="button" aria-pressed={kind === 'deck'} onClick={() => setKind('deck')}>Battle cards · one concept each, as scenarios</button>
        </div>
        <SelectField label="Level" value={level} options={LEVEL_OPTIONS} onChange={(value) => onLevel(value as Level)} />
        <div className="learn-row">
          <button type="submit" className="primary" disabled={!topic.trim()}>Generate</button>
          <span className="hint">Runs in the background and is saved to your Library. You can leave this page.</span>
        </div>
      </form>
    </section>
  )
}

function useAsk() {
  const [asking, setAsking] = useState(false)
  const [asked, setAsked] = useState<{ question: string; result: AskResult }>()
  const [error, setError] = useState<string>()
  const ask = async (question: string) => {
    setAsking(true)
    setError(undefined)
    setAsked(undefined)
    try {
      setAsked({ question, result: await askCollection(question) })
    } catch (failure) {
      logFailure('A question to the collection failed.', failure)
      setError('Couldn’t get an answer. Try again.')
    } finally {
      setAsking(false)
    }
  }
  return { asking, asked, error, ask }
}

function useStartLearning() {
  const [message, setMessage] = useState<string>()
  const start = async (kind: Kind, topic: string, level: Level) => {
    const what = kind === 'course' ? 'micro course' : 'battle cards'
    try {
      const started = await startLearning(kind, topic, level)
      if ('kind' in started && started.kind === 'no-match') return setMessage(`${NO_RESULTS} for “${topic}”. Nothing was generated.`)
      setMessage(`Generating your ${what} on “${topic}”.`)
      notifyLibraryChanged()
    } catch (failure) {
      logFailure('Starting a course or deck failed.', failure)
      setMessage(`Couldn’t start the ${what}. Try again.`)
    }
  }
  return { message, start }
}
