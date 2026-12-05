import type { IncomingMessage } from 'node:http'
import { describe, expect, it, vi } from 'vitest'
import type { Pipeline, Step } from '../../src/recipes/pipeline'
import { ASK_TOOLS, NEVER_TOOLS, READ_TOOLS, RULES, stepArgs } from './prompts'

const CHROME = 'mcp__claude-in-chrome__'
import { sameOrigin } from './recipesPlugin'
import { Runs } from './runs'

const step = (verb: string, kind: Step['kind'] = 'automatic'): Step => ({ verb, does: `${verb}.`, kind, repeats: false, passes: '' })
const pipeline = (...steps: Step[]): Pipeline => ({ title: 'T', summary: 'S', schedule: '', inputs: [], steps })
const recipe = (p: Pipeline) => ({ id: 'r1', pipeline: p, inputs: {} })
const answer = (text: string) => JSON.stringify({ result: text })

async function settle(runs: Runs, id: string, status: string) {
  await vi.waitFor(() => expect(runs.get(id)?.status).toBe(status))
  return runs.get(id)
}

describe('Runs', () => {
  it('runs every step in order and keeps what each found', async () => {
    const claude = vi.fn().mockResolvedValueOnce(answer('15 ads')).mockResolvedValueOnce(answer('SQL, Python'))
    const runs = new Runs(claude)
    const { id } = runs.start(recipe(pipeline(step('read ads'), step('rank skills'))))
    expect((await settle(runs, id, 'done'))?.found).toEqual(['15 ads', 'SQL, Python'])
    expect(claude.mock.calls[1]?.[0].join(' ')).toContain('15 ads') // the first pipe feeds the second
  })

  it('waits at a step that asks, and runs it only after a yes', async () => {
    const claude = vi.fn().mockResolvedValue(answer('saved'))
    const runs = new Runs(claude)
    const { id } = runs.start(recipe(pipeline(step('update skills', 'asks'))))
    expect((await settle(runs, id, 'waiting'))?.step).toBe(0)
    expect(claude).not.toHaveBeenCalled()
    expect(runs.answer(id, true)).toBe(true)
    expect((await settle(runs, id, 'done'))?.found).toEqual(['saved'])
  })

  it('stops at a no, without running the step', async () => {
    const claude = vi.fn()
    const runs = new Runs(claude)
    const { id } = runs.start(recipe(pipeline(step('update skills', 'asks'))))
    await settle(runs, id, 'waiting')
    runs.answer(id, false)
    await settle(runs, id, 'stopped')
    expect(claude).not.toHaveBeenCalled()
  })

  it('saves every step\'s output as it goes, and the outcome at the end', async () => {
    const save = vi.fn().mockResolvedValue(undefined)
    const runs = new Runs(vi.fn().mockResolvedValue(answer('15 ads')), save)
    const { id } = runs.start(recipe(pipeline(step('read ads'))))
    await settle(runs, id, 'done')
    await vi.waitFor(() => expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ id, recipeId: 'r1', status: 'done', found: ['15 ads'] })))
  })

  it('refuses an answer when nothing is waiting', () => {
    expect(new Runs(vi.fn()).answer('nope', true)).toBe(false)
  })

  it('marks the run failed when Claude Code fails', async () => {
    const runs = new Runs(vi.fn().mockRejectedValue(new Error('exit 1')))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { id } = runs.start(recipe(pipeline(step('read ads'))))
    await settle(runs, id, 'failed')
  })
})

// TC-SEC-AI-08 and TC-SEC-AI-06 (SC-007, security F-1, F-2): a 12-pipe recipe spawns Claude Code at
// most 12 times, each locked down with its own pipe's tools.
describe('Runs spawn one locked-down Claude Code per pipe', () => {
  it('12 pipes, 12 spawns, each with its kind\'s tools and the never-list refused', async () => {
    const kinds: Step['kind'][] = ['automatic', 'you', 'asks', 'automatic', 'automatic', 'you', 'automatic', 'automatic', 'automatic', 'automatic', 'automatic', 'automatic']
    const claude = vi.fn().mockResolvedValue(answer('ok'))
    const runs = new Runs(claude)
    const { id } = runs.start(recipe(pipeline(...kinds.map((kind, i) => step(`pipe ${i}`, kind)))))
    await settle(runs, id, 'waiting')
    runs.answer(id, true)
    await settle(runs, id, 'done')

    expect(claude).toHaveBeenCalledTimes(12)
    const calls = claude.mock.calls.map((call) => call[0] as string[])
    const flag = (args: string[], name: string) => args[args.indexOf(name) + 1]
    expect(calls.map((args) => flag(args, '--allowedTools'))).toEqual(kinds.map((kind) => (kind === 'asks' ? ASK_TOOLS : READ_TOOLS).join(',')))
    calls.forEach((args, i) => {
      // --allowedTools doesn't stop a Chrome tool under dontAsk (T-004 real run); refusing does.
      const refused = flag(args, '--disallowedTools')?.split(',') ?? []
      expect(refused).toEqual(expect.arrayContaining(NEVER_TOOLS))
      expect(refused.includes(`${CHROME}computer`)).toBe(kinds[i] !== 'asks')
      expect(flag(args, '--permission-mode')).toBe('dontAsk')
      expect(args).toContain('--strict-mcp-config')
      expect(args).not.toContain('--mcp-config')
    })
  })
})

describe('stepArgs', () => {
  it('sends the never-handle-codes rule and the browser only, with every step', () => {
    const args = stepArgs(pipeline(step('verify phone', 'you')), 0, { inputs: { 'Target role': 'Data Analyst' }, earlier: [] })
    expect(args).toEqual(expect.arrayContaining(['--chrome', '--append-system-prompt', RULES, '--allowedTools', READ_TOOLS.join(',')]))
    expect(RULES).toMatch(/never read, type, paste or submit a password, one-time code/i)
    expect(args[1]).toContain('Target role: Data Analyst')
    expect(args[1]).toContain('only check its state')
  })
})

describe('stepArgs with a document', () => {
  it('names the file by its input and opens only its folder to Read', () => {
    const files = { folder: '/tmp/run-1', paths: { Resume: '/tmp/run-1/Resume.pdf' } }
    const args = stepArgs(pipeline(step('split resume')), 0, { inputs: { Resume: 'cv.pdf' }, earlier: [], files })
    expect(args[1]).toContain("The user's Resume is the file at /tmp/run-1/Resume.pdf")
    expect(args[1]).not.toContain('Resume: cv.pdf')
    expect(args.slice(-6)).toEqual(['--tools', 'Read', '--allowedTools', [...READ_TOOLS, 'Read'].join(','), '--add-dir', '/tmp/run-1'])
  })
})

describe('sameOrigin', () => {
  const req = (headers: Record<string, string>) => ({ headers: { host: 'localhost:5173', ...headers } }) as unknown as IncomingMessage
  it.each([
    [{ 'sec-fetch-site': 'same-origin' }, true],
    [{ 'sec-fetch-site': 'same-origin', origin: 'http://localhost:5173' }, true],
    [{ 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' }, false],
    [{ 'sec-fetch-site': 'same-origin', origin: 'https://evil.example' }, false],
    [{}, false],
  ])('%o → %s', (headers, expected) => {
    expect(sameOrigin(req(headers))).toBe(expected)
  })
})
