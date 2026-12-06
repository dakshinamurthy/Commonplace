import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import type { Note } from '../../notes'
import { YouList } from './YouList'

// TC-042 (R-008, OQ-P4): the index holds a PDF's full text; its row shows no more than 300 characters.
it("cuts an indexed PDF note's snippet to 300 characters", () => {
  const note: Note = { id: 'n1', title: 'survey', text: `${'a'.repeat(300)}PAST`, tags: [], urls: [], source: 'pdf', capturedAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z', read: true, pdfStatus: 'done' }

  const html = renderToStaticMarkup(<YouList items={[{ kind: 'note', note, terms: [] }]} selectedId={undefined} openDraftId={undefined} onOpenDraft={() => {}} />)

  expect(html).toContain(`>${'a'.repeat(300)}</span>`)
  expect(html).not.toContain('PAST')
})
