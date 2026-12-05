import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Pipeline } from '../../src/recipes/pipeline'
import { documentKey, RecipeStore, UUID } from './store'

const pipeline: Pipeline = {
  title: 'Naukri',
  summary: 'S',
  schedule: '',
  inputs: [{ name: 'Resume', question: 'Upload your resume', kind: 'file' }],
  steps: [{ verb: 'read', does: 'Read.', kind: 'automatic', repeats: false, passes: '' }],
}

let home: string
let store: RecipeStore
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'store-test-'))
  store = new RecipeStore(home)
})
afterEach(() => rm(home, { recursive: true, force: true }))

describe('RecipeStore', () => {
  it('keeps a recipe on disk, readable by this user only', async () => {
    const saved = await store.saveRecipe(pipeline, { Resume: 'cv.pdf' })
    expect(await new RecipeStore(home).listRecipes()).toEqual([saved])
    expect((await stat(join(home, 'recipes', `${saved.id}.json`))).mode & 0o077).toBe(0)
  })

  it('shows the newest finished run as the last run, with every step and why it ended', async () => {
    const { id } = await store.saveRecipe(pipeline, {})
    const run = (runId: string, at: string, status: string, found: string[], extra = {}) =>
      store.saveRun({ id: runId, recipeId: id, at, trigger: 'app', status, step: 1, found, pipeline, inputs: {}, updatedAt: at, ...extra } as never)
    await run('a', '2026-12-04T01:00:00Z', 'done', ['old'])
    await run('b', '2026-12-04T02:00:00Z', 'stopped', ['one', 'two'], { reason: 'Stopped at your no' })
    await run('c', '2026-12-04T03:00:00Z', 'running', [], { updatedAt: new Date().toISOString() })
    expect((await store.getRecipe(id))?.lastRun).toEqual({ at: '2026-12-04T02:00:00Z', outcome: 'stopped', result: 'two', found: ['one', 'two'], reason: 'Stopped at your no' })
  })

  // R-010 (UF-006): after a reload or a scheduled run, the card finds the run that waits for it.
  it('hands a card the run still going or waiting, and none once it has ended', async () => {
    const { id } = await store.saveRecipe(pipeline, {})
    const now = new Date().toISOString()
    const waiting = { id: '44444444-4444-4444-4444-444444444444', recipeId: id, at: now, trigger: 'schedule', status: 'waiting', step: 0, found: [], pipeline: { ...pipeline, steps: [{ ...pipeline.steps[0], kind: 'asks' }] }, inputs: {}, updatedAt: now, waitingSince: now }
    await store.saveRun(waiting as never)
    expect((await store.getRecipe(id))?.activeRun).toMatchObject({ id: waiting.id, status: 'waiting', trigger: 'schedule', asking: { verb: 'read', does: 'Read.' } })
    await store.saveRun({ ...waiting, status: 'stopped', reason: 'Stopped at your no' } as never)
    expect((await store.getRecipe(id))?.activeRun).toBeUndefined()
  })

  it('finds a saved document by name, and hands its path to a run', async () => {
    expect(await store.findDocument('Resume')).toBeUndefined()
    await store.saveDocument('Resume', 'cv.pdf', 'application/pdf', Buffer.from('%PDF'))
    expect(await store.findDocument('resume')).toMatchObject({ fileName: 'cv.pdf' })
    const documents = await realpath(join(home, 'documents')) // the real path, for Read's rule (R-2)
    expect(await store.runFiles(pipeline)).toEqual({ paths: { Resume: join(documents, 'resume.pdf') } })
  })

  it('deletes every recipe, run and document', async () => {
    const { id } = await store.saveRecipe(pipeline, {})
    await store.saveDocument('Resume', 'cv.pdf', 'application/pdf', Buffer.from('%PDF'))
    await store.deleteAll()
    expect(await store.listRecipes()).toEqual([])
    expect(await store.getRecipe(id)).toBeUndefined()
    expect(await store.findDocument('Resume')).toBeUndefined()
  })

  // Review R-4: a run file is written whole or not at all, and one damaged file doesn't hide the rest.
  it('writes whole files only, and skips a damaged run file with a logged error', async () => {
    const recipe = await store.saveRecipe(pipeline, {})
    const run = { id: '0f8fad5b-d9cb-469f-a165-70867728950e', recipeId: recipe.id, at: '2026-12-05T00:00:00Z', status: 'done', step: 1, found: ['ok'], pipeline, inputs: {}, trigger: 'app' }
    await store.saveRun(run as never)
    const folder = join(home, 'runs', recipe.id)
    expect(await readdir(folder)).toEqual([`${run.id}.json`]) // no temp file left behind
    await mkdir(folder, { recursive: true })
    await writeFile(join(folder, '7c9e6679-7425-40de-944b-e07fc1f90ae7.json'), '{"id": "7c9e6679-74')
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await store.listRuns()).map((r) => r.id)).toEqual([run.id])
    expect(logged).toHaveBeenCalled()
  })

  // Re-review RR-3: two changes to one recipe sent together both land, and a failed write leaves no
  // temp file behind.
  it('keeps both of two changes made to one recipe at once', async () => {
    const recipe = await store.saveRecipe(pipeline, {})
    const edited = { ...pipeline, title: 'Edited' }
    await Promise.all([store.updatePipeline(recipe.id, edited), store.setSchedule(recipe.id, { days: [1], time: '09:00' })])
    const saved = await store.getRecipe(recipe.id)
    expect([saved?.pipeline.title, saved?.schedule]).toEqual(['Edited', { days: [1], time: '09:00' }])
  })

  it('removes the temp file when a write fails', async () => {
    const recipe = await store.saveRecipe(pipeline, {})
    const runId = '0f8fad5b-d9cb-469f-a165-70867728950e'
    const folder = join(home, 'runs', recipe.id)
    await mkdir(join(folder, `${runId}.json`, 'blocker'), { recursive: true }) // rename can't replace a full folder
    await expect(store.saveRun({ id: runId, recipeId: recipe.id } as never)).rejects.toThrow()
    expect(await readdir(folder)).toEqual([`${runId}.json`])
  })

  // Review R-17: each recipe keeps its newest 20 finished runs; a waiting run is never removed.
  it('keeps the newest 20 finished runs of a recipe and every run still waiting', async () => {
    const recipe = await store.saveRecipe(pipeline, {})
    const at = (n: number) => new Date(Date.UTC(2026, 11, 1, 0, n)).toISOString()
    const run = (n: number, status: string) => ({ id: randomUUID(), recipeId: recipe.id, at: at(n), updatedAt: at(n), status, step: 0, found: [], pipeline, inputs: {}, trigger: 'app', ...(status === 'waiting' && { waitingSince: new Date().toISOString() }) })
    const waiting = run(0, 'waiting')
    await store.saveRun(waiting as never)
    const ended = Array.from({ length: 23 }, (_, n) => run(n + 1, 'done'))
    for (const r of ended) await store.saveRun(r as never)
    const kept = (await store.listRuns()).map((r) => r.id)
    expect(kept).toHaveLength(21)
    expect(kept).toContain(waiting.id)
    expect(kept).not.toContain(ended[0]?.id)
    expect(kept).toContain(ended[22]?.id)

    // Review D-7: a long run that started first but ended last is kept, not pruned as it is saved.
    const late = { ...run(0, 'done'), updatedAt: at(99) }
    await store.saveRun(late as never)
    expect((await store.listRuns()).map((r) => r.id)).toContain(late.id)
  })

  it('accepts only a lowercase UUID as an id (review R-11)', () => {
    expect(UUID.test('0f8fad5b-d9cb-469f-a165-70867728950e')).toBe(true)
    for (const id of ['-'.repeat(36), 'a'.repeat(36), '0F8FAD5B-D9CB-469F-A165-70867728950E', '0f8fad5b-d9cb-469f-a165-70867728950']) expect([id, UUID.test(id)]).toEqual([id, false])
  })

  it('keeps document names inside the documents folder', async () => {
    expect(documentKey('../../etc/passwd')).toBe('etc-passwd')
    await store.saveDocument('../../x', 'x.txt', 'text/plain', Buffer.from('x'))
    expect(await readdir(join(home, 'documents'))).toEqual(['x.json', 'x.txt'])
  })
})
