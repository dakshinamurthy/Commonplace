import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { discardDraft, listDrafts } from '../notes'
import { closeDb } from '../notes/db'
import { addLink } from './addLink'

const NOT_A_LINK = 'Paste a full address that starts with http:// or https://.'
const ok = (title: string, summary: string) => async () => ({ ok: true as const, title, summary })
const failed = async () => ({ ok: false as const })

beforeEach(async () => {
  await closeDb()
  globalThis.indexedDB = new IDBFactory()
})

// TC-010 (R-003, D-9): what the URL dialog accepts, and the draft it makes.
describe('TC-010 addLink', () => {
  it('saves an https link as a link draft waiting for its title', async () => {
    // An answer that never comes, so the draft can be seen while it waits.
    const fetchMeta = vi.fn(() => new Promise<never>(() => undefined))
    const result = await addLink('  https://github.com/alesha-pro/tools  ', fetchMeta)

    if (!result.ok) throw new Error(result.message)
    const [draft] = await listDrafts()
    expect(draft).toMatchObject({ id: result.draftId, source: 'link', urls: ['https://github.com/alesha-pro/tools'], fetchStatus: 'pending' })
    expect(draft?.attachmentId).toBeUndefined()
    expect(fetchMeta).toHaveBeenCalledWith('https://github.com/alesha-pro/tools')
  })

  it('saves an http link without fetching it, ready for the user to type', async () => {
    const fetchMeta = vi.fn(ok('x', 'y'))
    const result = await addLink('http://example.com/page', fetchMeta)

    if (!result.ok) throw new Error(result.message)
    await result.fetchDone
    expect(fetchMeta).not.toHaveBeenCalled()
    expect((await listDrafts())[0]).toMatchObject({ urls: ['http://example.com/page'], fetchStatus: 'failed' })
  })

  it.each([
    ['nope', NOT_A_LINK],
    ['', NOT_A_LINK],
    ['javascript:alert(1)', NOT_A_LINK],
    ['https://x.com', 'x.com is a home page. Paste the address of the page itself.'],
    ['https://www.youtube.com/', 'www.youtube.com is a home page. Paste the address of the page itself.'],
  ])('refuses %j with the dialog message and stores nothing', async (raw, message) => {
    expect(await addLink(raw, vi.fn(failed))).toEqual({ ok: false, message })
    expect(await listDrafts()).toEqual([])
  })
})

// TC-011 (R-004, R-005): the fetch fills the draft, or marks it so the user is told to type.
describe('TC-011 filling the draft', () => {
  it('writes the fetched title and summary', async () => {
    const result = await addLink('https://github.com/alesha-pro/tools', ok('Tools', 'Scripts for Colab'))
    if (!result.ok) throw new Error(result.message)
    await result.fetchDone

    expect((await listDrafts())[0]).toMatchObject({ title: 'Tools', ocrText: 'Scripts for Colab', fetchStatus: 'done' })
  })

  it('marks the draft failed when the page could not be read', async () => {
    const result = await addLink('https://example.com/private', failed)
    if (!result.ok) throw new Error(result.message)
    await result.fetchDone

    const [draft] = await listDrafts()
    expect(draft?.fetchStatus).toBe('failed')
    expect(draft?.title).toBeUndefined()
  })

  it('does not bring back a draft discarded before the answer arrived', async () => {
    let answer: (value: { ok: true; title: string; summary: string }) => void = () => undefined
    const late = () => new Promise<{ ok: true; title: string; summary: string }>((resolve) => (answer = resolve))
    const result = await addLink('https://github.com/alesha-pro/tools', late)
    if (!result.ok) throw new Error(result.message)

    await discardDraft(result.draftId)
    answer({ ok: true, title: 'Too late', summary: '' })
    await result.fetchDone

    expect(await listDrafts()).toEqual([])
  })
})
