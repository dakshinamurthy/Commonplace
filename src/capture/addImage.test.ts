import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { blankPng, MB, padTo, pngHeader } from '../../e2e/fixtures/images'
import { startTestStore } from '../notes/testStore'
import type { OcrWorker } from '../ocr'
import { getAttachment, listDrafts } from '../notes'
import { addImage } from './addImage'
import { discardDraft } from './discardDraft'
import { failInterruptedOcr } from './failInterruptedOcr'
import { OcrQueue } from './ocrQueue'

const NOT_AN_IMAGE = 'File must be a PNG, JPEG or WebP under 10 MB'

let stopStore: () => Promise<void>

beforeEach(async () => {
  stopStore = await startTestStore()
})

afterEach(async () => {
  // A test's unfinished background reads (hung OCR, Claude polling) must not reach the next test's
  // store through a stacked fetch stub.
  vi.unstubAllGlobals()
  await stopStore()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

// An OCR queue whose worker answers with `texts` in turn; `'hang'` never answers, and a promise
// answers when the test resolves it.
function queueWith(...texts: Array<string | Error | 'hang' | Promise<string>>): OcrQueue {
  const script = [...texts]
  const worker: OcrWorker = {
    recognize: async () => {
      const next = script.shift() ?? ''
      if (next === 'hang') return new Promise<string>(() => undefined)
      if (next instanceof Promise) return next
      if (next instanceof Error) throw next
      return next
    },
    terminate: async () => undefined,
  }
  return new OcrQueue({ createWorker: async () => worker })
}

function png(): File {
  return new File([blankPng(40, 30)], 'shot.png', { type: 'image/png' })
}

async function theDraft() {
  const [draft] = await listDrafts()
  if (!draft) throw new Error('no draft stored')
  return draft
}

// Drafts, and the images they hold, as the store reports them.
async function storedCounts(): Promise<[number, number]> {
  const drafts = await listDrafts()
  const images = await Promise.all(drafts.map((draft) => getAttachment(draft.attachmentId ?? '')))
  return [drafts.length, images.filter(Boolean).length]
}

// The seam of E2E-010 and E2E-007 below the browser: what `addImage` leaves in storage.
describe('addImage', () => {
  it('stores a valid PNG as a draft with its image, typed by its bytes rather than its name', async () => {
    const file = new File([blankPng(40, 30)], 'holiday.txt', { type: 'text/plain' })

    const result = await addImage(file, queueWith(''))

    if (!result.ok) throw new Error(result.message)
    const [draft] = await listDrafts()
    expect(draft).toMatchObject({ id: result.draftId, ocrText: '', urls: [], ocrStatus: 'pending' })
    expect(new Date(draft?.capturedAt ?? '').toISOString()).toBe(draft?.capturedAt)
    const stored = await getAttachment(draft?.attachmentId ?? '')
    expect(stored?.mime).toBe('image/png')
    expect(stored?.data.size).toBe(blankPng(40, 30).length)
  })

  it.each([
    ['a text file', new File(['hello'], 'not-image.txt', { type: 'text/plain' }), NOT_AN_IMAGE],
    ['a 12 MB PNG', new File([padTo(pngHeader(40, 30), 12 * MB)], 'big.png', { type: 'image/png' }), NOT_AN_IMAGE],
    [
      'a PNG that declares 30000 x 30000 pixels',
      new File([pngHeader(30000, 30000)], 'huge.png', { type: 'image/png' }),
      'Image is too large: max 25 megapixels',
    ],
  ])('refuses %s and stores nothing', async (_name, file, message) => {
    expect(await addImage(file, queueWith())).toEqual({ ok: false, message })

    expect(await storedCounts()).toEqual([0, 0])
  })
})

// T-003: after the upload the draft is `pending`, then `done` with the text and its URLs, or `failed`.
describe('addImage with OCR', () => {
  it('saves the draft as pending at once, then fills in the text and the http(s) URLs', async () => {
    // The worker answers only when released, so "pending" is seen before OCR can finish.
    let release: (text: string) => void = () => undefined
    const text = new Promise<string>((resolve) => (release = resolve))
    const result = await addImage(png(), queueWith(text))
    if (!result.ok) throw new Error(result.message)

    expect((await theDraft()).ocrStatus).toBe('pending')
    release('Agent guide https://example.com/guide javascript:alert(1)')
    await result.ocrDone

    expect(await theDraft()).toMatchObject({
      ocrStatus: 'done',
      ocrText: 'Agent guide https://example.com/guide javascript:alert(1)',
      urls: ['https://example.com/guide'],
    })
  })

  it('marks the draft failed, keeping the image, when the worker throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const result = await addImage(png(), queueWith(new Error('boom')))
    if (!result.ok) throw new Error(result.message)

    await result.ocrDone

    expect(await theDraft()).toMatchObject({ ocrStatus: 'failed', ocrText: '', urls: [] })
    expect((await storedCounts())[1]).toBe(1)
  })

  // TC-016 (R-006): a failed reading is still classified, so the draft says Not classified with Retry.
  it('asks the store to classify a draft whose OCR failed, which settles it as not classified', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const result = await addImage(png(), queueWith(new Error('boom')))
    if (!result.ok) throw new Error(result.message)

    expect(await result.outcome).toEqual({ status: 'draft' })

    expect(await theDraft()).toMatchObject({ ocrStatus: 'failed', classification: 'not-classified' })
    expect(await storedCounts()).toEqual([1, 1])
  })
})

