import { mkdir, mkdtemp, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { askArgs } from './ask.ts'
import { readRepoReply } from './reply.ts'

const stream = (tools: string[], structured: unknown) =>
  [{ type: 'system', subtype: 'init', tools }, { type: 'result', is_error: false, result: JSON.stringify(structured), structured_output: structured }]
    .map((event) => JSON.stringify(event))
    .join('\n')

async function repoWithFiles() {
  const base = await mkdtemp(join(tmpdir(), 'repo-reply-'))
  const repo = join(base, 'repo')
  await mkdir(join(repo, 'src'), { recursive: true })
  await writeFile(join(repo, 'src', 'retry.ts'), ['// retry', 'export function withRetry() {', '  return 1', '}'].join('\n'))
  await writeFile(join(base, 'secret.txt'), 'TOPSECRET')
  await symlink(join(base, 'secret.txt'), join(repo, 'link.txt'))
  return repo
}

const step = (file: string, lines: string) => ({ module: 'retry', function: 'withRetry()', file, lines, what: 'Retries.', next: '', loops_back_to: 0 })

describe('askArgs', () => {
  // ADR 0011's lockdown, reused: only Read, Grep and Glob, the repo the only folder added, and
  // none of the user's or the repo's settings.
  it('gives Claude Code read tools on the repo folder only', () => {
    const args = askArgs('/home/me/.commonplace/repos/a/b', 'How?')
    expect(args[args.indexOf('--tools') + 1]).toBe('Glob,Grep,Read')
    expect(args.filter((arg) => arg === '--add-dir')).toHaveLength(1)
    expect(args[args.indexOf('--add-dir') + 1]).toBe('/home/me/.commonplace/repos/a/b')
    expect(args).toEqual(expect.arrayContaining(['--strict-mcp-config', '--safe-mode', '--no-session-persistence', '--disable-slash-commands']))
    expect(args[args.indexOf('--permission-mode') + 1]).toBe('dontAsk')
    expect(args[args.indexOf('--setting-sources') + 1]).toBe('')
    expect(args).not.toContain('--chrome')
    expect(args).not.toContain('--allowedTools')
  })
})

describe('readRepoReply', () => {
  it('reads the cited lines itself and marks a file that is not in the repo', async () => {
    const repo = await repoWithFiles()
    const answer = await readRepoReply(stream(['Glob', 'Grep', 'Read'], { summary: 'One wrapper.', steps: [step('src/retry.ts', '2-3'), step('src/missing.ts', '1')], sources: [] }), repo)
    expect(answer.steps[0]?.cite).toEqual({ file: 'src/retry.ts', lines: '2-3', found: true, code: 'export function withRetry() {\n  return 1' })
    expect(answer.steps[1]?.cite.found).toBe(false)
  })

  // An answer can name any path; the helper never reads one outside the clone for it.
  it.each(['../secret.txt', 'link.txt', '/etc/passwd', '.git/config'])('never reads %s', async (file) => {
    const repo = await repoWithFiles()
    const answer = await readRepoReply(stream(['Glob', 'Grep', 'Read'], { summary: 'x', steps: [], sources: [{ file, lines: '1' }] }), repo)
    expect(answer.sources[0]).toMatchObject({ found: false, code: '' })
  })

  it('fails when the session was given any other tool', async () => {
    const repo = await repoWithFiles()
    await expect(readRepoReply(stream(['Bash', 'Glob', 'Grep', 'Read'], { summary: 'x', steps: [], sources: [] }), repo)).rejects.toThrow(/Bash/)
  })

  it('fails on an answer of the wrong shape', async () => {
    const repo = await repoWithFiles()
    await expect(readRepoReply(stream(['Read'], { answer: 'no summary' }), repo)).rejects.toThrow(/wrong shape/)
  })
})
