import { chmod, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { type Git, gitCli, GitTooOld, versionChecked } from './git.ts'

// TC-SEC-007 (security F-9): what git is started with, through a stand-in script that records its
// argv and environment, and the minimum git version.
async function recordingGit(body = ''): Promise<{ command: string; seen: () => Promise<{ argv: string[]; env: Record<string, string> }> }> {
  const folder = await mkdtemp(join(tmpdir(), 'git-cli-'))
  const command = join(folder, 'git.mjs')
  const out = join(folder, 'seen.json')
  await writeFile(command, `#!/usr/bin/env node\nimport { writeFileSync } from 'node:fs'\nwriteFileSync(${JSON.stringify(out)}, JSON.stringify({ argv: process.argv.slice(2), env: process.env }))\n${body}\n`)
  await chmod(command, 0o755)
  return { command, seen: async () => JSON.parse(await readFile(out, 'utf8')) }
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('gitCli', () => {
  it('runs git with https only, no lazy fetch, file protocol off and no user config', async () => {
    const { command, seen } = await recordingGit()
    vi.stubEnv('COMMONPLACE_GIT', command)
    await gitCli()(['clone', '--', 'https://github.com/a/b.git', '/x'])
    const { argv, env } = await seen()
    expect(argv).toEqual(['clone', '--', 'https://github.com/a/b.git', '/x'])
    expect(env).toMatchObject({
      GIT_ALLOW_PROTOCOL: 'https',
      GIT_NO_LAZY_FETCH: '1',
      GIT_CONFIG_COUNT: '1',
      GIT_CONFIG_KEY_0: 'protocol.file.allow',
      GIT_CONFIG_VALUE_0: 'never',
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_TERMINAL_PROMPT: '0',
    })
  })

  // D-9: the size watch stops git part-way by aborting its signal.
  it('kills git when its signal aborts', async () => {
    const { command } = await recordingGit('setInterval(() => {}, 1000)')
    vi.stubEnv('COMMONPLACE_GIT', command)
    const controller = new AbortController()
    const running = gitCli()(['clone'], controller.signal)
    setTimeout(() => controller.abort(), 200)
    const started = Date.now()
    await expect(running).rejects.toThrow()
    expect(Date.now() - started).toBeLessThan(5000)
  })
})

describe('versionChecked', () => {
  const printing = (version: string) => {
    const calls: string[][] = []
    const git: Git = async (args) => {
      calls.push(args)
      return args[0] === '--version' ? version : ''
    }
    return { git, calls }
  }

  it.each(['git version 2.45.1', 'git version 2.50.1 (Apple Git-155)', 'git version 3.0.0'])('lets %s run', async (version) => {
    const { git, calls } = printing(version)
    const checked = versionChecked(git)
    await checked(['status'])
    await checked(['status'])
    expect(calls).toEqual([['--version'], ['status'], ['status']]) // asked once, at start
  })

  it.each(['git version 2.45.0', 'git version 2.39.5 (Apple Git-154)', 'not git'])('refuses %s', async (version) => {
    const { git, calls } = printing(version)
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const checked = versionChecked(git)
    await expect(checked(['clone'])).rejects.toBeInstanceOf(GitTooOld)
    expect(calls).toEqual([['--version']])
    expect(errors).toHaveBeenCalledWith('git is older than 2.45.1, so repos can not be followed.')
    errors.mockRestore()
  })
})
