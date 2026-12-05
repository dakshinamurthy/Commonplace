import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Pipeline, Step } from '../../src/recipes/pipeline'
import type { RunView } from '../../src/recipes/run'
import { ASK_TOOLS, NEVER_TOOLS, READ_TOOLS, RULES, stepArgs } from './prompts'
import { sameOrigin } from './recipesPlugin'
import { Runs } from './runs'
import { RecipeStore } from './store'

const CHROME = 'mcp__claude-in-chrome__'
const HOUR = 60 * 60 * 1000
const step = (verb: string, kind: Step['kind'] = 'automatic', raisedBy?: string): Step => ({ verb, does: `${verb}.`, kind, repeats: false, passes: '', ...(raisedBy && { raisedBy }) })
const pipeline = (...steps: Step[]): Pipeline => ({ title: 'T', summary: 'S', schedule: '', inputs: [], steps })
// What `claude -p --output-format stream-json --verbose` prints: the session's tools, then the result.
const streamed = (text: string, tools: string[] = READ_TOOLS) =>
  [JSON.stringify({ type: 'system', subtype: 'init', tools }), JSON.stringify({ type: 'result', is_error: false, result: text })].join('\n')
const answer = (text: string) => streamed(text)
const flag = (args: string[], name: string) => args[args.indexOf(name) + 1]
// A start that must go through (none of these tests starts one recipe twice at once).
async function started(runs: Runs, recipe: Parameters<Runs['start']>[0]) {
  const view = await runs.start(recipe)
  if (!view) throw new Error('start refused')
  return view
}

// Runs live on disk (D-2): every test gets its own ~/.commonplace and a clock it moves by hand.
let home: string
let now: Date
let store: RecipeStore
const clock = () => now
const runsWith = (claude: (args: string[]) => Promise<string>) => new Runs(claude, store, clock)
const saved = async (p: Pipeline, inputs: Record<string, string> = {}) => store.saveRecipe(p, inputs)
const record = async (runs: Runs, id: string) => JSON.parse(await readFile(join(home, 'runs', (await runs.get(id))?.recipeId ?? '', `${id}.json`), 'utf8'))

async function settle(runs: Runs, id: string, status: RunView['status']): Promise<RunView | undefined> {
  await vi.waitFor(async () => expect((await runs.get(id))?.status).toBe(status))
  return runs.get(id)
}

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'commonplace-runs-'))
  now = new Date('2026-12-07T09:00:00.000Z')
  store = new RecipeStore(home, clock)
})
afterEach(() => rm(home, { recursive: true, force: true }))

