import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { resolve as resolvePath } from 'node:path'

// Runs Claude Code headless (`claude -p`) and resolves with what it printed. What Claude reads goes
// in on stdin, never as an argument. Tests point COMMONPLACE_CLAUDE at a stand-in script, or pass
// their own Claude, so they never spend a real run.
export type Claude = (args: string[], input: string) => Promise<string>

const TWO_MINUTES = 2 * 60 * 1000
const MAX_OUTPUT = 1024 * 1024

export function claudeCli(): Claude {
  return (args, input) =>
    new Promise((resolve, reject) => {
      // A configured path is taken from where the store started, since the run itself starts elsewhere.
      const command = process.env.COMMONPLACE_CLAUDE ? resolvePath(process.env.COMMONPLACE_CLAUDE) : 'claude'
      // Run outside any project, so no project CLAUDE.md or settings reach the run (review F3).
      const child = spawn(command, args, { cwd: tmpdir(), stdio: ['pipe', 'pipe', 'pipe'], timeout: TWO_MINUTES })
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
