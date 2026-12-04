import { mkdtemp, readdir, rm } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Claude } from './claude'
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
  return { claude, store, runs: new Runs(claude) }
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
