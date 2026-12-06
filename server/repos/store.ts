import { randomUUID } from 'node:crypto'
import { mkdir, rename, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { type RepoName, repoId } from '../../src/repos/repoName.ts'
import { type Git, GitError, GitTooOld } from './git.ts'
import type { IndexDb, Job, RepoView } from './indexDb.ts'
import { indexRepo } from './indexer.ts'
import { Limit } from './limit.ts'
import { privateFolder } from './privateFiles.ts'
import { MAX_BYTES, MAX_FILES, type Usage, watched } from './sizeWatch.ts'

// Followed repos are shallow clones under <home>/repos/<owner>/<name> (issue #33), listed from the
// `repo` table of the chunk index (design D-15); the clone folder is the copy that gets indexed.
export type { RepoView }
export { MAX_BYTES, MAX_FILES }

export type FollowProblem = 'already' | 'not-found' | 'too-big' | 'too-many-files' | 'offline' | 'indexing' | 'git-old'

export class FollowRefused extends Error {
  readonly problem: FollowProblem
  readonly sizeBytes: number

  constructor(problem: FollowProblem, sizeBytes = 0) {
    super(problem)
    this.problem = problem
    this.sizeBytes = sizeBytes
  }
}

// Security F-8: no hook runs and no symlink is checked out, on clone and on every later fetch and reset.
const SAFE_CHECKOUT = ['-c', 'core.symlinks=false', '-c', 'core.hooksPath=/dev/null']

// A claimed job: Unfollow and shutdown abort it and wait for `done`, which settles once its git
// work and its indexing have both ended.
interface Running extends Job {
  controller: AbortController
  done: Promise<void>
  finish: () => void
}

export class RepoStore {
  // Security F-5: one index job at a time, and two clones, fetches or claude runs at once in all.
  readonly runs = new Limit(2)
  private readonly indexing = new Limit(1)
  private root: string
  private git: Git
  private db: IndexDb
  private now: () => Date
  private jobs = new Map<string, Running>() // by repo id, the latest claim

  constructor(home: string, git: Git, db: IndexDb, now: () => Date = () => new Date()) {
    this.root = join(home, 'repos')
    // Too old a git (checked once at start, security F-9) refuses every follow and refresh.
    this.git = (args, signal) =>
      git(args, signal).catch((error: unknown) => {
        throw error instanceof GitTooOld ? new FollowRefused('git-old') : error
      })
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

  // Settles when the repo's latest job has (tests and the eval harness wait on it).
  async indexed(repo: RepoName): Promise<void> {
    await this.jobs.get(repoId(repo))?.done
  }

  // The name is claimed first, so a second Follow at once is refused before any git runs. Then a
  // depth-1 clone into a scratch folder beside the others, moved into place only once it is known
  // to be under the size limit, so a half-made or oversized clone is never listed. It answers as
  // soon as the copy is in place; indexing goes on in the background (design D-8).
  async follow(repo: RepoName): Promise<RepoView> {
    const generation = await this.db.claim(repoId(repo), this.now())
    if (generation === undefined) throw new FollowRefused('already')
    const job = this.track(repoId(repo), generation)
    const scratch = join(this.root, `.incoming-${randomUUID()}`)
    try {
      await privateFolder(this.root)
      const sizeBytes = await this.runs.run(() => this.cloned(repo, scratch))
      this.stopIfAborted(job)
      await rm(this.folder(repo), { recursive: true, force: true })
      await mkdir(dirname(this.folder(repo)), { recursive: true })
      await rename(scratch, this.folder(repo))
      return await this.startIndexing(repo, job, sizeBytes)
    } catch (error) {
      await this.db.remove(job.id, generation).finally(job.finish)
      throw error
    } finally {
      await rm(scratch, { recursive: true, force: true })
    }
  }

  // Refresh (the only way a clone changes, spike decision): marked indexing before git runs, then
  // fetch the default branch's newest commit, make the files match it, and index it again. A repo
  // already indexing is refused, and no git runs for it.
  async refresh(repo: RepoName): Promise<RepoView | undefined> {
    const before = await this.view(repo)
    if (!before) return undefined
    const generation = await this.db.restart(before.id, this.now())
    if (generation === undefined) throw new FollowRefused('indexing')
    const job = this.track(before.id, generation)
    try {
      const sizeBytes = await this.runs.run(() => this.fetched(repo))
      this.stopIfAborted(job)
      return await this.startIndexing(repo, job, sizeBytes)
    } catch (error) {
      await this.db.settle(job, before.status, before.error).finally(job.finish) // as it was before
      throw error
    }
  }

  // Aborts the repo's job and waits for it, so nothing it does lands after the rows and folder go.
  async unfollow(repo: RepoName): Promise<boolean> {
    const running = this.jobs.get(repoId(repo))
    const followed = running !== undefined || (await this.view(repo)) !== undefined
    if (!followed) return false
    running?.controller.abort()
    await running?.done
    await this.db.remove(repoId(repo))
    await rm(this.folder(repo), { recursive: true, force: true })
    return true
  }

  // Delete all data (review #1, ADR 0013): the index is closed before its folder goes, so nothing
  // lists or answers from the deleted file; the next request opens a fresh, empty one.
  async deleteAll(): Promise<void> {
    await this.close()
    await rm(this.root, { recursive: true, force: true })
  }

  // Server shutdown: every job is aborted and waited for, then the index is closed.
  async close(): Promise<void> {
    const running = [...this.jobs.values()]
    for (const job of running) job.controller.abort()
    await Promise.all(running.map((job) => job.done))
    await this.db.close()
  }

  private track(id: string, generation: number): Running {
    let finish = () => {}
    const done = new Promise<void>((resolve) => (finish = resolve))
    const job: Running = { id, generation, controller: new AbortController(), done, finish }
    this.jobs.set(id, job)
    void done.then(() => {
      if (this.jobs.get(id) === job) this.jobs.delete(id)
    })
    return job
  }

  // Git can't be stopped part-way here, so an Unfollow during a clone or fetch is honoured after it.
  private stopIfAborted(job: Running): void {
    if (job.controller.signal.aborted) throw new FollowRefused('not-found')
  }

  // The only path to the indexer (TC-SEC-AI-004): follow and Refresh, never a question.
  private async startIndexing(repo: RepoName, job: Running, sizeBytes: number): Promise<RepoView> {
    await this.db.sized(job, sizeBytes)
    const view = await this.view(repo)
    const signal = job.controller.signal
    this.indexing
      .run(() => (signal.aborted ? Promise.resolve() : indexRepo(this.db, job, this.folder(repo), signal)))
      .catch((error: unknown) => console.error('Could not record a failed index.', error instanceof Error ? error.name : ''))
      .finally(job.finish)
    return view ?? Promise.reject(new Error('the repo row vanished'))
  }

  // Fetch and reset are watched like a clone (design D-9); a refused one resets to the commit the
  // copy had, so the old files stay as they were, and prunes what the fetch brought (review #3):
  // left in .git, it would count toward the limit and refuse every later Refresh.
  private async fetched(repo: RepoName): Promise<number> {
    const inFolder = [...SAFE_CHECKOUT, '-C', this.folder(repo)]
    const before = (await this.git([...inFolder, 'rev-parse', '--verify', 'HEAD'])).trim()
    try {
      checked(await watched(this.folder(repo), (signal) => this.git([...inFolder, 'fetch', '--depth', '1', '--no-tags', '--', 'origin', 'HEAD'], signal).catch(offlineOr)))
      return checked(await watched(this.folder(repo), (signal) => this.git([...inFolder, 'reset', '--hard', 'FETCH_HEAD', '--'], signal)))
    } catch (error) {
      if (!(error instanceof FollowRefused && TOO_LARGE.has(error.problem))) throw error
      await this.resetTo(inFolder, before)
      await this.pruned(inFolder)
      throw error
    }
  }

  private async resetTo(inFolder: string[], commit: string): Promise<void> {
    if (!/^[0-9a-f]{40,64}$/.test(commit)) throw new Error('git named no commit to go back to')
    await this.git([...inFolder, 'reset', '--hard', commit, '--'])
  }

  // The reflog still names the fetched commit, so it is expired first; prune=now also removes the
  // half-received tmp_pack a killed fetch leaves.
  private async pruned(inFolder: string[]): Promise<void> {
    await this.git([...inFolder, 'reflog', 'expire', '--expire=now', '--all'])
    await this.git([...inFolder, 'gc', '--prune=now', '--quiet'])
  }

  // core.symlinks=false checks symlinks out as small text files, so no file in the clone points
  // outside it; no hooks run, and only the default branch's last commit comes.
  private async cloned(repo: RepoName, into: string): Promise<number> {
    const url = `https://github.com/${repo.owner}/${repo.name}.git`
    const args = ['clone', '--depth', '1', '--single-branch', '--no-tags', ...SAFE_CHECKOUT, '--', url, into]
    return checked(await watched(into, (signal) => this.git(args, signal).catch(offlineOr)))
  }
}

// Git's own words decide between "no such public repo" and "couldn't reach GitHub".
function offlineOr(error: unknown): never {
  if (!(error instanceof GitError)) throw error
  if (/could not resolve host|unable to access|timed out|network/i.test(error.printed) && !/\b(403|404)\b/.test(error.printed)) throw new FollowRefused('offline')
  throw new FollowRefused('not-found')
}

const TOO_LARGE = new Set<FollowProblem>(['too-big', 'too-many-files'])

// Over either limit is refused (413); otherwise the size the card shows.
function checked(usage: Usage): number {
  if (usage.bytes > MAX_BYTES) throw new FollowRefused('too-big', usage.bytes)
  if (usage.files > MAX_FILES) throw new FollowRefused('too-many-files')
  return usage.bytes
}
