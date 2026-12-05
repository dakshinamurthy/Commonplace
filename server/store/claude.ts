import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve as resolvePath } from 'node:path'

// Runs Claude Code headless (`claude -p`) and resolves with what it printed. What Claude reads goes
// in on stdin, never as an argument. Tests point COMMONPLACE_CLAUDE at a stand-in script, or pass
// their own Claude, so they never spend a real run.
export type Claude = (args: string[], input: string) => Promise<string>

const TWO_MINUTES = 2 * 60 * 1000
const MAX_OUTPUT = 1024 * 1024

// Every run, for every caller (suggestions and Ask), is locked down the way recipes are
// (technical-design.md D-17, security F-3; flags as server/recipes/prompts.ts:22): no tools, no MCP
// server, none of the user's settings, CLAUDE.md, skills or hooks, nothing asked, nothing saved.
// Each entry is a flag and its value, if any.
export const LOCKED_DOWN: string[][] = [
  ['--tools', ''],
  ['--strict-mcp-config'],
  ['--safe-mode'],
  ['--setting-sources', ''],
  ['--permission-mode', 'dontAsk'],
  ['--disable-slash-commands'],
  ['--no-session-persistence'],
]

// The caller's arguments plus each locked-down flag it does not already pass, so no flag is doubled.
export function lockedDown(args: string[]): string[] {
  return [...args, ...LOCKED_DOWN.filter(([flag]) => !args.includes(flag!)).flat()]
}

export function claudeCli(): Claude {
  return async (args, input) => {
    // A configured path is taken from where the store started, since the run itself starts elsewhere.
    const command = process.env.COMMONPLACE_CLAUDE ? resolvePath(process.env.COMMONPLACE_CLAUDE) : 'claude'
    // A fresh empty folder per run, so no project's CLAUDE.md, settings or files sit near it; it is
    // removed when the run ends, failed or not.
    const cwd = await mkdtemp(join(tmpdir(), 'commonplace-claude-'))
    try {
      return await run(command, lockedDown(args), input, cwd)
    } finally {
      await rm(cwd, { recursive: true, force: true })
    }
  }
}

function run(command: string, args: string[], input: string, cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'], timeout: TWO_MINUTES })
    let out = ''
    let errors = ''
    child.stdout.on('data', (chunk: Buffer) => {
      out += chunk.toString()
      if (out.length > MAX_OUTPUT) child.kill()
    })
    child.stderr.on('data', (chunk: Buffer) => (errors = (errors + chunk.toString()).slice(-2000)))
    child.on('error', reject)
    child.on('close', (code, signal) => (code === 0 ? resolve(out) : reject(new Error(`claude exited with ${code ?? signal}: ${errors.trim()}`))))
    child.stdin.end(input)
  })
}