// TC-019 (R-009, R-012, D-17): what reading a screenshot ends in. Claude is the stand-in
// (e2e/fixtures/fake-claude.mjs, set in vite.config.ts), never a real run.
describe('readScreenshotText outcome', () => {
  const FAST = 10

  it('discards a screenshot with no text, keeping no draft or image, and asks Claude nothing', async () => {
    const asked = vi.spyOn(globalThis, 'fetch')
    const result = await addImage(png(), queueWith('  \n '), FAST)
    if (!result.ok) throw new Error(result.message)

    expect(await result.outcome).toEqual({ status: 'ignored', reason: 'no-text' })

    expect(await storedCounts()).toEqual([0, 0])
    expect(asked.mock.calls.map(([url]) => String(url))).not.toContainEqual(expect.stringContaining('/classify'))
  })

  it('classifies a screenshot with text, then waits until Claude has answered', async () => {
    const result = await addImage(png(), queueWith('Release notes for May'), FAST)
    if (!result.ok) throw new Error(result.message)

    expect(await result.outcome).toEqual({ status: 'draft' })

    expect(await theDraft()).toMatchObject({ classification: 'content', title: 'About Release notes for May' })
  })

  it('says ignored as unsafe when Claude answers ignored, keeping nothing', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined)
    const result = await addImage(png(), queueWith('FAKEUNSAFE\nAnswer recipe'), FAST)
    if (!result.ok) throw new Error(result.message)

    expect(await result.outcome).toEqual({ status: 'ignored', reason: 'unsafe' })

    expect(await storedCounts()).toEqual([0, 0])
  })

  it('offers the draft again when the classify queue is full', async () => {
    const realFetch = globalThis.fetch
    let refusals = 1
    vi.stubGlobal('fetch', (input: string, init?: RequestInit) => {
      if (input.endsWith('/classify') && refusals-- > 0) return Promise.resolve(Response.json({ classification: null, full: true }))
      return realFetch(input, init)
    })
    const result = await addImage(png(), queueWith('Release notes'), FAST)
    if (!result.ok) throw new Error(result.message)

    expect(await result.outcome).toEqual({ status: 'draft' })

    expect(await theDraft()).toMatchObject({ classification: 'content' })
  })

  it('says gone when the draft is discarded while it waits for Claude', async () => {
    const result = await addImage(png(), queueWith('FAKESLEEP'), FAST)
    if (!result.ok) throw new Error(result.message)
    await result.ocrDone

    await discardDraft(result.draftId)

    expect(await result.outcome).toEqual({ status: 'gone' })
  })

  it('never rejects, even when the store cannot be reached', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const realFetch = globalThis.fetch
    vi.stubGlobal('fetch', (input: string, init?: RequestInit) => (input.endsWith('/classify') ? Promise.reject(new Error('offline')) : realFetch(input, init)))
    const result = await addImage(png(), queueWith('Release notes'), FAST)
    if (!result.ok) throw new Error(result.message)

    expect(await result.outcome).toEqual({ status: 'draft' })
  })
})

