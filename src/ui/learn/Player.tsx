import './learn.css'
import { useCallback, useEffect, useState } from 'react'
import { type Card, type Course, type Deck, type Learning, type LearningEdits, type Lesson, readLearning, updateLearning } from '../../learn/api'
import { logFailure } from '../logFailure'
import { routeHash } from '../routes'
import { Claims, citedSources, SourcesButton, SourcesList } from './Sources'
import { notifyLibraryChanged } from './useLibrary'

type Loaded = { status: 'loading' } | { status: 'missing' } | { status: 'failed' } | { status: 'ready'; item: Learning }

// One course or deck from the Library (prototype v2). Moving on saves the step as done and where
// the user is, so Continue picks up there; the last step marks it completed.
export function Player({ id }: { id: string }) {
  const { loaded, save } = useLearning(id)
  if (loaded.status === 'loading') return <p role="status">Loading…</p>
  if (loaded.status === 'failed') return <p role="alert">Couldn’t open this.</p>
  if (loaded.status === 'missing' || !loaded.item.content) return <p role="alert">This course or deck isn’t in your Library.</p>
  const { item } = loaded
  return (
    <section className="box learn-player" aria-label={item.title}>
      <h2 className="learn-player-head">
        <span>
          {item.title} <span className="learn-level">{item.level}</span>
        </span>
        <span className="learn-row">
          <SourcesButton sources={item.sources} />
          <a className="learn-button" href={routeHash({ screen: 'library' })}>← Library</a>
        </span>
      </h2>
      {item.kind === 'course' ? <CoursePlayer item={item} course={item.content as Course} save={save} /> : <DeckPlayer item={item} deck={item.content as Deck} save={save} />}
    </section>
  )
}

type Save = (edits: LearningEdits) => Promise<void>

function CoursePlayer({ item, course, save }: { item: Learning; course: Course; save: Save }) {
  const at = Math.min(item.position, course.lessons.length - 1)
  const lesson = course.lessons[at]!
  const last = at === course.lessons.length - 1
  const next = () => void save(stepDone(item, at, at + 1, last))
  return (
    <div className="learn-course">
      <ol className="learn-lessons" aria-label="Lessons">
        {course.lessons.map((other, index) => (
          <li key={index}>
            <button type="button" aria-current={index === at ? 'step' : undefined} onClick={() => void save({ position: index })}>
              {item.done.includes(index) ? '✓ ' : ''}{other.title}
            </button>
          </li>
        ))}
      </ol>
      <LessonView key={at} lesson={lesson} index={at} total={course.lessons.length} item={item} last={last} onNext={next} onBack={() => void save({ position: at - 1 })} />
    </div>
  )
}

type LessonProps = { lesson: Lesson; index: number; total: number; item: Learning; last: boolean; onNext: () => void; onBack: () => void }

function LessonView({ lesson, index, total, item, last, onNext, onBack }: LessonProps) {
  const [picked, setPicked] = useState<number>()
  const right = picked === lesson.quiz.answer
  return (
    <div className="learn-lesson">
      <p className="hint">Lesson {index + 1} of {total}</p>
      <h3>{lesson.title}</h3>
      <Claims claims={lesson.body} />
      <SourcesList sources={citedSources(lesson.body, item.sources)} />
      <fieldset className="learn-quiz">
        <legend>Quiz</legend>
        <p>{lesson.quiz.question}</p>
        {lesson.quiz.options.map((option, choice) => (
          <label key={choice}>
            <input type="radio" name="quiz" checked={picked === choice} onChange={() => setPicked(choice)} /> {option}
          </label>
        ))}
        {picked !== undefined && <p role="status" className={right ? 'learn-right' : 'learn-wrong'}>{right ? 'Correct.' : 'Not quite. Try again.'}</p>}
        {right && <SourcesList sources={citedSources([lesson.quiz], item.sources)} />}
      </fieldset>
      <div className="learn-row learn-nav">
        <button type="button" disabled={index === 0} onClick={onBack}>← Previous</button>
        <button type="button" className="primary" disabled={!right} onClick={onNext}>{last ? 'Finish course' : 'Next lesson →'}</button>
      </div>
    </div>
  )
}

function DeckPlayer({ item, deck, save }: { item: Learning; deck: Deck; save: Save }) {
  const at = Math.min(item.position, deck.cards.length - 1)
  const card: Card = deck.cards[at]!
  const last = at === deck.cards.length - 1
  return (
    <div className="learn-deck">
      <p className="hint">Card {at + 1} of {deck.cards.length}</p>
      <article className="learn-scard" aria-label={card.concept}>
        <span className="learn-concept">{card.concept}</span>
        <h3>{card.heading}</h3>
        <Claims claims={card.scenario} />
        <p className="learn-takeaway"><b>Takeaway:</b> {card.takeaway.map((claim) => claim.text).join(' ')}</p>
        <SourcesList sources={citedSources([...card.scenario, ...card.takeaway], item.sources)} />
      </article>
      <div className="learn-row learn-nav">
        <button type="button" disabled={at === 0} onClick={() => void save({ position: at - 1 })}>← Previous</button>
        <button type="button" className="primary" onClick={() => void save(stepDone(item, at, at + 1, last))}>{last ? 'Finish deck' : 'Next card →'}</button>
      </div>
    </div>
  )
}

// Marks a step done and moves on; the last one completes the course or deck and starts it over.
function stepDone(item: Learning, at: number, next: number, last: boolean): LearningEdits {
  const done = [...new Set([...item.done, at])]
  if (last) return { done, status: 'completed', position: 0 }
  return { done, status: 'in progress', position: next }
}

function useLearning(id: string) {
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' })
  const load = useCallback(() => {
    readLearning(id).then(
      (item) => setLoaded(item ? { status: 'ready', item } : { status: 'missing' }),
      (failure: unknown) => {
        logFailure('Could not open a course or deck.', failure)
        setLoaded({ status: 'failed' })
      },
    )
  }, [id])
  useEffect(load, [load])
  const save = async (edits: LearningEdits) => {
    try {
      await updateLearning(id, edits)
      notifyLibraryChanged()
      if (edits.status === 'completed') window.location.hash = routeHash({ screen: 'library' })
      else load()
    } catch (failure) {
      logFailure('Could not save progress.', failure)
      setLoaded({ status: 'failed' })
    }
  }
  return { loaded, save }
}
