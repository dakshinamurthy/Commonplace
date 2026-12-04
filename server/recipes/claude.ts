import { spawn } from 'node:child_process'

// Runs Claude Code headless and resolves with what it printed. The tests point
// COMMONPLACE_CLAUDE at a stand-in script so they never spend a real run.
export type Claude = (args: string[]) => Promise<string>

const TEN_MINUTES = 10 * 60 * 1000

export function claudeCli(): Claude {
  const command = process.env.COMMONPLACE_CLAUDE ?? 'claude'
  return (args) =>
    new Promise((resolve, reject) => {
      const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], timeout: TEN_MINUTES })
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
