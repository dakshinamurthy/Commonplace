import { spawn } from 'node:child_process'
import { resolve } from 'node:path'

// Runs git and resolves with what it printed. The tests point COMMONPLACE_GIT at a stand-in script
// so they never reach GitHub, as COMMONPLACE_CLAUDE does for Claude Code.
export type Git = (args: string[]) => Promise<string>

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

// A network that reaches GitHub through a proxy still can; these carry no login of their own.
const PROXY_NAMES = ['HTTPS_PROXY', 'HTTP_PROXY', 'ALL_PROXY', 'NO_PROXY'].flatMap((name) => [name, name.toLowerCase()])

function proxySettings(): Record<string, string> {
  return Object.fromEntries(PROXY_NAMES.flatMap((name) => (process.env[name] ? [[name, process.env[name]]] : [])))
}

export function gitCli(timeout = FIVE_MINUTES): Git {
  const named = process.env.COMMONPLACE_GIT
  const command = named?.includes('/') ? resolve(named) : (named ?? 'git')
  return (args) => run(command, args, timeout)
}

function run(command: string, args: string[], timeout: number): Promise<string> {
  return new Promise((done, fail) => {
    const env = { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', ...proxySettings(), ...NO_USER_CONFIG }
    const child = spawn(command, args, { env, stdio: ['ignore', 'pipe', 'pipe'], timeout, killSignal: 'SIGKILL' })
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
