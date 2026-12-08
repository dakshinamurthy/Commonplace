import { fetchLocal } from '../net/fetchLocal'
import { isRepoAnswer, type RepoAnswer } from './answer'

// Calls to the local repos helper (server/repos). Like recipes, it exists only where Commonplace runs
// on this computer; anywhere else every call fails with HELPER_MISSING.
export const HELPER_MISSING = 'Repos need Commonplace running on this computer, with git and Claude Code installed.'

export type RepoStatus = 'indexing' | 'ready' | 'failed'
const STATUSES: unknown[] = ['indexing', 'ready', 'failed']

export interface Repo {
  id: string // owner/name
  pulledAt: string
  sizeBytes: number
  status: RepoStatus // Ask works only when ready (design D-8)
  chunks: number
  error: string | null // why indexing failed
}

// What a failed index means, in the words the card shows (technical-design API contracts).
const INDEX_FAILED: Record<string, string> = {
  'fts-unavailable': "Search isn't available: Commonplace couldn't load DuckDB's full-text search. Connect to the internet and press Refresh.",
  interrupted: 'Indexing stopped. Press Refresh.',
}

export function indexFailedMessage(error: string | null): string {
  return INDEX_FAILED[error ?? ''] ?? "Couldn't index this repo. Press Refresh to try again."
}

// What the helper's refusals mean, in the words the follow dialog and the card show.
const FOLLOW_REFUSED: Record<string, string> = {
  name: 'Enter owner/name, like octo-labs/httpkit, or a github.com URL.',
  already: 'You already follow this repo.',
  'not-found': 'Not found, or private. Only public repos can be followed.',
  offline: "Couldn't reach GitHub. Check your connection and try again.",
  'too-many-files': 'This repo has over 100,000 files, over the limit. Not followed.',
  'git-old': 'Commonplace needs git 2.45.1 or newer. Update git, then restart Commonplace.',
}

// What a refused question, refresh or list means (T-005's Ask outcomes; design D-10, D-16).
const ASK_REFUSED: Record<string, string> = {
  'no-match': 'Nothing in this repo matches those words. Try other words.',
  'not-ready': "This repo isn't ready yet. Ask once indexing is done.",
  busy: 'A question to this repo is already going.',
  claude: "Claude Code couldn't answer this. Try again, or ask it another way.",
  indexing: 'Still indexing.',
  'index-busy': 'Repos are open in another Commonplace.',
}

export async function listRepos(): Promise<Repo[]> {
  const value = await answered(await fetchLocal('/api/repos'))
  if (!Array.isArray(value)) throw new Error('The repos helper answered in the wrong shape.')
  return value.filter(isRepo)
}

export async function followRepo(repo: string): Promise<Repo> {
  return readRepo(await send('/api/repos', { repo }))
}

export async function refreshRepo(id: string): Promise<Repo> {
  return readRepo(await send(`/api/repos/${id}/refresh`, {}))
}

export async function unfollowRepo(id: string): Promise<void> {
  await answered(await send(`/api/repos/${id}`, {}, 'DELETE'))
}

// Delete all data (review #1): the helper closes the index and removes every copy. Where there is
// no helper there is nothing on disk to remove.
export async function deleteAllRepos(): Promise<void> {
  try {
    await answered(await send('/api/repos', {}, 'DELETE'))
  } catch (failure) {
    if (!(failure instanceof Error && failure.message === HELPER_MISSING)) throw failure
  }
}

export async function askRepo(id: string, question: string): Promise<RepoAnswer> {
  const value = await answered(await send(`/api/repos/${id}/ask`, { question }))
  if (!isRepoAnswer(value)) throw new Error('The repos helper answered in the wrong shape.')
  return value
}

async function readRepo(response: Response): Promise<Repo> {
  const value = await answered(response)
  if (!isRepo(value)) throw new Error('The repos helper answered in the wrong shape.')
  return value
}

async function refusal(response: Response): Promise<string> {
  const { error, sizeBytes } = (await response.json().catch(() => ({}))) as { error?: string; sizeBytes?: number }
  if (error === 'too-big') return `This repo is ${megabytes(sizeBytes ?? 0)}, over the 200 MB limit. Not followed.`
  return FOLLOW_REFUSED[error ?? ''] ?? ASK_REFUSED[error ?? ''] ?? `The repos helper answered ${response.status}.`
}

export function megabytes(bytes: number): string {
  const mb = bytes / (1024 * 1024)
  return mb < 1 ? 'under 1 MB' : `${Math.round(mb)} MB`
}

function send(path: string, body: object, method = 'POST'): Promise<Response> {
  return fetchLocal(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
}

// A 404 that isn't the helper's own JSON means there's no helper (a static host, the demo). Any
// other refusal is one of the helper's fixed codes, said in words.
async function answered(response: Response): Promise<unknown> {
  if (response.status === 404 && !response.headers.get('Content-Type')?.includes('json')) throw new Error(HELPER_MISSING)
  if (!response.ok) throw new Error(await refusal(response))
  return response.json()
}

function isRepo(value: unknown): value is Repo {
  if (typeof value !== 'object' || value === null) return false
  const repo = value as Record<string, unknown>
  const named = typeof repo.id === 'string' && typeof repo.pulledAt === 'string' && typeof repo.sizeBytes === 'number'
  return named && STATUSES.includes(repo.status) && typeof repo.chunks === 'number' && (repo.error === null || typeof repo.error === 'string')
}
