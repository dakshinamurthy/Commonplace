import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Pipeline } from '../../src/recipes/pipeline'
import type { Claude } from './claude'
import { launchd } from './launchd'
import { type Helper, route } from './routes'
import { Runs } from './runs'
import { RecipeStore } from './store'

const linkedIn = {
  title: 'Weekly LinkedIn post',
  summary: 'Every Friday, post about the top AI stories.',
  schedule: 'Every Friday',
  inputs: [],
  steps: [
    { verb: 'find posts', does: 'Finds the 3 most-discussed AI posts on Hacker News this week.', kind: 'automatic', repeats: true, passes: '3 posts' },
    { verb: 'write', does: 'Drafts a short summary in your voice.', kind: 'automatic', repeats: true, passes: 'a draft' },
    { verb: 'post it', does: 'Post it on LinkedIn.', kind: 'automatic', repeats: true, passes: '' },
  ],
}

function request(method: string, body: object, url = '/'): IncomingMessage {
  return Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), { method, url }) as unknown as IncomingMessage
}

let home: string
const helperAnswering = (structured: unknown): Helper => {
  const claude: Claude = async () => JSON.stringify({ structured_output: structured })
  const store = new RecipeStore(home)
  return { claude, store, runs: new Runs(claude, store), launchd: launchd(home) }
}

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'commonplace-routes-'))
})
afterEach(async () => {
  await rm(home, { recursive: true, force: true })
})

// TC-001 (R-002, R-011, GD-002): what Claude Code wrote is classified before the user sees it.
describe('TC-001 POST /pipeline classifies', () => {
  it('raises the posting pipe to asks with the word that raised it; reading pipes stay automatic', async () => {
    const [status, body] = await route(request('POST', { text: 'Every Friday …' }), '/pipeline', helperAnswering(linkedIn))

    expect(status).toBe(200)
    expect((body as typeof linkedIn).steps.map((s) => [s.kind, (s as { raisedBy?: string }).raisedBy])).toEqual([
      ['automatic', undefined],
      ['automatic', undefined],
      ['asks', 'post'],
    ])
  })

  it('classifies a recipe the browser saves, so a hand-made request cannot keep a changing pipe automatic', async () => {
    const helper = helperAnswering(linkedIn)
    const [status, body] = await route(request('POST', { pipeline: linkedIn, inputs: {} }), '/saved', helper)

    expect(status).toBe(201)
    expect((body as { pipeline: typeof linkedIn }).pipeline.steps[2]?.kind).toBe('asks')
    expect((await helper.store.listRecipes())[0]?.pipeline.steps[2]?.kind).toBe('asks')
  })
})

// TC-006 (R-002, GD-006, D-11): zero pipes is "not a recipe"; any other bad shape is Claude's fault.
describe('TC-006 POST /pipeline refuses', () => {
  it('answers 422 not-a-recipe for zero pipes and saves nothing', async () => {
    const [status, body] = await route(request('POST', { text: 'make my life easier' }), '/pipeline', helperAnswering({ ...linkedIn, steps: [] }))

    expect([status, body]).toEqual([422, { error: 'not-a-recipe' }])
    expect(await readdir(home)).toEqual([])
  })

  it('answers 502 for any other shape', async () => {
    const [status] = await route(request('POST', { text: 'steps' }), '/pipeline', helperAnswering({ title: 'No steps field' }))
    expect(status).toBe(502)
  })
})

// TC-030 (R-005, D-6, D-21): a prompt set's recipe is built on the server with no Claude call.
describe('TC-030 POST /pipeline { prompts }', () => {
  const noClaude = (): Helper => {
    const claude: Claude = vi.fn(async () => { throw new Error('Claude Code must not be called') })
    const store = new RecipeStore(home)
    return { claude, store, runs: new Runs(claude, store), launchd: launchd(home) }
  }

  it('answers prompt pipes, left as prompt by classifying, and never calls Claude Code', async () => {
    const helper = noClaude()
    const prompts = ['Open my mail and post a summary to LinkedIn', 'Summarise my week']
    const [status, body] = await route(request('POST', { prompts, title: 'Monday' }), '/pipeline', helper)

    expect(status).toBe(200)
    expect((body as Pipeline).title).toBe('Monday')
    expect((body as Pipeline).steps.map((s) => [s.verb, s.kind, s.does, s.passes])).toEqual([
      ['Prompt 1', 'prompt', prompts[0], ''],
      ['Prompt 2', 'prompt', prompts[1], ''],
    ])
    expect(helper.claude).not.toHaveBeenCalled()
  })

  it.each([
    ['no prompts', { prompts: [] }],
    ['a prompt over 2000', { prompts: ['x'.repeat(2001)] }],
    ['a title that is not text', { prompts: ['ok'], title: 1 }],
  ])('answers 400 prompts for %s', async (_case, body) => {
    const helper = noClaude()
    expect(await route(request('POST', body), '/pipeline', helper)).toEqual([400, { error: 'prompts' }])
    expect(helper.claude).not.toHaveBeenCalled()
  })
})

