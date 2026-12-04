import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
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

function request(method: string, body: object): IncomingMessage {
  return Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), { method }) as unknown as IncomingMessage
}

let home: string
const helperAnswering = (structured: unknown): Helper => {
  const claude: Claude = async () => JSON.stringify({ structured_output: structured })
  const store = new RecipeStore(home)
  return { claude, store, runs: new Runs(claude), launchd: launchd(home) }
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

  it('answers 400 for a bad schedule and 404 for an unknown recipe, and touches launchd for neither', async () => {
    const { helper, id } = await savedRecipe()
    expect((await route(request('PUT', { days: [], time: '09:00' }), `/saved/${id}/schedule`, helper))[0]).toBe(400)
    const unknown = '0f8fad5b-d9cb-469f-a165-70867728950e'
    expect((await route(request('PUT', { days: [1], time: '09:00' }), `/saved/${unknown}/schedule`, helper))[0]).toBe(404)
    expect((await route(request('DELETE', {}), `/saved/${unknown}/schedule`, helper))[0]).toBe(404)
    expect((await route(request('PUT', { days: [1], time: '09:00' }), '/saved/../x/schedule', helper))[0]).toBe(404)
    expect(await jobs()).toEqual([])
  })
})
