import { spawn } from 'node:child_process'

// Runs Claude Code headless (`claude -p`) and resolves with what it printed. What Claude reads goes
// in on stdin, never as an argument. Tests point COMMONPLACE_CLAUDE at a stand-in script, or pass
// their own Claude, so they never spend a real run.
export type Claude = (args: string[], input: string) => Promise<string>

const TWO_MINUTES = 2 * 60 * 1000

export function claudeCli(): Claude {
  return (args, input) =>
    new Promise((resolve, reject) => {
      const command = process.env.COMMONPLACE_CLAUDE ?? 'claude'
      const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'], timeout: TWO_MINUTES })
      let out = ''
      child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString()))
      child.on('error', reject)
      child.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`claude exited with ${code}`))))
      child.stdin.end(input)
    })
}
