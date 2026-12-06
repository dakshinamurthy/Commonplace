import { chmod, mkdtemp, stat, writeFile } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { parseRepoName, type RepoName } from '../../src/repos/repoName.ts'
import config from '../../vite.config.ts'
import { gitCli } from './git.ts'
import { IndexDb } from './indexDb.ts'
import { localOnly } from './reposPlugin.ts'
import { RepoStore } from './store.ts'

// TC-SEC-001 (security F-1) and TC-SEC-008 (F-10): only the app's own page on this computer reaches
// /api/repos, the repos folder and index are private to the user, and git's output is never logged.
const request = (host: string, peer: string, headers: Record<string, string> = { 'sec-fetch-site': 'same-origin' }) =>
  ({ headers: { host, ...headers }, socket: { remoteAddress: peer } }) as unknown as IncomingMessage

describe('TC-SEC-001 localOnly', () => {
  it('allows the app page on loopback, by name or address', () => {
    expect(localOnly(request('localhost:5173', '127.0.0.1'))).toBe(true)
    expect(localOnly(request('127.0.0.1:5173', '::1'))).toBe(true)
    expect(localOnly(request('[::1]:5173', '::ffff:127.0.0.1'))).toBe(true)
    expect(localOnly(request('app.localhost:5173', '127.0.0.1', { 'sec-fetch-site': 'same-origin', origin: 'http://app.localhost:5173' }))).toBe(true)
  })

  it('refuses a rebound hostname even with a matching Origin and same-origin fetch', () => {
    expect(localOnly(request('evil.example:5173', '127.0.0.1', { 'sec-fetch-site': 'same-origin', origin: 'http://evil.example:5173' }))).toBe(false)
    expect(localOnly(request('localhost.evil.example:5173', '127.0.0.1'))).toBe(false)
    expect(localOnly(request('', '127.0.0.1'))).toBe(false)
  })

  it('refuses a LAN peer and a cross-site fetch', () => {
    expect(localOnly(request('localhost:5173', '192.168.1.5'))).toBe(false)
    expect(localOnly(request('localhost:5173', '::ffff:192.168.1.5'))).toBe(false)
    expect(localOnly(request('localhost:5173', '127.0.0.1', { 'sec-fetch-site': 'cross-site' }))).toBe(false)
  })

  it('the config never opens the server to the network', () => {
    for (const side of [config.server, config.preview]) {
      expect(side?.host).toBeUndefined()
      expect(side?.allowedHosts).not.toBe(true)
    }
  })
})

describe('TC-SEC-008 private files and quiet logs', () => {
  it('creates the repos folder 0700 and index.duckdb 0600', async () => {
    const home = await mkdtemp(join(tmpdir(), 'repo-perms-'))
    const db = new IndexDb(join(home, 'repos', 'index.duckdb'))
    await db.list()
    await db.close()
    expect((await stat(join(home, 'repos'))).mode & 0o777).toBe(0o700)
    expect((await stat(join(home, 'repos', 'index.duckdb'))).mode & 0o777).toBe(0o600)
  })

  it('never passes what git printed to console.error', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const home = await mkdtemp(join(tmpdir(), 'git-print-'))
    const printing = join(home, 'git.mjs')
    await writeFile(printing, '#!/usr/bin/env node\nprocess.stderr.write("SECRET-GIT-OUTPUT")\nprocess.exit(1)\n')
    await chmod(printing, 0o755)
    vi.stubEnv('COMMONPLACE_GIT', printing)
    const db = new IndexDb(join(home, 'repos', 'index.duckdb'))
    await expect(new RepoStore(home, gitCli(), db).follow(parseRepoName('a/b') as RepoName)).rejects.toThrow()
    await db.close()
    expect(JSON.stringify(errors.mock.calls)).not.toContain('SECRET-GIT-OUTPUT')
    errors.mockRestore()
    vi.unstubAllEnvs()
  })
})
