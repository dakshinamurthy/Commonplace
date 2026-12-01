import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import JSZip from 'jszip'
import { beforeEach, describe, expect, it } from 'vitest'
import { addLink, keepDraft, saveDraft } from '../notes'
import type { Attachment, NoteEdits } from '../notes'
import { buildExport } from './index'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const SAFE_PATH = /^(attachments\/)?[^/\\]+$/

beforeEach(async () => {
  const { closeDb } = await import('../notes/db')
  await closeDb()
  globalThis.indexedDB = new IDBFactory()
})

// A kept note, made the way the app makes one; returns its id.
async function keepNote(edits: Partial<NoteEdits> & { title: string }, capturedAt = '2026-12-01T10:00:00.000Z'): Promise<string> {
  const id = crypto.randomUUID()
  const attachment: Attachment = { id: crypto.randomUUID(), data: new Blob([new Uint8Array([137, 80, 78, 71])]), mime: 'image/png' }
  const draft = { id, attachmentId: attachment.id, ocrText: '', urls: [], ocrStatus: 'done' as const, capturedAt }
  await saveDraft(draft, attachment)
  const kept = await keepDraft(id, { text: '', tags: [], urls: [], ...edits })
  if (!kept.ok) throw new Error(`keepDraft failed: ${kept.message}`)
  return kept.noteId
}

async function exported(): Promise<JSZip> {
  const result = await buildExport()
  if (!result.ok) throw new Error(result.message)
  return JSZip.loadAsync(result.zip)
}

async function read(zip: JSZip, path: string): Promise<string> {
  const file = zip.file(path)
  if (!file) throw new Error(`no ${path} in ${Object.keys(zip.files).join(', ')}`)
  return file.async('string')
}

// TC-027 (R-010, D-8, D-17): one .md per note, standard relative links, images in attachments/.
describe('buildExport', () => {
  it('writes one file per note, a relative link A to B, one image, and front matter with exactly four keys', async () => {
    const a = await keepNote({ title: 'Note A', text: 'First body', tags: ['ai-coding'], urls: ['https://example.com/guide'] })
    const b = await keepNote({ title: 'Note B', text: 'Second body' }, '2026-12-01T11:00:00.000Z')
    await addLink(a, b, 'Shared tag: ai-coding')

    const zip = await exported()

    const paths = Object.keys(zip.files).sort()
    expect(paths.filter((path) => path.endsWith('.md'))).toEqual(['note-a.md', 'note-b.md'])
    const images = paths.filter((path) => path.startsWith('attachments/'))
    expect(images).toHaveLength(2)
    expect(images[0]).toMatch(/^attachments\/[0-9a-f-]{36}\.png$/)
    const noteA = await read(zip, 'note-a.md')
    expect(noteA).toMatch(/^---\ntitle: "Note A"\ntags: \["ai-coding"\]\ncaptured: "2026-12-01T10:00:00.000Z"\nsource: "https:\/\/example.com\/guide"\n---\n/)
    expect(noteA).toContain('[Note B](note-b.md)')
    expect(noteA).toMatch(/!\[\]\(attachments\/[0-9a-f-]{36}\.png\)/)
    expect(noteA).toContain('First body')
    expect(noteA).not.toContain('[[')
    for (const path of paths) expect(path).toMatch(SAFE_PATH)
    expect(UUID.test(images[0]!.slice('attachments/'.length, -'.png'.length))).toBe(true)
  })

  it('reports nothing to export for an empty store', async () => {
    expect(await buildExport()).toEqual({ ok: false, message: 'There are no notes to export.' })
  })

  it('writes source as an empty string when the note has no web address', async () => {
    await keepNote({ title: 'Plain' })

    expect(await read(await exported(), 'plain.md')).toContain('\nsource: ""\n')
  })
})

