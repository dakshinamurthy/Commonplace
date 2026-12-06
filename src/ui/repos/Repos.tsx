import './repos.css'
import { useState } from 'react'
import type { RepoAnswer } from '../../repos/answer'
import { askRepo, indexFailedMessage, megabytes, type Repo, refreshRepo, unfollowRepo } from '../../repos/api'
import { Icon } from '../Icon'
import { logFailure } from '../logFailure'
import { RepoAnswerView } from './RepoAnswerView'
import { notifyReposChanged, useRepos } from './useRepos'

// The Repos tab (prototype v5): one card per followed repo, with Refresh, Unfollow and a question
// box. Answers live on the card only; the spike saves none (decision, 2026-12-05).
export function Repos() {
  const state = useRepos()
  if (state.status === 'loading') return <p role="status">Loading repos…</p>
  if (state.status === 'failed') return <p role="alert">{state.message}</p>
  if (state.repos.length === 0) return <p className="empty">No repos yet. Follow a public GitHub repo from + New › Repo.</p>
  return (
    <section className="repos" aria-label="Repos">
      {state.repos.map((repo) => (
        <RepoCard key={repo.id} repo={repo} />
      ))}
    </section>
  )
}

export function RepoCard({ repo }: { repo: Repo }) {
  const { busy, error, refresh, unfollow } = useRepoActions(repo)
  return (
    <article className="recipe-card repo-card" aria-label={repo.id}>
      <header className="recipe-card-head">
        <div>
          <h2 className="repo-name">{repo.id}</h2>
          <p className="hint">{busy === 'refresh' ? 'Pulling…' : cardHint(repo)}</p>
        </div>
        <div className="recipe-card-actions">
          <button type="button" disabled={busy !== undefined} onClick={() => void refresh()}>
            <Icon name="refresh" /> Refresh
          </button>
          <button type="button" disabled={busy !== undefined} onClick={() => void unfollow()}>
            Unfollow
          </button>
        </div>
      </header>
      {error && <p role="alert">{error}</p>}
      {repo.status === 'failed' && <p role="alert">{indexFailedMessage(repo.error)}</p>}
      <AskBox repo={repo} />
    </article>
  )
}

function useRepoActions(repo: Repo) {
  const [busy, setBusy] = useState<'refresh' | 'unfollow'>()
  const [error, setError] = useState<string>()
  const act = async (kind: 'refresh' | 'unfollow', work: () => Promise<unknown>, failed: string) => {
    setBusy(kind)
    setError(undefined)
    try {
      await work()
      notifyReposChanged()
    } catch (failure) {
      logFailure(failed, failure)
      setError(failure instanceof Error ? failure.message : failed)
    } finally {
      setBusy(undefined)
    }
  }
  return {
    busy,
    error,
    refresh: () => act('refresh', () => refreshRepo(repo.id), "Couldn't refresh this repo."),
    unfollow: () => act('unfollow', () => unfollowRepo(repo.id), "Couldn't unfollow this repo."),
  }
}

function AskBox({ repo }: { repo: Repo }) {
  const [question, setQuestion] = useState('')
  const { asking, asked, error, ask } = useAsk(repo)
  const id = `ask-${repo.id.replace('/', '-')}`
  return (
    <div className="repo-ask">
      <div className="field">
        <label htmlFor={id}>Ask this repo</label>
        <textarea id={id} value={question} placeholder="How does this repo handle retries?" onChange={(event) => setQuestion(event.target.value)} />
      </div>
      <button type="button" className="primary" disabled={asking || !question.trim() || repo.status !== 'ready'} onClick={() => void ask(question.trim())}>
        {askLabel(repo, asking)}
      </button>
      <p className="hint">Claude reads only this repo's files. Answers are not saved.</p>
      {error && <p role="alert">{error}</p>}
      {asked && <RepoAnswerView question={asked.question} answer={asked.answer} />}
    </div>
  )
}

function useAsk(repo: Repo) {
  const [asking, setAsking] = useState(false)
  const [asked, setAsked] = useState<{ question: string; answer: RepoAnswer }>()
  const [error, setError] = useState<string>()
  const ask = async (question: string) => {
    setAsking(true)
    setError(undefined)
    setAsked(undefined)
    try {
      setAsked({ question, answer: await askRepo(repo.id, question) })
    } catch (failure) {
      logFailure('A repo question failed.', failure)
      setError(failure instanceof Error ? failure.message : "Couldn't get an answer.")
    } finally {
      setAsking(false)
    }
  }
  return { asking, asked, error, ask }
}

function cardHint(repo: Repo): string {
  if (repo.status === 'indexing') return 'Indexing…'
  const pulled = `Pulled ${pulledAgo(repo.pulledAt)} · ${megabytes(repo.sizeBytes)}`
  return repo.status === 'ready' ? `${pulled} · ${repo.chunks} chunks` : pulled
}

// A disabled Ask says why in its own name (E2E-009).
function askLabel(repo: Repo, asking: boolean): string {
  if (asking) return 'Claude is reading the repo…'
  if (repo.status === 'indexing') return 'Ask (after indexing)'
  return repo.status === 'failed' ? 'Ask (after Refresh)' : 'Ask'
}

function pulledAgo(iso: string): string {
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60000)
  if (!Number.isFinite(minutes) || minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`
}
