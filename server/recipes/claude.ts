import { spawn } from 'node:child_process'
import { access, constants, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'

// Runs Claude Code headless and resolves with what it printed. The tests point
// COMMONPLACE_CLAUDE at a stand-in script so they never spend a real run. `watch` sees each line as
// it is printed; if it throws, Claude Code is stopped at once and the call fails with that error.
export type Watch = (line: string) => void
export type Claude = (args: string[], watch?: Watch) => Promise<string>

const TEN_MINUTES = 10 * 60 * 1000

// Each call starts in a fresh, empty folder of its own (technical-design.md D-23, security F-1): no
// project's CLAUDE.md, settings or files sit near it. The folder is removed when the call ends.
// `timeout` is a parameter so the limit can be tested without waiting ten minutes.
export function claudeCli(timeout = TEN_MINUTES): Claude {
  // A path (tests' stand-in) is made absolute, since the call runs in another folder; a bare name
  // is found on PATH.
  const named = process.env.COMMONPLACE_CLAUDE
  const command = named?.includes('/') ? resolve(named) : (named ?? 'claude')
  return async (args, watch) => {
    const cwd = await mkdtemp(join(tmpdir(), 'commonplace-claude-'))
    try {
      return await run(command, args, { cwd, watch, timeout })
    } finally {
      await rm(cwd, { recursive: true, force: true })
    }
  }
}

// The claude a schedule's job names and a scheduled run checks for, as a runnable absolute path:
// COMMONPLACE_CLAUDE when it is a path, else that name (or `claude`) on PATH. One finder for both
// (review R-17); looked up without a shell.
export async function findClaude(): Promise<string | undefined> {
  const named = process.env.COMMONPLACE_CLAUDE ?? 'claude'
  const candidates = named.includes('/') ? [resolve(named)] : (process.env.PATH ?? '').split(delimiter).filter(Boolean).map((dir) => join(dir, named))
  for (const path of candidates) {
    if (await access(path, constants.X_OK).then(() => true, () => false)) return path
  }
  return undefined
}

interface RunOptions {
  cwd: string
  watch?: Watch
  timeout: number
}

function run(command: string, args: string[], { cwd, watch, timeout }: RunOptions): Promise<string> {
  return new Promise((resolve, reject) => {
    // stderr is not read, so it is not piped: a full pipe would stall Claude Code (review R-10).
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'ignore'] })
    const printed = printedLines(watch)
    let stopped: unknown
    const stop = (error: Error) => {
      stopped ??= error
      child.kill('SIGKILL')
    }
    const timer = setTimeout(() => stop(new Error('claude took longer than the time limit')), timeout)
    child.stdout.setEncoding('utf8') // a character split across two chunks stays whole
    child.stdout.on('data', (chunk: string) => {
      if (stopped) return
      try {
        printed.add(chunk)
      } catch (error) {
        stop(error instanceof Error ? error : new Error(String(error)))
      }
    })
    child.on('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (stopped) reject(stopped)
      else if (code === 0) resolve(printed.text())
      else reject(new Error(`claude exited with ${code}`))
    })
  })
}

const MAX_PRINTED = 4 * 1024 * 1024

// What Claude Code printed, line by line. `watch` sees each complete line. Past MAX_PRINTED only the
// lines an answer is read from (the tool list and the result) are kept, so a long, chatty step
// can't fill the helper's memory (re-review RR-2); one line longer than that stops the call.
function printedLines(watch?: Watch) {
  let kept = ''
  let pending = ''
  return {
    add(chunk: string): void {
      pending += chunk
      const end = pending.lastIndexOf('\n') + 1
      const lines = pending.slice(0, end).split('\n').filter(Boolean)
      pending = pending.slice(end)
      if (pending.length > MAX_PRINTED) throw new Error('claude printed more than the helper reads')
      for (const line of lines) {
        watch?.(line)
        if (kept.length + line.length < MAX_PRINTED || isAnswerLine(line)) kept += `${line}\n`
      }
    },
    text: () => kept + pending,
  }
}

function isAnswerLine(line: string): boolean {
  return parseEvent(line).some((event) => isInit(event) || event.type === 'result')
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

type StreamEvent = Record<string, unknown>
const CHROME = 'mcp__claude-in-chrome__'

// A step's answer from `--output-format stream-json --verbose`. The first event lists the tools the
// session was given after --disallowedTools; any tool the pipe isn't allowed (a Chrome tool an
// extension update added, or a built-in a Claude Code update let through) fails the step, since an
// unlisted tool is not refused (review R-3, re-review RR-4). A real run lists only Read and the
// allowed Chrome tools (Claude Code 2.1.331).
// No tool list, an error result or an empty answer fail it too (R-7): nothing is assumed.
export function readStepAnswer(printed: string, allowed: string[]): string {
  const events = printed.split('\n').flatMap(parseEvent)
  const init = events.find(isInit)
  if (!init) throw new Error("couldn't check the browser tools")
  checkTools(init, allowed)
  const result = [...events].reverse().find((event) => event.type === 'result')
  const text = typeof result?.result === 'string' ? result.result.trim() : ''
  if (!result || result.is_error === true || !text) throw new Error('no answer from this step')
  return text
}

// The same check while the step runs: Claude Code is stopped as soon as the tool list shows a tool
// it shouldn't have, before it can call one (re-review of R-3). readStepAnswer still checks the end.
export function watchStepTools(allowed: string[]): Watch {
  return (line) => {
    const init = parseEvent(line).find(isInit)
    if (init) checkTools(init, allowed)
  }
}

function isInit(event: StreamEvent): boolean {
  return event.type === 'system' && event.subtype === 'init' && Array.isArray(event.tools)
}

function checkTools(init: StreamEvent, allowed: string[]): void {
  const tools = init.tools as unknown[]
  const extra = tools.map(String).filter((tool) => !allowed.includes(tool))
  if (extra.length > 0) throw new Error(`Claude Code offers tools this step isn't allowed: ${extra.map((tool) => tool.replace(CHROME, '')).join(', ')}`)
  checkMcpServers(init, allowed)
}

// Security F-11: an MCP server is connected only when an allowed tool comes from it (mcp__<server>__…),
// so a session with no MCP tools allowed (a repo question) stops on any server at all. A server
// entry that isn't a named object is refused too: nothing is assumed.
function checkMcpServers(init: StreamEvent, allowed: string[]): void {
  const servers = Array.isArray(init.mcp_servers) ? (init.mcp_servers as unknown[]) : []
  const names = servers.map((server) => (typeof server === 'object' && server !== null ? String((server as StreamEvent).name ?? '') : ''))
  const extra = names.filter((name) => !name || !allowed.some((tool) => tool.startsWith(`mcp__${name}__`)))
  if (extra.length > 0) throw new Error(`Claude Code connected MCP servers this step isn't allowed: ${extra.map((name) => name || '(unnamed)').join(', ')}`)
}

function parseEvent(line: string): StreamEvent[] {
  const body = parseJson(line)
  return typeof body === 'object' && body !== null ? [body as StreamEvent] : []
}
