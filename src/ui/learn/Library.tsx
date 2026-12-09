import './learn.css'
import { useState } from 'react'
import { deleteLearning, failureMessage, type LearningEdits, type LearningSummary, type Progress, PROGRESS, updateLearning } from '../../learn/api'
import { logFailure } from '../logFailure'
import { routeHash } from '../routes'
import { notifyLibraryChanged, useLibrary } from './useLibrary'

type Filter = { status: Progress | 'all'; tag?: string }

// The Library (prototype v2): every saved course and deck, filtered by status and tag (DoD 6).
export function Library() {
  const state = useLibrary()
  const [filter, setFilter] = useState<Filter>({ status: 'all' })
  if (state.status === 'loading') return <p role="status">Loading your Library…</p>
  if (state.status === 'failed') return <p role="alert">Couldn’t read your Library.</p>
  const tags = [...new Set(state.items.flatMap((item) => item.tags))].sort()
  const shown = state.items.filter((item) => (filter.status === 'all' || item.status === filter.status) && (!filter.tag || item.tags.includes(filter.tag)))
  return (
    <section className="box" aria-label="Library">
      <h2>Library <span className="hint">{state.items.length} saved</span></h2>
      <Filters tags={tags} filter={filter} onChange={setFilter} />
      {state.items.length === 0 && <p className="learn-empty">Nothing saved yet. Make a course or battle cards from Ask & Learn.</p>}
      {state.items.length > 0 && shown.length === 0 && <p className="learn-empty">No courses or decks match these filters.</p>}
      <div className="learn-grid">
        {shown.map((item) => (
          <LibraryCard key={item.id} item={item} />
        ))}
      </div>
    </section>
  )
}

function Filters({ tags, filter, onChange }: { tags: string[]; filter: Filter; onChange: (filter: Filter) => void }) {
  return (
    <div className="learn-filters">
      <div className="learn-row" role="group" aria-label="Filter by status">
        <span className="hint">Status</span>
        {(['all', ...PROGRESS] as const).map((status) => (
          <button key={status} type="button" className="learn-pill" aria-pressed={filter.status === status} onClick={() => onChange({ ...filter, status })}>
            {status}
          </button>
        ))}
      </div>
      {tags.length > 0 && (
        <div className="learn-row" role="group" aria-label="Filter by tag">
          <span className="hint">Tags</span>
          {tags.map((tag) => (
            <button key={tag} type="button" className="learn-pill" aria-pressed={filter.tag === tag} onClick={() => onChange({ ...filter, tag: filter.tag === tag ? undefined : tag })}>
              #{tag}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function LibraryCard({ item }: { item: LearningSummary }) {
  const actions = useCardActions(item)
  return (
    <article className="learn-card" aria-label={item.title}>
      <header>
        <span>{item.kind === 'course' ? 'Course' : 'Battle cards'}</span>
        <span className="learn-card-meta">
          <span className="learn-date">{dateOf(item.createdAt)}</span>
          <StatusBadge item={item} />
        </span>
      </header>
      <div className="learn-card-body">
        <b>{item.title}</b>
        {item.state === 'ready' ? <ReadyParts item={item} edit={actions.edit} /> : <span className="learn-row hint"><span className="learn-level">{item.level}</span></span>}
        {item.state === 'failed' && <p role="alert">{failureMessage(item.failure)}</p>}
        {actions.error && <p role="alert">{actions.error}</p>}
        {/* Only a failed one can go: the prototype offered no delete for saved courses. */}
        {item.state === 'failed' && <div className="learn-row"><button type="button" onClick={() => void actions.remove()}>Remove</button></div>}
      </div>
    </article>
  )
}

function ReadyParts({ item, edit }: { item: LearningSummary; edit: (edits: LearningEdits) => Promise<void> }) {
  const percent = item.steps ? Math.round((item.done.length / item.steps) * 100) : 0
  return (
    <>
      <span className="learn-row hint">
        {item.steps} {item.kind === 'course' ? 'lessons' : 'cards'} <span className="learn-level">{item.level}</span>
      </span>
      <progress max={100} value={percent} aria-label="Progress" />
      <Tags tags={item.tags} onChange={(tags) => void edit({ tags })} />
      <div className="learn-row">
        <a className="learn-button primary" href={routeHash({ screen: 'learning', id: item.id })}>{openLabel(item.status)}</a>
        <select aria-label="Status" value={item.status} onChange={(event) => void edit({ status: event.target.value as Progress })}>
          {PROGRESS.map((status) => <option key={status}>{status}</option>)}
        </select>
      </div>
    </>
  )
}

function StatusBadge({ item }: { item: LearningSummary }) {
  if (item.state === 'generating') return <span className="learn-badge learn-badge-generating">generating…</span>
  if (item.state === 'failed') return <span className="learn-badge learn-badge-failed">failed</span>
  return <span className={`learn-badge learn-badge-${item.status.replace(' ', '-')}`}>{item.status}</span>
}

function Tags({ tags, onChange }: { tags: string[]; onChange: (tags: string[]) => void }) {
  const [draft, setDraft] = useState('')
  const add = () => {
    const tag = draft.trim().toLowerCase().replace(/^#/, '')
    if (tag && !tags.includes(tag)) onChange([...tags, tag])
    setDraft('')
  }
  return (
    <div className="learn-row">
      {tags.map((tag) => (
        <span key={tag} className="learn-tag">
          #{tag}
          <button type="button" aria-label={`Remove tag ${tag}`} onClick={() => onChange(tags.filter((other) => other !== tag))}>×</button>
        </span>
      ))}
      <form onSubmit={(event) => (event.preventDefault(), add())}>
        <input type="text" className="learn-tag-input" aria-label="Add tag" placeholder="+ tag" value={draft} onChange={(event) => setDraft(event.target.value)} />
      </form>
    </div>
  )
}

function useCardActions(item: LearningSummary) {
  const [error, setError] = useState<string>()
  const run = async (work: () => Promise<unknown>, failed: string) => {
    setError(undefined)
    try {
      await work()
      notifyLibraryChanged()
    } catch (failure) {
      logFailure(failed, failure)
      setError(failed)
    }
  }
  return {
    error,
    edit: (edits: LearningEdits) => run(() => updateLearning(item.id, edits), 'Couldn’t save that change.'),
    remove: () => run(() => deleteLearning(item.id), 'Couldn’t delete this.'),
  }
}

function openLabel(status: Progress): string {
  if (status === 'completed') return 'Review'
  return status === 'in progress' ? 'Continue' : 'Start'
}

function dateOf(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}
