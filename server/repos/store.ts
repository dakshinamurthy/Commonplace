import { randomUUID } from 'node:crypto'
import { lstat, mkdir, readdir, rename, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { type RepoName, repoId } from '../../src/repos/repoName.ts'
import { type Git, GitError } from './git.ts'
import type { IndexDb, RepoView } from './indexDb.ts'
import { indexRepo } from './indexer.ts'

// Followed repos are shallow clones under <home>/repos/<owner>/<name> (issue #33), listed from the
// `repo` table of the chunk index (design D-15); the clone folder is the copy that gets indexed.
export type { RepoView }

export type FollowProblem = 'already' | 'not-found' | 'too-big' | 'offline'

export class FollowRefused extends Error {
  readonly problem: FollowProblem
  readonly sizeBytes: number

  constructor(problem: FollowProblem, sizeBytes = 0) {
    super(problem)
    this.problem = problem
    this.sizeBytes = sizeBytes
  }
}

export const MAX_BYTES = 200 * 1024 * 1024 // spike decision, 2026-12-05

// Security F-8: no hook runs and no symlink is checked out, on clone and on every later fetch and reset.
const SAFE_CHECKOUT = ['-c', 'core.symlinks=false', '-c', 'core.hooksPath=/dev/null']

export class RepoStore {
  private root: string
  private git: Git
  private db: IndexDb
  private now: () => Date
  private jobs = new Map<string, Promise<void>>() // index jobs by repo id

  constructor(home: string, git: Git, db: IndexDb, now: () => Date = () => new Date()) {
    this.root = join(home, 'repos')
    this.git = git
    this.db = db
    this.now = now
  }

  folder(repo: RepoName): string {
    return join(this.root, repo.owner, repo.name)
  }

  list(): Promise<RepoView[]> {
    return this.db.list()
  }

  view(repo: RepoName): Promise<RepoView | undefined> {
    return this.db.get(repoId(repo))
  }

  // Settles when the repo's latest index job has (tests and the eval harness wait on it).
  indexed(repo: RepoName): Promise<void> {
    return this.jobs.get(repoId(repo)) ?? Promise.resolve()
  }

  // A depth-1 clone into a scratch folder beside the others, moved into place only once it is
  // known to be under the size limit, so a half-made or oversized clone is never listed. It answers
  // as soon as the copy is in place; indexing goes on in the background (design D-8).
  async follow(repo: RepoName): Promise<RepoView> {
    if (await this.view(repo)) throw new FollowRefused('already')
    const scratch = join(this.root, `.incoming-${randomUUID()}`)
    await mkdir(this.root, { recursive: true })
    try {
      await this.cloned(repo, scratch)
      const sizeBytes = await checkedSize(scratch)
      await rm(this.folder(repo), { recursive: true, force: true })
      await mkdir(dirname(this.folder(repo)), { recursive: true })
      await rename(scratch, this.folder(repo))
      return await this.startIndexing(repo, sizeBytes)
    } finally {
      await rm(scratch, { recursive: true, force: true })
    }
  }

  // Refresh (the only way a clone changes, spike decision): fetch the default branch's newest
  // commit, make the files match it, and index it again.
  async refresh(repo: RepoName): Promise<RepoView | undefined> {
    if (!(await this.view(repo))) return undefined
    const folder = this.folder(repo)
    await this.git([...SAFE_CHECKOUT, '-C', folder, 'fetch', '--depth', '1', '--no-tags', 'origin', 'HEAD']).catch(offlineOr)
    await this.git([...SAFE_CHECKOUT, '-C', folder, 'reset', '--hard', 'FETCH_HEAD'])
    return this.startIndexing(repo, await checkedSize(folder))
  }

  async unfollow(repo: RepoName): Promise<boolean> {
    if (!(await this.view(repo))) return false
    await this.db.remove(repoId(repo))
    await rm(this.folder(repo), { recursive: true, force: true })
    return true
  }

  // The only path to the indexer (TC-SEC-AI-004): follow and Refresh, never a question.
  private async startIndexing(repo: RepoName, sizeBytes: number): Promise<RepoView> {
    const id = repoId(repo)
    await this.db.claim(id, this.now(), sizeBytes)
    const job = indexRepo(this.db, id, this.folder(repo)).catch((error: unknown) => {
      console.error('Could not record a failed index.', error instanceof Error ? error.name : '')
    })
    this.jobs.set(id, job)
    return (await this.view(repo)) ?? Promise.reject(new Error('the repo row vanished'))
  }

  // core.symlinks=false checks symlinks out as small text files, so no file in the clone points
  // outside it; no hooks run, and only the default branch's last commit comes.
  private async cloned(repo: RepoName, into: string): Promise<void> {
    const url = `https://github.com/${repo.owner}/${repo.name}.git`
    const args = ['clone', '--depth', '1', '--single-branch', '--no-tags', ...SAFE_CHECKOUT, url, into]
    await this.git(args).catch(offlineOr)
  }
}

// Git's own words decide between "no such public repo" and "couldn't reach GitHub".
function offlineOr(error: unknown): never {
  if (!(error instanceof GitError)) throw error
  if (/could not resolve host|unable to access|timed out|network/i.test(error.printed) && !/\b(403|404)\b/.test(error.printed)) throw new FollowRefused('offline')
  throw new FollowRefused('not-found')
}

async function checkedSize(folder: string): Promise<number> {
  const sizeBytes = await folderSize(folder)
  if (sizeBytes > MAX_BYTES) throw new FollowRefused('too-big', sizeBytes)
  return sizeBytes
}

// Adds up file sizes without following links, and stops counting once past the limit.
async function folderSize(folder: string): Promise<number> {
  let total = 0
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name)
    if (entry.isDirectory()) total += await folderSize(path)
    else total += (await lstat(path)).size
    if (total > MAX_BYTES) return total
  }
  return total
}
