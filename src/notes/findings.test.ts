import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeDb } from './db'
import { keepDraft, saveDraft } from './drafts'
import { saveFindings } from './findings'
import { getNote, updateNote } from './notes'
import type { Attachment, Draft, Findings } from './types'

const FINDINGS: Findings = {
  goal: 'learn agent loops',
  reviewed: 'transcript',
  segment: { start: '10:38', end: '16:40' },
  reference: { url: 'https://example.com/guide', supports: 'the loop diagram' },
  addedValue: 'low',
  offGoal: true,
  claims: [
    { text: '10x faster', timestamp: '12:01', status: 'unverified' },
    { text: 'Uses a queue', timestamp: '02:10', status: 'supported' },
  ],
}

async function aKeptNote(): Promise<string> {
  const attachment: Attachment = { id: 'a1', data: new Blob(['png bytes'], { type: 'image/png' }), mime: 'image/png' }
  const draft: Draft = { id: 'd1', attachmentId: 'a1', ocrText: '', urls: [], ocrStatus: 'done', capturedAt: '2026-12-01T14:02:00.000Z' }
  await saveDraft(draft, attachment)
  const kept = await keepDraft('d1', { title: 'Agent guide', text: 'Body', tags: [], urls: [] })
  if (!kept.ok) throw new Error(`keepDraft failed: ${kept.message}`)
  return kept.noteId
}

beforeEach(async () => {
  await closeDb()
  globalThis.indexedDB = new IDBFactory()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('TC-028 findings are saved on the note', () => {
  it('reads back, after the database is reopened, exactly what was saved', async () => {
    const id = await aKeptNote()

    const result = await saveFindings(id, FINDINGS)

    expect(result.ok).toBe(true)
    await closeDb() // the next read opens the database again, as a reload does
    expect((await getNote(id))?.findings).toEqual(FINDINGS)
  })

  it('accepts every enum value and an mm:ss time', async () => {
    const id = await aKeptNote()
    for (const reviewed of ['metadata', 'transcript', 'footage'] as const) {
      for (const addedValue of ['low', 'high', undefined] as const) {
        const findings: Findings = { goal: 'g', reviewed, addedValue, offGoal: false, claims: [{ text: 't', timestamp: '00:00', status: 'contradicted' }] }
        expect((await saveFindings(id, findings)).ok).toBe(true)
      }
    }
  })

  it('accepts findings with no segment, reference or claims', async () => {
    const id = await aKeptNote()

    const result = await saveFindings(id, { goal: 'g', reviewed: 'metadata', offGoal: false, claims: [] })

    expect(result.ok).toBe(true)
  })

  it('advances updatedAt and keeps the rest of the note', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T14:05:00.000Z'))
    const id = await aKeptNote()
    const before = await getNote(id)
    vi.setSystemTime(new Date('2026-12-02T09:00:00.000Z'))

    await saveFindings(id, FINDINGS)

    const after = await getNote(id)
    expect({ ...after, findings: undefined, updatedAt: undefined }).toEqual({ ...before, findings: undefined, updatedAt: undefined })
    expect(after?.updatedAt).toBe('2026-12-02T09:00:00.000Z')
  })

  it('is kept when the note is edited afterwards', async () => {
    const id = await aKeptNote()
    await saveFindings(id, FINDINGS)

    await updateNote(id, { title: 'Renamed', text: 'Body', tags: [], urls: [] })

    expect((await getNote(id))?.findings).toEqual(FINDINGS)
  })

  it('reports a note that does not exist', async () => {
    const result = await saveFindings('missing-id', FINDINGS)

    expect(result).toEqual({ ok: false, reason: 'missing', message: 'This note no longer exists.' })
  })

  it('stores the reference URL in its checked, normalised form and trims text', async () => {
    const id = await aKeptNote()

    await saveFindings(id, { ...FINDINGS, goal: '  learn agent loops ', reference: { url: 'HTTPS://Example.com', supports: ' a ' } })

    const stored = (await getNote(id))?.findings
    expect(stored?.goal).toBe('learn agent loops')
    expect(stored?.reference).toEqual({ url: 'https://example.com/', supports: 'a' })
  })
})

// The findings half of TC-SEC-012 (M-12): each refusal names the limit and stores nothing.
describe('TC-SEC-012 saveFindings refuses what is over a limit or the wrong shape', () => {
  const claim = (change: object) => ({ text: 't', timestamp: '01:00', status: 'supported', ...change })
  const refusals: [string, Record<string, unknown>, string][] = [
    ['a goal over 500 characters', { goal: 'x'.repeat(501) }, 'Goal can be at most 500 characters.'],
    ['an empty goal', { goal: '  ' }, 'Enter the goal.'],
    ['more than 50 claims', { claims: Array.from({ length: 51 }, () => claim({})) }, 'A note can have at most 50 claims.'],
    ['a claim with no text', { claims: [claim({ text: ' ' })] }, 'Each claim needs its text.'],
    ['a claim over 500 characters', { claims: [claim({ text: 'x'.repeat(501) })] }, 'A claim can be at most 500 characters.'],
    ['a reference.supports over 500 characters', { reference: { url: 'https://example.com', supports: 'x'.repeat(501) } }, 'What the reference supports can be at most 500 characters.'],
    ['a reviewed value outside the list', { reviewed: 'video' }, 'Reviewed must be metadata, transcript or footage.'],
    ['an added value outside the list', { addedValue: 'medium' }, 'Added value must be low or high.'],
    ['an off-goal that is not true or false', { offGoal: 'yes' }, 'Off-goal must be true or false.'],
    ['a claim status outside the list', { claims: [claim({ status: 'maybe' })] }, 'A claim status must be supported, contradicted or unverified.'],
    ['a claim timestamp that is not mm:ss', { claims: [claim({ timestamp: '1:2:3' })] }, 'A claim timestamp must be mm:ss, for example 12:01.'],
    ['a segment start that is not mm:ss', { segment: { start: '10', end: '16:40' } }, 'Segment start and end must be mm:ss, for example 10:38.'],
    ['a segment end with seconds over 59', { segment: { start: '10:38', end: '16:75' } }, 'Segment start and end must be mm:ss, for example 10:38.'],
    ['a segment with only a start', { segment: { start: '10:38' } }, 'Segment start and end must be mm:ss, for example 10:38.'],
    ['a reference URL that is not http or https', { reference: { url: 'javascript:alert(1)', supports: 'x' } }, 'Reference URL must start with http:// or https://.'],
    ['a reference URL with a password in it', { reference: { url: 'https://u:p@example.com', supports: 'x' } }, 'Reference URL must start with http:// or https://.'],
    ['claims that are not a list', { claims: 'many' }, 'Claims must be a list.'],
  ]

  it.each(refusals)('%s', async (_name, change, message) => {
    const id = await aKeptNote()
    const before = await getNote(id)

    const result = await saveFindings(id, { ...FINDINGS, ...change } as Findings)

    expect(result).toEqual({ ok: false, reason: 'invalid', message })
    expect(await getNote(id)).toEqual(before)
  })

  it('accepts a goal of exactly 500 characters, 50 claims, and 500-character claim and supports', async () => {
    const id = await aKeptNote()
    const long = 'x'.repeat(500)

    const result = await saveFindings(id, {
      ...FINDINGS,
      goal: long,
      reference: { url: 'https://example.com', supports: long },
      claims: Array.from({ length: 50 }, () => ({ text: long, timestamp: '999:59', status: 'supported' as const })),
    })

    expect(result.ok).toBe(true)
  })
})