// TC-009 and TC-011 (R-008, D-5): Turn on writes one LaunchAgent and loads it; Turn off unloads and
// removes it. A stand-in launchctl logs its calls in the test's own LaunchAgents folder.
describe('schedule routes', () => {
  const fixtures = new URL('../../e2e/fixtures/', import.meta.url).pathname
  const saved = { ...process.env }
  let agents: string
  const log = async () => (await readFile(join(agents, 'launchctl.log'), 'utf8')).trim().split('\n')
  const jobs = async () => (await readdir(agents)).filter((name) => name.endsWith('.plist'))

  beforeEach(async () => {
    agents = await mkdtemp(join(tmpdir(), 'commonplace-agents-'))
    Object.assign(process.env, { COMMONPLACE_LAUNCHCTL: `${fixtures}fake-launchctl.mjs`, COMMONPLACE_LAUNCH_AGENTS: agents, COMMONPLACE_CLAUDE: `${fixtures}fake-claude.mjs` })
  })
  afterEach(async () => {
    process.env = { ...saved }
    await rm(agents, { recursive: true, force: true })
  })

  async function savedRecipe() {
    const helper = helperAnswering(linkedIn)
    const recipe = await helper.store.saveRecipe(linkedIn as Pipeline, {})
    return { helper, id: recipe.id }
  }

  it('TC-009: turns a schedule on with one plist and bootout then bootstrap, and off again', async () => {
    const { helper, id } = await savedRecipe()
    const [status, body] = await route(request('PUT', { days: [4, 1], time: '08:30' }), `/saved/${id}/schedule`, helper)

    expect(status).toBe(200)
    expect((body as { schedule?: unknown }).schedule).toEqual({ days: [1, 4], time: '08:30' })
    expect((await helper.store.getRecipe(id))?.schedule).toEqual({ days: [1, 4], time: '08:30' })
    const label = `com.commonplace.recipe.${id}`
    const file = join(agents, `${label}.plist`)
    expect(await jobs()).toEqual([`${label}.plist`])
    expect((await stat(file)).mode & 0o777).toBe(0o644)
    const xml = await readFile(file, 'utf8')
    expect(xml.match(/<key>Weekday<\/key>/g)).toHaveLength(2)
    expect(xml).toContain(`<string>${process.execPath}</string>`)
    expect(xml).toContain(`<key>COMMONPLACE_CLAUDE</key><string>${fixtures}fake-claude.mjs</string>`)
    expect(xml).toContain(`<key>COMMONPLACE_HOME</key><string>${home}</string>`)
    const domain = `gui/${process.getuid?.()}`
    expect(await log()).toEqual([`bootout ${domain}/${label}`, `bootstrap ${domain} ${file}`])

    const [offStatus, off] = await route(request('DELETE', {}), `/saved/${id}/schedule`, helper)
    expect(offStatus).toBe(200)
    expect(off).not.toHaveProperty('schedule')
    expect((await helper.store.getRecipe(id))?.schedule).toBeUndefined()
    expect(await jobs()).toEqual([])
    expect((await log()).at(-1)).toBe(`bootout ${domain}/${label}`)
  })

  it('TC-011: when bootstrap fails, answers 500 launchd, leaves no plist and saves no schedule', async () => {
    process.env.COMMONPLACE_LAUNCHCTL_FAIL = 'bootstrap'
    const { helper, id } = await savedRecipe()
    const [status, body] = await route(request('PUT', { days: [1], time: '09:00' }), `/saved/${id}/schedule`, helper)

    expect([status, body]).toEqual([500, { error: 'launchd' }])
    expect(await jobs()).toEqual([])
    expect((await helper.store.getRecipe(id))?.schedule).toBeUndefined()
  })

  // Review R-18: changing a schedule that was on takes the old job down first, so a failed change
  // turns the schedule off rather than leaving the card "On" with no job.
  it('turns the schedule off when changing it fails, leaving no job', async () => {
    const { helper, id } = await savedRecipe()
    await route(request('PUT', { days: [1], time: '09:00' }), `/saved/${id}/schedule`, helper)
    process.env.COMMONPLACE_LAUNCHCTL_FAIL = 'bootstrap'
    vi.spyOn(console, 'error').mockImplementation(() => {})

    expect(await route(request('PUT', { days: [2], time: '10:00' }), `/saved/${id}/schedule`, helper)).toEqual([500, { error: 'launchd' }])
    expect((await helper.store.getRecipe(id))?.schedule).toBeUndefined()
    expect(await jobs()).toEqual([])
  })

  // Review R-21: only "not loaded" is ignored from bootout; any other failure answers 500 launchd.
  it('ignores bootout for a job that is not loaded, and reports any other bootout failure', async () => {
    const { helper, id } = await savedRecipe()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    process.env.COMMONPLACE_LAUNCHCTL_FAIL = 'bootout:3'
    expect((await route(request('PUT', { days: [1], time: '09:00' }), `/saved/${id}/schedule`, helper))[0]).toBe(200)
    process.env.COMMONPLACE_LAUNCHCTL_FAIL = 'bootout:5'
    expect(await route(request('DELETE', {}), `/saved/${id}/schedule`, helper)).toEqual([500, { error: 'launchd' }])
  })

  // Review D-1: a bootout that fails still takes the plist away, so no job loads at the next login.
  it('leaves no plist when bootout fails on turning on or off', async () => {
    const { helper, id } = await savedRecipe()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    process.env.COMMONPLACE_LAUNCHCTL_FAIL = 'bootout:5'
    expect(await route(request('PUT', { days: [1], time: '09:00' }), `/saved/${id}/schedule`, helper)).toEqual([500, { error: 'launchd' }])
    expect(await jobs()).toEqual([])
    expect((await helper.store.getRecipe(id))?.schedule).toBeUndefined()
  })

  // Review D-6: a failure before the old job is touched keeps the schedule that works.
  it('keeps a working schedule when Claude Code is not found for the change', async () => {
    const { helper, id } = await savedRecipe()
    await route(request('PUT', { days: [1], time: '09:00' }), `/saved/${id}/schedule`, helper)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    process.env.COMMONPLACE_CLAUDE = join(agents, 'gone', 'claude')
    expect(await route(request('PUT', { days: [2], time: '10:00' }), `/saved/${id}/schedule`, helper)).toEqual([500, { error: 'launchd' }])
    expect((await helper.store.getRecipe(id))?.schedule).toEqual({ days: [1], time: '09:00' })
    expect(await jobs()).toEqual([`com.commonplace.recipe.${id}.plist`])
  })

  it('answers 400 for a bad schedule and 404 for an unknown recipe, and touches launchd for neither', async () => {
    const { helper, id } = await savedRecipe()
    expect((await route(request('PUT', { days: [], time: '09:00' }), `/saved/${id}/schedule`, helper))[0]).toBe(400)
    const unknown = '0f8fad5b-d9cb-469f-a165-70867728950e'
    expect((await route(request('PUT', { days: [1], time: '09:00' }), `/saved/${unknown}/schedule`, helper))[0]).toBe(404)
    expect((await route(request('DELETE', {}), `/saved/${unknown}/schedule`, helper))[0]).toBe(404)
    expect((await route(request('PUT', { days: [1], time: '09:00' }), '/saved/../x/schedule', helper))[0]).toBe(404)
    // Review R-11: 36 characters of hex and dashes is not an id unless it is a UUID.
    expect((await route(request('PUT', { days: [1], time: '09:00' }), `/saved/${'-'.repeat(36)}/schedule`, helper))[0]).toBe(404)
    expect((await route(request('GET', {}), `/runs/${'a'.repeat(36)}`, helper))[0]).toBe(404)
    expect(await jobs()).toEqual([])
  })
})