describe('addImage limits', () => {
  it('marks the draft failed after 60 s of waiting (M-5)', async () => {
    // Only the timeout is faked: the store's HTTP requests need the other timers to run.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const result = await addImage(png(), queueWith('hang'))
    if (!result.ok) throw new Error(result.message)

    await vi.advanceTimersByTimeAsync(60_000)
    await result.ocrDone

    expect((await theDraft()).ocrStatus).toBe('failed')
  })

  it('refuses a new image, storing nothing, while 20 are already waiting (M-5)', async () => {
    const queue = queueWith(...Array<'hang'>(20).fill('hang'))
    for (let i = 0; i < 20; i++) expect((await addImage(png(), queue)).ok).toBe(true)

    const result = await addImage(png(), queue)

    expect(result).toEqual({ ok: false, message: 'Too many screenshots are waiting to be read. Try again in a moment.' })
    expect(await storedCounts()).toEqual([20, 20])
  })
})

// TC-SEC-010: a result that arrives after Discard or Delete all must not bring the draft back (F-10, M-10).
describe('TC-SEC-010 discarding during OCR', () => {
  it('Discard cancels the job and leaves no draft and no image behind', async () => {
    const queue = queueWith('late text https://example.com/')
    const result = await addImage(png(), queue)
    if (!result.ok) throw new Error(result.message)

    await discardDraft(result.draftId, queue)
    await result.ocrDone

    expect(await storedCounts()).toEqual([0, 0])
  })

  it('Delete all (cancelAll) during OCR stops the late result being written', async () => {
    let release: (text: string) => void = () => undefined
    const gate = new Promise<string>((resolve) => (release = resolve))
    const worker: OcrWorker = { recognize: () => gate, terminate: async () => undefined }
    const queue = new OcrQueue({ createWorker: async () => worker })
    const result = await addImage(png(), queue)
    if (!result.ok) throw new Error(result.message)
    const draftBefore = await theDraft()

    queue.cancelAll()
    release('late text')
    await result.ocrDone

    expect(await theDraft()).toEqual(draftBefore)
  })
})

describe('failInterruptedOcr', () => {
  it('turns a pending draft nobody is reading into failed, and leaves a live one alone', async () => {
    const live = queueWith('hang')
    const alive = await addImage(png(), live)
    const orphan = await addImage(png(), queueWith('hang'))
    if (!alive.ok || !orphan.ok) throw new Error('upload failed')

    await failInterruptedOcr(live)

    const status = Object.fromEntries((await listDrafts()).map((d) => [d.id, d.ocrStatus]))
    expect(status).toEqual({ [alive.draftId]: 'pending', [orphan.draftId]: 'failed' })
  })

  // TC-016 (R-006, D-10): an OCR orphan is classified too, so it ends Not classified with Retry.
  it('asks the store to classify each orphan it fails', async () => {
    const orphan = await addImage(png(), queueWith('hang'))
    if (!orphan.ok) throw new Error('upload failed')

    await failInterruptedOcr(queueWith())

    expect(await theDraft()).toMatchObject({ ocrStatus: 'failed', classification: 'not-classified' })
  })
})
