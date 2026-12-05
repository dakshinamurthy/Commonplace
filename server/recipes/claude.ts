import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

// Runs Claude Code headless and resolves with what it printed. The tests point
// COMMONPLACE_CLAUDE at a stand-in script so they never spend a real run.
export type Claude = (args: string[]) => Promise<string>

const TEN_MINUTES = 10 * 60 * 1000

// Each call starts in a fresh, empty folder of its own (technical-design.md D-23, security F-1): no
// project's CLAUDE.md, settings or files sit near it. The folder is removed when the call ends.
export function claudeCli(): Claude {
  // A path (tests' stand-in) is made absolute, since the call runs in another folder; a bare name
  // is found on PATH.
  const named = process.env.COMMONPLACE_CLAUDE
  const command = named?.includes('/') ? resolve(named) : (named ?? 'claude')
  return async (args) => {
    const cwd = await mkdtemp(join(tmpdir(), 'commonplace-claude-'))
    try {
      return await run(command, args, cwd)
    } finally {
      await rm(cwd, { recursive: true, force: true })
    }
  }
}

function run(command: string, args: string[], cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], timeout: TEN_MINUTES })
    let out = ''
    child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString()))
    child.on('error', reject)
    child.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`claude exited with ${code}`))))
  })
}

// `claude -p --output-format json` prints one object; with --json-schema the answer is in
// `structured_output`, otherwise in `result`. Anything else is undefined.
export function readAnswer(printed: string): { structured?: unknown; text: string } | undefined {
  try {
    const body: unknown = JSON.parse(printed)
    if (typeof body !== 'object' || body === null) return undefined
    const { structured_output: structured, result } = body as Record<string, unknown>
    return { structured: structured ?? parseJson(result), text: typeof result === 'string' ? result : '' }
  } catch {
    return undefined
  }
}

function parseJson(value: unknown): unknown {
  if (typeof value !== 'string') return undefined
  try {
    return JSON.parse(value)
  } catch {
    return undefined
  }
}