// TC-002 and TC-005 (R-006, R-011, D-9, GD-007): an edit is the whole pipeline, checked like Claude
// Code's own and classified; inputs and the schedule stay.
describe('PUT /saved/:id', () => {
  const savedJobs = {
    title: 'Apply to saved jobs',
    summary: 'Apply to the jobs I saved this week.',
    schedule: '',
    inputs: [{ name: 'Role', question: 'Which role?', kind: 'text' }],
    steps: [
      { verb: 'list saved jobs', does: 'Open my saved jobs on Naukri and list them.', kind: 'automatic', repeats: false, passes: 'saved jobs' },
      { verb: 'apply', does: 'Submit an application to each saved job.', kind: 'automatic', repeats: false, passes: '' },
    ],
  }
  const step = (changes: object) => ({ ...savedJobs.steps[0], ...changes })

  async function saved() {
    const helper = helperAnswering(linkedIn)
    const recipe = await helper.store.saveRecipe(linkedIn as Pipeline, { Role: 'Data Analyst' })
    await helper.store.setSchedule(recipe.id, { days: [1], time: '09:00' })
    return { helper, id: recipe.id }
  }

  it('TC-002: saves GD-007 classified, the submitting pipe raised, and keeps inputs and schedule', async () => {
    const { helper, id } = await saved()
    const [status, body] = await route(request('PUT', { pipeline: savedJobs }), `/saved/${id}`, helper)

    expect(status).toBe(200)
    const kinds = (r: { pipeline: Pipeline }) => r.pipeline.steps.map((s) => [s.kind, s.raisedBy])
    expect(kinds(body as { pipeline: Pipeline })).toEqual([
      ['automatic', undefined],
      ['asks', 'apply'], // the verb is a changing word too, and comes first
    ])
    const stored = await helper.store.getRecipe(id)
    expect(stored && kinds(stored)).toEqual([
      ['automatic', undefined],
      ['asks', 'apply'], // the verb is a changing word too, and comes first
    ])
    expect(stored?.inputs).toEqual({ Role: 'Data Analyst' })
    expect(stored?.schedule).toEqual({ days: [1], time: '09:00' })
    expect(stored?.pipeline.title).toBe('Apply to saved jobs')
  })

  it.each([
    ['an empty does', 'steps.0.does', { steps: [step({ does: '' }), savedJobs.steps[1]] }],
    ['a blank verb', 'steps.1.verb', { steps: [savedJobs.steps[0], { ...savedJobs.steps[1], verb: '   ' }] }],
    ['a 301-character verb', 'steps.0.verb', { steps: [step({ verb: 'x'.repeat(301) })] }],
    ['13 pipes', 'steps', { steps: Array.from({ length: 13 }, () => savedJobs.steps[0]) }],
    ['a bad kind', 'steps.0.kind', { steps: [step({ kind: 'delete' })] }],
  ])('TC-005: %s answers 400 naming %s and changes nothing', async (_, field, changes) => {
    const { helper, id } = await saved()
    const [status, body] = await route(request('PUT', { pipeline: { ...savedJobs, ...changes } }), `/saved/${id}`, helper)

    expect([status, body]).toEqual([400, { error: 'pipeline', field }])
    expect((await helper.store.getRecipe(id))?.pipeline.title).toBe('Weekly LinkedIn post')
  })

  // TC-SEC-14 (F-15): only a prompt pipe may hold a long prompt; turned Automatic it must fit 300
  // characters, and then the keyword classifier runs on it.
  it('TC-SEC-14: a prompt pipe turned Automatic with a long does is refused; short, it is classified', async () => {
    const { helper, id } = await saved()
    const long = step({ kind: 'automatic', does: 'x'.repeat(2000) })
    expect(await route(request('PUT', { pipeline: { ...savedJobs, steps: [long] } }), `/saved/${id}`, helper)).toEqual([400, { error: 'pipeline', field: 'steps.0.does' }])
    const short = step({ kind: 'automatic', verb: 'share', does: 'Share it with the team.' })
    const [status, body] = await route(request('PUT', { pipeline: { ...savedJobs, steps: [short] } }), `/saved/${id}`, helper)
    expect([status, (body as { pipeline: Pipeline }).pipeline.steps[0]?.kind]).toEqual([200, 'asks'])
  })

  it('answers 404 for a recipe that is gone or an id that is not one', async () => {
    const { helper } = await saved()
    expect((await route(request('PUT', { pipeline: savedJobs }), '/saved/0f8fad5b-d9cb-469f-a165-70867728950e', helper))[0]).toBe(404)
    expect((await route(request('PUT', { pipeline: savedJobs }), '/saved/..%2f..%2fx', helper))[0]).toBe(404)
  })
})