describe('Runs', () => {
  it('runs every step in order and keeps what each found', async () => {
    const claude = vi.fn().mockResolvedValueOnce(answer('15 ads')).mockResolvedValueOnce(answer('SQL, Python'))
    const runs = runsWith(claude)
    const { id } = await started(runs, await saved(pipeline(step('read ads'), step('rank skills'))))
    expect((await settle(runs, id, 'done'))?.found).toEqual(['15 ads', 'SQL, Python'])
    expect(claude.mock.calls[1]?.[0].join(' ')).toContain('15 ads') // the first pipe feeds the second
  })

  // Review R-8: while a pipe runs, its file already names that pipe, so the card's
  // "Running step N of M" is not one behind.
  it('saves the step that is running before it starts', async () => {
    let stepWhileSecondRuns: number | undefined
    const runs = runsWith(vi.fn().mockResolvedValueOnce(answer('15 ads')).mockImplementationOnce(async () => {
      stepWhileSecondRuns = (await runs.get(id))?.step
      return answer('SQL')
    }))
    const { id } = await started(runs, await saved(pipeline(step('read ads'), step('rank skills'))))
    await settle(runs, id, 'done')
    expect(stepWhileSecondRuns).toBe(1)
  })

  // Review R-16: deleting a recipe while it runs stops the run, and nothing writes its file back.
  it('stops a run whose recipe was deleted, without writing it back', async () => {
    const recipe = await saved(pipeline(step('read ads'), step('rank skills'), step('post it', 'asks')))
    const claude = vi.fn().mockImplementationOnce(async () => {
      await store.deleteRecipe(recipe.id)
      return answer('15 ads')
    })
    const { id } = await started(runsWith(claude), recipe)
    await vi.waitFor(async () => expect(await store.getRun(id)).toBeUndefined())
    await new Promise((resolve) => setTimeout(resolve, 50)) // let the loop take its next turn
    expect(claude).toHaveBeenCalledTimes(1)
    expect(await store.getRun(id)).toBeUndefined()
    expect(await runsWith(claude).waiting()).toEqual([])
  })

  // TC-013 (R-010, D-2): a run at an asking pipe is a file, not a promise held in memory.
  it('TC-013 pauses at an asking pipe on disk, with its own pipeline, inputs and when it began waiting', async () => {
    const claude = vi.fn().mockResolvedValue(answer('read'))
    const recipe = await saved(pipeline(step('read ads'), step('post it', 'asks', 'post')), { Role: 'Analyst' })
    const runs = runsWith(claude)
    const { id } = await started(runs, recipe)
    const waiting = await settle(runs, id, 'waiting')

    expect(claude).toHaveBeenCalledTimes(1)
    expect(waiting).toMatchObject({ step: 1, trigger: 'app', waitingSince: now.toISOString(), asking: { verb: 'post it', does: 'post it.', raisedBy: 'post' } })
    expect(await record(runs, id)).toMatchObject({ status: 'waiting', pipeline: recipe.pipeline, inputs: { Role: 'Analyst' }, waitingSince: now.toISOString() })
  })

  // TC-014 (R-005, R-010): any Runs, in any process, carries on from the file.
  it('TC-014 a yes in a new Runs runs that pipe with the ask tools and its documents, and finishes', async () => {
    const recipe = await saved({ ...pipeline(step('post it', 'asks')), inputs: [{ name: 'Resume', question: 'Your resume', kind: 'file' }] })
    const { id } = await started(runsWith(vi.fn()), recipe)
    await settle(runsWith(vi.fn()), id, 'waiting')
    await store.saveDocument('Resume', 'cv.txt', 'text/plain', Buffer.from('cv'))

    const claude = vi.fn().mockResolvedValue(answer('Did post it.'))
    const later = runsWith(claude)
    expect(await later.answer(id, true)).toBe(true)
    expect((await settle(later, id, 'done'))?.found).toEqual(['Did post it.'])
    const args = claude.mock.calls[0]?.[0] as string[]
    // The folder's real path: a symlinked one (/var → /private/var) may not match Read's rule (R-2).
    const documents = await realpath(join(home, 'documents'))
    expect(flag(args, '--allowedTools')).toMatch(new RegExp(`^${ASK_TOOLS.join(',')},Read\\(/${documents}/[a-z]+\\.[a-z]+\\)$`)) // files re-derived on resume
    expect(args).not.toContain('--add-dir')
  })

  it('TC-014 Stop ends the run, the pipe never runs, and the card can say why', async () => {
    const claude = vi.fn()
    const runs = runsWith(claude)
    const { id } = await started(runs, await saved(pipeline(step('update skills', 'asks'))))
    await settle(runs, id, 'waiting')
    expect(await runs.answer(id, false)).toBe(true)
    expect(await settle(runs, id, 'stopped')).toMatchObject({ reason: 'Stopped at your no' })
    expect(claude).not.toHaveBeenCalled()
  })

  // TC-015 (D-20): the first answer wins; a second one, or one for nothing, is refused.
  it('TC-015 refuses a second answer, two at once, and an answer for nothing', async () => {
    const runs = runsWith(vi.fn().mockResolvedValue(answer('ok')))
    const { id } = await started(runs, await saved(pipeline(step('post it', 'asks'))))
    await settle(runs, id, 'waiting')
    // Every answer reaches the helper's one Runs (launchd jobs never answer), so two clicks race here.
    expect((await Promise.all([runs.answer(id, true), runs.answer(id, true)])).filter(Boolean)).toHaveLength(1)
    await settle(runs, id, 'done')
    expect(await runs.answer(id, true)).toBe(false)
    expect(await runs.answer('00000000-0000-0000-0000-000000000000', true)).toBe(false)
  })

  // TC-016 (D-3, D-19): no timer; every read settles a run that waited or went quiet too long.
  it('TC-016 stops a run with no answer after 24 hours, not a second before', async () => {
    const runs = runsWith(vi.fn())
    const { id } = await started(runs, await saved(pipeline(step('post it', 'asks'))))
    await settle(runs, id, 'waiting')
    now = new Date(now.getTime() + 24 * HOUR - 1000)
    expect((await runs.get(id))?.status).toBe('waiting')
    now = new Date(now.getTime() + 2000)
    expect(await runs.get(id)).toMatchObject({ status: 'stopped', reason: 'No answer in 24 hours' })
    expect(await runs.answer(id, true)).toBe(false)
  })

  it('TC-016 reads a running record quiet for over 2 hours as failed, "Interrupted"', async () => {
    const { id: recipeId, pipeline: p } = await saved(pipeline(step('read ads')))
    const id = '11111111-1111-1111-1111-111111111111'
    await store.saveRun({ id, recipeId, at: now.toISOString(), trigger: 'schedule', status: 'running', step: 0, found: [], pipeline: p, inputs: {}, updatedAt: now.toISOString() })
    const runs = runsWith(vi.fn())
    now = new Date(now.getTime() + 2 * HOUR - 1000)
    expect((await runs.get(id))?.status).toBe('running')
    now = new Date(now.getTime() + 2000)
    expect(await runs.get(id)).toMatchObject({ status: 'failed', reason: 'Interrupted' })
  })

  // TC-017 (R-004): a failed step fails the run and says why, without the step's content.
  it('TC-017 marks the run failed with the reason when Claude Code fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const runs = runsWith(vi.fn().mockRejectedValue(new Error('claude exited with 1')))
    const { id } = await started(runs, await saved(pipeline(step('read ads'))))
    expect(await settle(runs, id, 'failed')).toMatchObject({ reason: 'A step failed: claude exited with 1' })
  })

  // Review R-3: a session offering a Chrome tool the pipe's kind doesn't allow stops the run.
  // Review D-5: two starts of one recipe sent together can't both begin a run.
  it('starts a recipe once when two starts arrive together', async () => {
    const runs = runsWith(vi.fn().mockResolvedValue(answer('ok')))
    const recipe = await saved(pipeline(step('read ads')))
    const both = (await Promise.all([runs.start(recipe), runs.start(recipe)])).filter((view) => view !== undefined)
    expect(both).toHaveLength(1)
    await settle(runs, both[0]?.id ?? '', 'done') // let it finish before the folder is removed
  })

  it('fails the run when Claude in Chrome offers an unknown tool to a reading pipe', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const runs = runsWith(vi.fn().mockResolvedValue(streamed('Read it.', [...READ_TOOLS, `${CHROME}fill_page`])))
    const { id } = await started(runs, await saved(pipeline(step('read ads'))))
    expect(await settle(runs, id, 'failed')).toMatchObject({ reason: "A step failed: Claude Code offers tools this step isn't allowed: fill_page" })
  })

  // Re-review of R-3: the step's tool list is watched while it runs, with the pipe kind's tools.
  it('hands Claude Code a watch that stops a reading pipe offered an acting tool', async () => {
    const claude = vi.fn().mockResolvedValue(answer('Read it.'))
    const runs = runsWith(claude)
    const { id } = await started(runs, await saved(pipeline(step('read ads'))))
    await settle(runs, id, 'done')
    const watch = claude.mock.calls[0]?.[1] as (line: string) => void
    expect(() => watch(JSON.stringify({ type: 'system', subtype: 'init', tools: READ_TOOLS }))).not.toThrow()
    expect(() => watch(JSON.stringify({ type: 'system', subtype: 'init', tools: [...READ_TOOLS, `${CHROME}computer`] }))).toThrow(/computer/)
    expect(() => watch(JSON.stringify({ type: 'system', subtype: 'init', tools: ['Read', ...READ_TOOLS] }))).toThrow(/Read/) // no documents, so no Read (RR-4)
  })

  // Review R-7: an empty answer is not a finished step.
  it('fails the run when a step gives no answer', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const runs = runsWith(vi.fn().mockResolvedValue(streamed('')))
    const { id } = await started(runs, await saved(pipeline(step('read ads'), step('rank skills'))))
    expect(await settle(runs, id, 'failed')).toMatchObject({ reason: 'A step failed: no answer from this step', step: 0 })
  })

  // Review R-5: a waiting file with a missing or broken waitingSince still expires, by its other times.
  it('stops a waiting run whose waitingSince is missing or broken, by its last update', async () => {
    const { id: recipeId } = await saved(pipeline(step('post it', 'asks')))
    const p = pipeline(step('post it', 'asks'))
    const waiting = (id: string, times: Record<string, string>) => store.saveRun({ id, recipeId, at: 'x', status: 'waiting', step: 0, found: [], pipeline: p, inputs: {}, trigger: 'app', ...times } as never)
    const old = new Date(now.getTime() - 25 * HOUR).toISOString()
    await waiting('0f8fad5b-d9cb-469f-a165-70867728950e', { updatedAt: old })
    await waiting('7c9e6679-7425-40de-944b-e07fc1f90ae7', { waitingSince: 'not a time', updatedAt: 'nor this' })
    const runs = runsWith(vi.fn())
    for (const id of ['0f8fad5b-d9cb-469f-a165-70867728950e', '7c9e6679-7425-40de-944b-e07fc1f90ae7']) {
      expect(await runs.get(id)).toMatchObject({ status: 'stopped', reason: 'No answer in 24 hours' })
    }
  })

  // TC-022: a run file from before runs were resumable is finished, never resumed.
  it('TC-022 reads a pre-change running or waiting file as failed, "Interrupted", and never resumes it', async () => {
    const { id: recipeId } = await saved(pipeline(step('post it', 'asks')))
    const old = (id: string, status: string) => store.saveRun({ id, recipeId, at: '2026-12-04T01:00:00Z', status, step: 0, found: [] } as never)
    await old('22222222-2222-2222-2222-222222222222', 'running')
    await old('33333333-3333-3333-3333-333333333333', 'waiting')
    const runs = runsWith(vi.fn())
    for (const id of ['22222222-2222-2222-2222-222222222222', '33333333-3333-3333-3333-333333333333']) {
      expect(await runs.get(id)).toMatchObject({ status: 'failed', reason: 'Interrupted' })
      expect(await runs.answer(id, true)).toBe(false)
    }
  })

  // TC-023 (D-10): editing the recipe never changes a run that is waiting.
  it('TC-023 resumes on its own copy of the pipeline after the recipe is edited', async () => {
    const recipe = await saved(pipeline(step('post it', 'asks')))
    const runs = runsWith(vi.fn().mockResolvedValue(answer('ok')))
    const { id } = await started(runs, recipe)
    await settle(runs, id, 'waiting')
    await store.updatePipeline(recipe.id, pipeline(step('delete everything', 'asks')))

    const claude = vi.fn().mockResolvedValue(answer('ok'))
    await runsWith(claude).answer(id, true)
    await settle(runs, id, 'done')
    expect(claude.mock.calls[0]?.[0][1]).toContain('"post it"')
    expect(claude.mock.calls[0]?.[0][1]).not.toContain('delete everything')
  })

  // TC-018 at the Runs level: the tab's count.
  it('lists only the runs still waiting, expired ones left out', async () => {
    const runs = runsWith(vi.fn().mockResolvedValue(answer('ok')))
    const first = await started(runs, await saved(pipeline(step('post it', 'asks'))))
    await settle(runs, first.id, 'waiting')
    now = new Date(now.getTime() + 25 * HOUR)
    const second = await started(runs, await saved(pipeline(step('apply', 'asks'))))
    await settle(runs, second.id, 'waiting')
    const done = await started(runs, await saved(pipeline(step('read'))))
    await settle(runs, done.id, 'done')
    expect((await runs.waiting()).map((r) => r.id)).toEqual([second.id])
  })
})