// TC-SEC-004 (F-4, M-4, CWE-22): every path in the zip is a plain name, and links use the final names.
describe('buildExport filenames', () => {
  it('gives clashing and hostile titles safe, distinct names, and links to the final name', async () => {
    const first = await keepNote({ title: 'Note' }, '2026-12-01T10:00:00.000Z')
    const second = await keepNote({ title: 'note' }, '2026-12-01T11:00:00.000Z')
    await keepNote({ title: '../x' }, '2026-12-01T12:00:00.000Z')
    await keepNote({ title: 'a/b' }, '2026-12-01T13:00:00.000Z')
    await keepNote({ title: 'CON' }, '2026-12-01T14:00:00.000Z')
    await keepNote({ title: '...' }, '2026-12-01T15:00:00.000Z')
    await addLink(first, second, 'same words')

    const zip = await exported()

    const notes = Object.keys(zip.files).filter((path) => path.endsWith('.md')).sort()
    expect(notes).toEqual(['ab.md', 'note-2.md', 'note.md', 'untitled-2.md', 'untitled.md', 'x.md'])
    for (const path of Object.keys(zip.files)) expect(path).toMatch(SAFE_PATH)
    expect(await read(zip, 'note.md')).toContain('[note](note-2.md)')
  })

  it('names each image attachments/<uuid>.<ext> from its type', async () => {
    const id = crypto.randomUUID()
    const attachment: Attachment = { id: crypto.randomUUID(), data: new Blob(['x']), mime: 'image/webp' }
    await saveDraft({ id, attachmentId: attachment.id, ocrText: '', urls: [], ocrStatus: 'done', capturedAt: '2026-12-01T10:00:00.000Z' }, attachment)
    await keepDraft(id, { title: 'Pic', text: '', tags: [], urls: [] })

    const paths = Object.keys((await exported()).files)

    expect(paths).toContain(`attachments/${attachment.id}.webp`)
  })
})

// TC-SEC-003 (F-3, M-3, CWE-116, CWE-94): note text is untrusted, so what is exported cannot run
// in a Markdown tool's plugins or add front-matter keys.
describe('buildExport escaping', () => {
  const HOSTILE_TEXT = [
    '```dataviewjs',
    'dv.paragraph(app.vault.adapter)',
    '```',
    '   ~~~js',
    'x',
    '> ```',
    '<% tp.system.clipboard() %>',
    '<script>alert(1)</script>',
    'see [[Secret note]] and ![[embed.png]] and [[[x]]]',
    '{{ 7*7 }} and {{{ raw }}}',
  ].join('\n')

  it('escapes the body: no raw HTML, wiki link, template, or fence survives', async () => {
    await keepNote({ title: 'Evil', text: HOSTILE_TEXT })

    const note = await read(await exported(), 'evil.md')
    const body = note.slice(note.indexOf('\n---\n', 4) + 5)

    expect(body).not.toContain('<')
    expect(body).toContain('&lt;script>alert(1)&lt;/script>')
    expect(body).toContain('&lt;% tp.system.clipboard() %>')
    expect(body).not.toContain('[[')
    expect(body).toContain('\\[\\[Secret note]]')
    expect(body).toContain('!\\[\\[embed.png]]')
    expect(body).toContain('\\[\\[\\[x]]')
    expect(body).not.toContain('{{')
    expect(body).toContain('\\{\\{ 7*7 }} and \\{\\{\\{ raw }}}')
    expect(body).not.toMatch(/^\s*(>\s*)*(`{3}|~{3})/m)
    expect(body).toContain('\\```dataviewjs')
    expect(body).toContain('   \\~~~js')
    expect(body).toContain('> \\```')
  })

  it('keeps a title with a newline and --- inside one front-matter value', async () => {
    const title = 'Hi"\n---\ninjected: yes\u2028x: [[y]]'
    await keepNote({ title, text: 'body', tags: ['a\nb: c', '<x>'] })

    const note = await read(await exported(), 'hi-injected-yes-x-y.md')
    const front = note.slice(4, note.indexOf('\n---\n', 4))

    expect(front.split('\n').map((line) => line.split(':')[0])).toEqual(['title', 'tags', 'captured', 'source'])
    expect(front).toContain(`title: ${JSON.stringify(title).replace('\u2028', '\\u2028')}`)
    expect(front).not.toContain('\u2028')
    expect(front).toContain('tags: ["a\\nb: c","<x>"]')
  })

  it('escapes a linked title so it cannot become another link or a wiki link', async () => {
    const from = await keepNote({ title: 'From' }, '2026-12-01T10:00:00.000Z')
    const to = await keepNote({ title: '[x](javascript:alert(1)) <b> [[w]]' }, '2026-12-01T11:00:00.000Z')
    await addLink(from, to, 'r')

    const note = await read(await exported(), 'from.md')

    expect(note).toContain('- [\\[x\\](javascript:alert(1)) &lt;b> \\[\\[w\\]\\]](x%28javascriptalert%281%29%29-b-w.md)')
  })
})