// TC-012 (R-008, UF-007, D-14): deleting a recipe, or everything, removes its launchd job too, jobs
// before files, so no job is left pointing at a recipe that is gone.
describe('delete routes', () => {
  const fixtures = new URL('../../e2e/fixtures/', import.meta.url).pathname
  const saved = { ...process.env }
  let agents: string
  const jobs = async () => (await readdir(agents)).filter((name) => name.endsWith('.plist'))
  const log = async () => (await readFile(join(agents, 'launchctl.log'), 'utf8')).trim().split('\n')
  const exists = (path: string) => stat(path).then(() => true, () => false)

  beforeEach(async () => {
    agents = await mkdtemp(join(tmpdir(), 'commonplace-agents-'))
    Object.assign(process.env, { COMMONPLACE_LAUNCHCTL: `${fixtures}fake-launchctl.mjs`, COMMONPLACE_LAUNCH_AGENTS: agents, COMMONPLACE_CLAUDE: `${fixtures}fake-claude.mjs` })
  })
  afterEach(async () => {
    process.env = { ...saved }
    await rm(agents, { recursive: true, force: true })
  })

  async function scheduled(helper: Helper) {
    const recipe = await helper.store.saveRecipe(linkedIn as Pipeline, {})
    await route(request('PUT', { days: [1], time: '09:00' }), `/saved/${recipe.id}/schedule`, helper)
    await helper.store.saveRun({ id: '11111111-2222-4333-8444-555555555555', recipeId: recipe.id, at: '2026-12-05T00:00:00Z', status: 'done', step: 0, found: ['x'] } as never)
    return recipe.id
  }

  it('DELETE /saved/:id boots out and removes its job, then its recipe and runs; others stay', async () => {
    const helper = helperAnswering(linkedIn)
    const id = await scheduled(helper)
    const other = await scheduled(helper)

    expect(await route(request('DELETE', {}), `/saved/${id}`, helper)).toEqual([200, {}])
    expect(await jobs()).toEqual([`com.commonplace.recipe.${other}.plist`])
    expect((await log()).at(-1)).toBe(`bootout gui/${process.getuid?.()}/com.commonplace.recipe.${id}`)
    expect(await exists(join(home, 'recipes', `${id}.json`))).toBe(false)
    expect(await exists(join(home, 'runs', id))).toBe(false)
    expect((await helper.store.listRecipes()).map((r) => r.id)).toEqual([other])
  })

  // Review D-1: a bootout failure answers 500 launchd, not 500 internal, and its plist still goes.
  it('DELETE /saved/:id answers 500 launchd when bootout fails, keeping the recipe and removing the job file', async () => {
    const helper = helperAnswering(linkedIn)
    const id = await scheduled(helper)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    process.env.COMMONPLACE_LAUNCHCTL_FAIL = 'bootout:5'
    expect(await route(request('DELETE', {}), `/saved/${id}`, helper)).toEqual([500, { error: 'launchd' }])
    expect(await helper.store.getRecipe(id)).toBeDefined()
    expect(await jobs()).toEqual([])
    await scheduled(helperAnswering(linkedIn)) // turned on while bootout fails: no job, so add one by hand
    await writeFile(join(agents, `com.commonplace.recipe.${id}.plist`), 'stale')
    expect(await route(request('DELETE', {}), '/saved', helper)).toEqual([500, { error: 'launchd' }])
    expect(await helper.store.listRecipes()).toHaveLength(2)
  })

  it('DELETE /saved/:id answers 404 for a recipe that is not there', async () => {
    const helper = helperAnswering(linkedIn)
    expect((await route(request('DELETE', {}), '/saved/0f8fad5b-d9cb-469f-a165-70867728950e', helper))[0]).toBe(404)
  })

  it('DELETE /saved removes every job, even one whose recipe is gone, before the files', async () => {
    const helper = helperAnswering(linkedIn)
    await scheduled(helper)
    await scheduled(helper)
    await writeFile(join(agents, 'com.commonplace.recipe.0f8fad5b-d9cb-469f-a165-70867728950e.plist'), 'stale')
    await writeFile(join(agents, 'com.other.app.plist'), 'not ours')
    const homeExisted: boolean[] = []
    const removeAll = helper.launchd.removeAll
    helper.launchd.removeAll = async () => {
      homeExisted.push(await exists(home))
      await removeAll()
    }

    expect(await route(request('DELETE', {}), '/saved', helper)).toEqual([200, {}])
    expect(homeExisted).toEqual([true])
    expect(await jobs()).toEqual(['com.other.app.plist'])
    expect(await exists(home)).toBe(false)
  })

  it('DELETE /saved keeps the files when the jobs could not be removed', async () => {
    const helper = helperAnswering(linkedIn)
    await scheduled(helper)
    helper.launchd.removeAll = async () => {
      throw new Error('agents folder unreadable')
    }
    await expect(route(request('DELETE', {}), '/saved', helper)).rejects.toThrow('agents folder unreadable')
    expect(await helper.store.listRecipes()).toHaveLength(1)
  })
})