// TC-SEC-AI-08 and TC-SEC-AI-06 (SC-007, security F-1, F-2): a 12-pipe recipe spawns Claude Code at
// most 12 times, each locked down with its own pipe's tools.
describe('Runs spawn one locked-down Claude Code per pipe', () => {
  it('12 pipes, 12 spawns, each with its kind\'s tools and the never-list refused', async () => {
    const kinds: Step['kind'][] = ['automatic', 'you', 'asks', 'automatic', 'automatic', 'you', 'automatic', 'automatic', 'automatic', 'automatic', 'automatic', 'automatic']
    const claude = vi.fn().mockResolvedValue(answer('ok'))
    const runs = runsWith(claude)
    const { id } = await started(runs, await saved(pipeline(...kinds.map((kind, i) => step(`pipe ${i}`, kind)))))
    await settle(runs, id, 'waiting')
    await runs.answer(id, true)
    await settle(runs, id, 'done')

    expect(claude).toHaveBeenCalledTimes(12)
    const calls = claude.mock.calls.map((call) => call[0] as string[])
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
  it('names the file by its input and opens only that file to Read', () => {
    const files = { paths: { Resume: '/tmp/run-1/Resume.pdf' } }
    const args = stepArgs(pipeline(step('split resume')), 0, { inputs: { Resume: 'cv.pdf' }, earlier: [], files })
    expect(args[1]).toContain("The user's Resume is the file at /tmp/run-1/Resume.pdf")
    expect(args[1]).not.toContain('Resume: cv.pdf')
    expect(args.slice(-4)).toEqual(['--tools', 'Read', '--allowedTools', [...READ_TOOLS, 'Read(//tmp/run-1/Resume.pdf)'].join(',')])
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
