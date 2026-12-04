import { mkdtemp, readdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Pipeline } from '../../src/recipes/pipeline'
import { documentKey, RecipeStore } from './store'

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

  it('shows the newest finished run as the last run, with every step', async () => {
    const { id } = await store.saveRecipe(pipeline, {})
    await store.saveRun({ id: 'a', recipeId: id, at: '2026-12-04T01:00:00Z', status: 'done', step: 1, found: ['old'] })
    await store.saveRun({ id: 'b', recipeId: id, at: '2026-12-04T02:00:00Z', status: 'stopped', step: 1, found: ['one', 'two'] })
    await store.saveRun({ id: 'c', recipeId: id, at: '2026-12-04T03:00:00Z', status: 'running', step: 0, found: [] })
    expect((await store.getRecipe(id))?.lastRun).toEqual({ at: '2026-12-04T02:00:00Z', outcome: 'stopped', result: 'two', found: ['one', 'two'] })
  })

  it('finds a saved document by name, and hands its path to a run', async () => {
    expect(await store.findDocument('Resume')).toBeUndefined()
    await store.saveDocument('Resume', 'cv.pdf', 'application/pdf', Buffer.from('%PDF'))
    expect(await store.findDocument('resume')).toMatchObject({ fileName: 'cv.pdf' })
    expect(await store.runFiles(pipeline)).toEqual({ folder: join(home, 'documents'), paths: { Resume: join(home, 'documents', 'resume.pdf') } })
  })

  it('deletes every recipe, run and document', async () => {
    const { id } = await store.saveRecipe(pipeline, {})
    await store.saveDocument('Resume', 'cv.pdf', 'application/pdf', Buffer.from('%PDF'))
    await store.deleteAll()
    expect(await store.listRecipes()).toEqual([])
    expect(await store.getRecipe(id)).toBeUndefined()
    expect(await store.findDocument('Resume')).toBeUndefined()
  })

  it('keeps document names inside the documents folder', async () => {
    expect(documentKey('../../etc/passwd')).toBe('etc-passwd')
    await store.saveDocument('../../x', 'x.txt', 'text/plain', Buffer.from('x'))
    expect(await readdir(join(home, 'documents'))).toEqual(['x.json', 'x.txt'])
  })
})
