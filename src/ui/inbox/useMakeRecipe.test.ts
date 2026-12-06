// TC-028, TC-029 (R-003, D-14, D-22, F-14): Make a recipe sends the draft's Text as edited, never
// the image; Save makes the recipe and then keeps the draft. The network is the boundary stubbed here.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HELPER_MISSING } from '../../recipes/api'
import type { Pipeline } from '../../recipes/pipeline'
import { makeRecipeFromPrompts, makeRecipeFromText, MAKE_FAILED, NO_STEPS, RECIPE_SAVED, saveRecipeAndKeep } from './useMakeRecipe'

afterEach(() => vi.unstubAllGlobals())

const ID = '11111111-1111-4111-8111-111111111111'
const savedJobs: Pipeline = {
  title: 'Saved jobs',
  summary: 'List the jobs I saved on Naukri.',
  schedule: '',
  inputs: [],
  steps: [{ verb: 'list saved jobs', does: 'Open my saved jobs on Naukri and list them.', kind: 'automatic', repeats: false, passes: '' }],
}
const asNote = { id: ID, asPrompts: false }
const edits = { title: 'About FAKERECIPE', text: 'FAKERECIPE\nOpen my saved jobs and summarise', tags: ['screenshot'], urls: [] }

type Call = { method: string; path: string; body: unknown }
function answer(byPath: (path: string) => Response): Call[] {
  const calls: Call[] = []
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    calls.push({ method: String(init.method), path, body: init.body ? JSON.parse(String(init.body)) : undefined })
    return byPath(path)
  })
  return calls
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

describe('makeRecipeFromText', () => {
  // GD-001 and GD-013 are recipe screenshots; what is sent is their Text as the reviewer left it.
  it.each([
    ['GD-001', '1. Turn on Open to Work\n2. Post weekly\n3. Message two recruiters a day'],
    ['GD-013', 'Naukri profile tips\nUpdate your headline\nAdd skills from the ads'],
  ])('sends the edited Text of a %s draft and no image, and answers the pipeline', async (_case, text) => {
    const calls = answer(() => json(savedJobs))
    expect(await makeRecipeFromText(`${text} and summarise`)).toEqual({ ok: true, pipeline: savedJobs })
    expect(calls).toEqual([{ method: 'POST', path: '/api/recipes/pipeline', body: { text: `${text} and summarise` } }])
  })

  it.each([
    ['422 not-a-recipe', () => json({ error: 'not-a-recipe' }, 422), NO_STEPS],
    ['502', () => json({ error: 'Claude Code did not return a pipeline' }, 502), MAKE_FAILED],
    ['500', () => json({}, 500), MAKE_FAILED],
    ['no helper', () => new Response('not found', { status: 404 }), HELPER_MISSING],
  ])('%s answers the message to show, and nothing else is called', async (_case, response, message) => {
    const calls = answer(response)
    expect(await makeRecipeFromText('make my life easier')).toEqual({ ok: false, message })
    expect(calls).toHaveLength(1)
  })

  it('uses the spec wording for a refusal', () => {
    expect(NO_STEPS).toBe('Claude found no steps to make a recipe from. You can edit the text and try again.')
    expect(MAKE_FAILED).toBe("Couldn't make a recipe: Claude Code didn't answer. Try again.")
  })
})

// TC-030 (R-005, D-21): a prompt set sends its prompts and title, never its Text or image.
describe('makeRecipeFromPrompts', () => {
  it('sends the prompts and the title, and answers the pipeline', async () => {
    const calls = answer(() => json(savedJobs))
    expect(await makeRecipeFromPrompts(['Summarise my week', 'Plan Monday'], 'Monday')).toEqual({ ok: true, pipeline: savedJobs })
    expect(calls).toEqual([{ method: 'POST', path: '/api/recipes/pipeline', body: { prompts: ['Summarise my week', 'Plan Monday'], title: 'Monday' } }])
  })

  it('answers the failure message for a refused shape', async () => {
    answer(() => json({ error: 'prompts' }, 400))
    expect(await makeRecipeFromPrompts([], 'Monday')).toEqual({ ok: false, message: MAKE_FAILED })
  })
})

describe('saveRecipeAndKeep', () => {
  it('keeps a prompt set as prompts after saving its recipe', async () => {
    const calls = answer((path) => (path === '/api/recipes/saved' ? json({ id: 'r1', pipeline: savedJobs, inputs: {} }) : json({ ok: true, noteId: 'n1' })))
    expect(await saveRecipeAndKeep({ id: ID, asPrompts: true }, edits, savedJobs, {})).toEqual({ ok: true, noteId: 'n1' })
    expect(calls[1]?.body).toMatchObject({ asPrompts: true })
  })

  it('saves the recipe first, then keeps the draft as a note', async () => {
    const calls = answer((path) => (path === '/api/recipes/saved' ? json({ id: 'r1', pipeline: savedJobs, inputs: {} }) : json({ ok: true, noteId: 'n1' })))
    expect(await saveRecipeAndKeep(asNote, edits, savedJobs, {})).toEqual({ ok: true, noteId: 'n1' })
    expect(calls.map(({ method, path }) => `${method} ${path}`)).toEqual(['POST /api/recipes/saved', `POST /api/store/drafts/${ID}/keep`])
    expect(calls[0]?.body).toEqual({ pipeline: savedJobs, inputs: {} })
    expect(calls[1]?.body).toMatchObject({ asPrompts: false, fields: { text: edits.text } })
  })

  it('keeps nothing when the recipe could not be saved', async () => {
    const calls = answer(() => json({}, 500))
    const result = await saveRecipeAndKeep(asNote, edits, savedJobs, {})
    expect(result.ok).toBe(false)
    expect(calls).toHaveLength(1)
  })

  // F-14: the draft was discarded elsewhere while the user reviewed; the recipe still exists.
  it('says the recipe was saved when the draft is gone by the time it is kept', async () => {
    answer((path) => (path === '/api/recipes/saved' ? json({ id: 'r1', pipeline: savedJobs, inputs: {} }) : json({ ok: false, reason: 'missing', message: 'gone' })))
    expect(await saveRecipeAndKeep(asNote, edits, savedJobs, {})).toEqual({ ok: false, message: RECIPE_SAVED })
    expect(RECIPE_SAVED).toBe('The recipe was saved.')
  })
})