// TC-018, TC-015, TC-SEC-02 (R-010, D-13, D-20, security F-4): the tab's count, one answer per
// pause, and only an explicit yes runs the asking pipe.
describe('runs', () => {
  const asksFirst: Pipeline = { ...linkedIn, steps: [{ verb: 'post it', does: 'Post it on LinkedIn.', kind: 'asks', repeats: false, passes: '', raisedBy: 'post' }] }
  const waitingRun = async (helper: Helper) => {
    const recipe = await helper.store.saveRecipe(asksFirst, {})
    const [, started] = await route(request('POST', { recipeId: recipe.id }), '/runs', helper)
    const { id } = started as { id: string }
    await vi.waitFor(async () => expect((await helper.runs.get(id))?.status).toBe('waiting'))
    return { id, recipeId: recipe.id }
  }

  it('TC-018 GET /runs?status=waiting lists the waiting runs with their recipe and since when', async () => {
    const helper = helperAnswering(linkedIn)
    const { id, recipeId } = await waitingRun(helper)
    const [status, body] = await route(request('GET', {}, '/api/recipes/runs?status=waiting'), '/runs', helper)
    expect(status).toBe(200)
    expect(body).toEqual([expect.objectContaining({ id, recipeId, status: 'waiting', waitingSince: expect.any(String), asking: { verb: 'post it', does: 'Post it on LinkedIn.', raisedBy: 'post' } })])
    expect((await route(request('GET', {}, '/api/recipes/runs'), '/runs', helper))[0]).toBe(400)
  })

  // Review R-9 (D-7): one run per recipe at a time, from the app as from a schedule.
  it('refuses to start a recipe that has a run going or waiting, with 409', async () => {
    const helper = helperAnswering(linkedIn)
    const { recipeId } = await waitingRun(helper)
    expect(await route(request('POST', { recipeId }), '/runs', helper)).toEqual([409, { error: 'running' }])
    expect(await helper.store.listRuns()).toHaveLength(1)
  })

  it('TC-015 answers once: the second answer gets 409', async () => {
    const helper = helperAnswering(linkedIn)
    const { id } = await waitingRun(helper)
    expect((await route(request('POST', { allow: true }), `/runs/${id}/answer`, helper))[0]).toBe(200)
    expect((await route(request('POST', { allow: true }), `/runs/${id}/answer`, helper))[0]).toBe(409)
    // The resumed run writes its end in the background; let it, before the folder is removed.
    await vi.waitFor(async () => expect((await helper.runs.get(id))?.status).not.toBe('running'))
  })

  it('TC-SEC-02 anything but allow === true stops the run; it never runs the pipe', async () => {
    let spawned = 0
    const helper = helperAnswering(linkedIn)
    helper.runs = new Runs(async () => (spawned++, '{}'), helper.store)
    const { id } = await waitingRun(helper)
    expect((await route(request('POST', { allow: 'true' }), `/runs/${id}/answer`, helper))[0]).toBe(200)
    expect(await helper.runs.get(id)).toMatchObject({ status: 'stopped', reason: 'Stopped at your no' })
    expect(spawned).toBe(0)
  })
})

// Review R-13 and R-19: a document must be what it says it is, and a bad name is the caller's error.
describe('documents', () => {
  const pdf = (text: string) => `data:application/pdf;base64,${Buffer.from(text).toString('base64')}`

  it('saves a PDF that starts like one and refuses one that does not', async () => {
    const helper = helperAnswering(linkedIn)
    expect((await route(request('PUT', { data: pdf('%PDF-1.7 ...'), fileName: 'cv.pdf' }), '/documents/Resume', helper))[0]).toBe(200)
    expect(await route(request('PUT', { data: pdf('MZ not a pdf'), fileName: 'cv.pdf' }), '/documents/Resume', helper)).toEqual([400, { error: 'a PDF, text or Markdown file' }])
  })

  it('answers 400 for a name with a malformed % escape', async () => {
    expect(await route(request('GET', {}), '/documents/%E0%A4%A', helperAnswering(linkedIn))).toEqual([400, { error: 'name' }])
  })
})
