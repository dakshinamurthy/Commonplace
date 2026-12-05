import { randomUUID } from 'node:crypto'
import { lstat, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { type RepoName, repoId } from '../../src/repos/repoName.ts'
import { type Git, GitError } from './git.ts'

// Followed repos are shallow clones under <home>/repos/<owner>/<name> (issue #33). Each keeps a
// small record of when it was last pulled beside its .git folder; the folder is the list.
export interface RepoView {
  id: string // owner/name
  pulledAt: string
  sizeBytes: number
}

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
const RECORD = 'commonplace-pulled.json'

export class RepoStore {
  private root: string
  private git: Git
  private now: () => Date

  constructor(home: string, git: Git, now: () => Date = () => new Date()) {
    this.root = join(home, 'repos')
    this.git = git
    this.now = now
  }

  folder(repo: RepoName): string {
    return join(this.root, repo.owner, repo.name)
  }

  async list(): Promise<RepoView[]> {
    const owners = await readdir(this.root).catch(() => [])
    const names = await Promise.all(owners.map(async (owner) => (await readdir(join(this.root, owner)).catch(() => [])).map((name) => ({ owner, name }))))
    const views = await Promise.all(names.flat().map((repo) => this.view(repo)))
    return views.flatMap((view) => (view ? [view] : [])).sort((a, b) => b.pulledAt.localeCompare(a.pulledAt))
  }

  async view(repo: RepoName): Promise<RepoView | undefined> {
    try {
      const record = JSON.parse(await readFile(join(this.folder(repo), '.git', RECORD), 'utf8')) as { pulledAt: string; sizeBytes: number }
      return { id: repoId(repo), pulledAt: record.pulledAt, sizeBytes: record.sizeBytes }
    } catch {
      return undefined // not a followed repo, or a clone that never finished
    }
  }

  // A depth-1 clone into a scratch folder beside the others, moved into place only once it is
  // known to be under the size limit, so a half-made or oversized clone is never listed.
  async follow(repo: RepoName): Promise<RepoView> {
    if (await this.view(repo)) throw new FollowRefused('already')
    const scratch = join(this.root, `.incoming-${randomUUID()}`)
    await mkdir(this.root, { recursive: true })
    try {
      await this.cloned(repo, scratch)
      const sizeBytes = await checkedSize(scratch)
      await this.record(scratch, sizeBytes)
      await rm(this.folder(repo), { recursive: true, force: true })
      await mkdir(dirname(this.folder(repo)), { recursive: true })
      await rename(scratch, this.folder(repo))
      return { id: repoId(repo), pulledAt: this.now().toISOString(), sizeBytes }
    } finally {
      await rm(scratch, { recursive: true, force: true })
    }
  }

  // Refresh (the only way a clone changes, spike decision): fetch the default branch's newest
  // commit and make the files match it.
  async refresh(repo: RepoName): Promise<RepoView | undefined> {
    if (!(await this.view(repo))) return undefined
    const folder = this.folder(repo)
    await this.git(['-C', folder, 'fetch', '--depth', '1', '--no-tags', 'origin', 'HEAD']).catch(offlineOr)
    await this.git(['-C', folder, 'reset', '--hard', 'FETCH_HEAD'])
    const sizeBytes = await checkedSize(folder)
    await this.record(folder, sizeBytes)
    return this.view(repo)
  }

  async unfollow(repo: RepoName): Promise<boolean> {
    if (!(await this.view(repo))) return false
    await rm(this.folder(repo), { recursive: true, force: true })
    return true
  }

  // core.symlinks=false checks symlinks out as small text files, so no file in the clone can
  // point Claude Code outside it; no hooks run, and only the default branch's last commit comes.
  private async cloned(repo: RepoName, into: string): Promise<void> {
    const url = `https://github.com/${repo.owner}/${repo.name}.git`
    const args = ['clone', '--depth', '1', '--single-branch', '--no-tags', '-c', 'core.symlinks=false', '-c', 'core.hooksPath=/dev/null', url, into]
    await this.git(args).catch(offlineOr)
  }

  private async record(folder: string, sizeBytes: number): Promise<void> {
    await writeFile(join(folder, '.git', RECORD), JSON.stringify({ pulledAt: this.now().toISOString(), sizeBytes }))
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
