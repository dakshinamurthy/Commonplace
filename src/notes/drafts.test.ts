import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeDb, getDb } from './db'
import { discardDraft, keepDraft, listDrafts, saveDraft, updateDraftIfExists } from './drafts'
import { getAttachment, getNote } from './notes'
import type { Attachment, Draft } from './types'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

const EDITS = {
  title: 'Agent guide',
  text: 'Edited body',
  tags: ['AI-Coding', ' demo ', 'ai-coding', ''],
  urls: ['https://example.com/guide'],
}

function aDraft(id = 'd1'): { draft: Draft; attachment: Attachment } {
  const attachment: Attachment = { id: `a-${id}`, data: new Blob(['png bytes'], { type: 'image/png' }), mime: 'image/png' }
  const draft: Draft = {
    id,
    attachmentId: attachment.id,
    ocrText: '',
    urls: [],
    ocrStatus: 'done',
    capturedAt: '2026-12-01T14:02:00.000Z',
  }
  return { draft, attachment }
}

async function count(store: 'drafts' | 'notes' | 'attachments'): Promise<number> {
  return (await getDb()).count(store)
}

// A fresh in-memory database for every test.
beforeEach(async () => {
  await closeDb()
  globalThis.indexedDB = new IDBFactory()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('TC-018 keepDraft', () => {
  it('turns a draft into a note with the edited fields, the attachment and capturedAt', async () => {
    const { draft, attachment } = aDraft()
    await saveDraft(draft, attachment)

    const result = await keepDraft('d1', EDITS)

    if (!result.ok) throw new Error(`keepDraft failed: ${result.message}`)
    const note = await getNote(result.noteId)
    expect(result.noteId).toMatch(UUID)
    expect(note).toMatchObject({
      id: result.noteId,
      title: 'Agent guide',
      text: 'Edited body',
      tags: ['ai-coding', 'demo'],
      urls: ['https://example.com/guide'],
      attachmentId: 'a-d1',
      capturedAt: '2026-12-01T14:02:00.000Z',
    })
    expect(new Date(note?.updatedAt ?? '').toISOString()).toBe(note?.updatedAt)
    expect(await listDrafts()).toEqual([])
    expect((await getAttachment('a-d1'))?.mime).toBe('image/png')
  })

  it('calls an empty title "Untitled"', async () => {
    const { draft, attachment } = aDraft()
    await saveDraft(draft, attachment)

    const result = await keepDraft('d1', { ...EDITS, title: '   ' })

    if (!result.ok) throw new Error(result.message)
    expect((await getNote(result.noteId))?.title).toBe('Untitled')
  })

  it('writes drafts, notes and attachments in one readwrite transaction (M-10)', async () => {
    const { draft, attachment } = aDraft()
    await saveDraft(draft, attachment)
    const transaction = vi.spyOn(IDBDatabase.prototype, 'transaction')

    await keepDraft('d1', EDITS)

    expect(transaction).toHaveBeenCalledTimes(1)
    const [stores, mode] = transaction.mock.calls[0] ?? []
    expect([...(stores as string[])].sort()).toEqual(['attachments', 'drafts', 'notes'])
    expect(mode).toBe('readwrite')
  })

  it('keeps a draft exactly once when Keep runs twice', async () => {
    const { draft, attachment } = aDraft()
    await saveDraft(draft, attachment)

    const [first, second] = await Promise.all([keepDraft('d1', EDITS), keepDraft('d1', EDITS)])

    expect([first.ok, second.ok].sort()).toEqual([false, true])
    expect(await count('notes')).toBe(1)
  })

  it('reports a draft that no longer exists', async () => {
    const result = await keepDraft('gone', EDITS)

    expect(result).toEqual({ ok: false, reason: 'missing', message: 'This draft no longer exists.' })
    expect(await count('notes')).toBe(0)
  })

  it('refuses a title over 200 characters and leaves the draft as it was', async () => {
    const { draft, attachment } = aDraft()
    await saveDraft(draft, attachment)

    const result = await keepDraft('d1', { ...EDITS, title: 'x'.repeat(201) })

    expect(result).toEqual({ ok: false, reason: 'invalid', message: 'Title can be at most 200 characters.' })
    expect(await listDrafts()).toEqual([draft])
    expect(await count('notes')).toBe(0)
  })
})

describe('TC-018 discardDraft', () => {
  it('removes the draft and its image in one transaction', async () => {
    const { draft, attachment } = aDraft()
    await saveDraft(draft, attachment)
    const transaction = vi.spyOn(IDBDatabase.prototype, 'transaction')

    await discardDraft('d1')

    expect(transaction).toHaveBeenCalledTimes(1)
    const [stores, mode] = transaction.mock.calls[0] ?? []
    expect([...(stores as string[])].sort()).toEqual(['attachments', 'drafts'])
    expect(mode).toBe('readwrite')
    expect(await count('drafts')).toBe(0)
    expect(await count('attachments')).toBe(0)
  })

  it('leaves other drafts and their images alone', async () => {
    const [one, two] = [aDraft('d1'), aDraft('d2')]
    await saveDraft(one.draft, one.attachment)
    await saveDraft(two.draft, two.attachment)

    await discardDraft('d1')

    expect((await listDrafts()).map((d) => d.id)).toEqual(['d2'])
    expect(await count('attachments')).toBe(1)
  })

  it('does nothing for a draft that is already gone', async () => {
    await expect(discardDraft('gone')).resolves.toBeUndefined()
  })
})

// M-10: an OCR result is written only if the draft is still there, read and written in one transaction.
describe('TC-SEC-010 updateDraftIfExists', () => {
  it('writes the OCR fields into the draft and leaves the others as they were', async () => {
    const { draft, attachment } = aDraft()
    await saveDraft({ ...draft, ocrStatus: 'pending' }, attachment)

    const written = await updateDraftIfExists('d1', { ocrText: 'Agent guide', urls: ['https://example.com/'], ocrStatus: 'done' })

    expect(written).toBe(true)
    expect(await listDrafts()).toEqual([
      { ...draft, ocrText: 'Agent guide', urls: ['https://example.com/'], ocrStatus: 'done' },
    ])
  })

  it('writes nothing, and does not bring the draft back, once it was discarded', async () => {
    const { draft, attachment } = aDraft()
    await saveDraft(draft, attachment)
    await discardDraft('d1')

    const written = await updateDraftIfExists('d1', { ocrText: 'late result', ocrStatus: 'done' })

    expect(written).toBe(false)
    expect(await count('drafts')).toBe(0)
  })

  it('reads and writes in one readwrite transaction on drafts', async () => {
    const { draft, attachment } = aDraft()
    await saveDraft(draft, attachment)
    const transaction = vi.spyOn(IDBDatabase.prototype, 'transaction')

    await updateDraftIfExists('d1', { ocrStatus: 'failed' })

    expect(transaction).toHaveBeenCalledTimes(1)
    expect(transaction.mock.calls[0]).toEqual(['drafts', 'readwrite'])
  })
})
