import { spawn } from 'node:child_process'
import { resolve } from 'node:path'

// Runs git and resolves with what it printed. The tests point COMMONPLACE_GIT at a stand-in script
// so they never reach GitHub, as COMMONPLACE_CLAUDE does for Claude Code.
// The size watch (design D-9) aborts the signal to kill git part-way.
export type Git = (args: string[], signal?: AbortSignal) => Promise<string>

export class GitError extends Error {
  readonly printed: string

  constructor(printed: string) {
    super('git failed')
    this.printed = printed
  }
}

const FIVE_MINUTES = 5 * 60 * 1000

// Public repos only (spike decision, 2026-12-05): git runs with none of the user's git config, so no
// credential helper or saved login is used, and it never stops to ask for one. A private repo then
// fails like a missing one.
const NO_USER_CONFIG = {
  GIT_TERMINAL_PROMPT: '0',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_ASKPASS: '/usr/bin/false',
  SSH_ASKPASS: '/usr/bin/false',
}

// Security F-9: https only, no objects fetched behind git's back, and file:// refused even where
// a protocol allow-list would let it through.
const HARDENED = {
  GIT_ALLOW_PROTOCOL: 'https',
  GIT_NO_LAZY_FETCH: '1',
  GIT_CONFIG_COUNT: '1',
  GIT_CONFIG_KEY_0: 'protocol.file.allow',
  GIT_CONFIG_VALUE_0: 'never',
}

// 2.45.1 fixed the clone-time hook and symlink flaws (CVE-2024-32002, -32004, -32465) that a hostile
// repo could use to run code, so older git is refused (security F-9).
const MIN_VERSION = [2, 45, 1]

export class GitTooOld extends Error {
  constructor() {
    super('git is too old')
  }
}

// Asks git its version once, when made (server start), and refuses every call if it is too old.
export function versionChecked(git: Git): Git {
  const ok = git(['--version']).then(isNewEnough, () => false)
  void ok.then((fine) => fine || console.error('git is older than 2.45.1, so repos can not be followed.'))
  return async (args, signal) => {
    if (!(await ok)) throw new GitTooOld()
    return git(args, signal)
  }
}

function isNewEnough(printed: string): boolean {
  const found = /git version (\d+)\.(\d+)\.(\d+)/.exec(printed)
  if (!found) return false
  const version = found.slice(1).map(Number)
  const differs = version.findIndex((part, i) => part !== MIN_VERSION[i])
  return differs === -1 || (version[differs] ?? 0) > (MIN_VERSION[differs] ?? 0)
}

// A network that reaches GitHub through a proxy still can; these carry no login of their own.
const PROXY_NAMES = ['HTTPS_PROXY', 'HTTP_PROXY', 'ALL_PROXY', 'NO_PROXY'].flatMap((name) => [name, name.toLowerCase()])

function proxySettings(): Record<string, string> {
  return Object.fromEntries(PROXY_NAMES.flatMap((name) => (process.env[name] ? [[name, process.env[name]]] : [])))
}

export function gitCli(timeout = FIVE_MINUTES): Git {
  const named = process.env.COMMONPLACE_GIT
  const command = named?.includes('/') ? resolve(named) : (named ?? 'git')
  return (args, signal) => run(command, args, timeout, signal)
}

function run(command: string, args: string[], timeout: number, signal?: AbortSignal): Promise<string> {
  return new Promise((done, fail) => {
    const env = { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', ...proxySettings(), ...NO_USER_CONFIG, ...HARDENED }
    const child = spawn(command, args, { env, stdio: ['ignore', 'pipe', 'pipe'], timeout, signal, killSignal: 'SIGKILL' })
    let printed = ''
    const keep = (chunk: Buffer) => {
      printed = (printed + chunk.toString('utf8')).slice(-8000)
    }
    child.stdout.on('data', keep)
    child.stderr.on('data', keep)
    child.on('error', fail)
    child.on('close', (code) => (code === 0 ? done(printed) : fail(new GitError(printed))))
  })
}
