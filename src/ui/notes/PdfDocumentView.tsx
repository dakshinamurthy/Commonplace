import { useEffect, useState } from 'react'
import { getNote, type Note } from '../../notes'
import { type Block, blocksOf, getPdfDocument, type Part, type PdfDocument } from '../../pdf'
import { logFailure } from '../logFailure'
import { AskPdf } from './AskPdf'
import { reindexNote } from './noteSearch'

const POLL_MS = 2000
const STATUS_TEXT = {
  converting: 'Converting on this computer… You can keep working; this note fills in when it is done.',
  notext: 'This PDF has no text. It looks like a scan, and Commonplace does not read scanned PDFs.',
  failed: 'Could not convert this PDF.',
} as const

type Loaded = { status: 'loading' } | { status: 'error' } | { status: 'ready'; document: PdfDocument }

// A PDF note's parts (pdf-ingest spike, prototype v1): each with its heading path, a table as a
// table. While Docling converts, it asks again every two seconds; when the conversion ends, the
// note itself is read again (its title and text change) and the search index follows.
export function PdfDocumentView({ note, onSaved }: { note: Note; onSaved: (saved: Note) => void }) {
  const loaded = usePdfDocument(note.id, onSaved)
  const [cited, setCited] = useState<number[]>([])
  if (loaded.status === 'loading') return <p>Loading…</p>
  if (loaded.status === 'error') return <p role="alert">Could not read this PDF.</p>
  const { document } = loaded
  if (document.status !== 'done') return <p role={document.status === 'converting' ? 'status' : 'alert'}>{STATUS_TEXT[document.status]}</p>
  return (
    <>
      <p className="hint">
        {document.fileName} · {document.pages ?? '?'} pages · {document.parts.length} parts · converted on this computer
      </p>
      <ol className="pdf-parts" aria-label="Parts">
        {document.parts.map((part, index) => (
          <PartView key={index} part={part} index={index} cited={cited.includes(index)} />
        ))}
      </ol>
      <AskPdf noteId={note.id} parts={document.parts} onAnswer={setCited} />
    </>
  )
}

function usePdfDocument(id: string, onSaved: (saved: Note) => void): Loaded {
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' })
  const converting = loaded.status === 'ready' && loaded.document.status === 'converting'
  useEffect(() => {
    let cancelled = false
    const read = () =>
      getPdfDocument(id).then(
        (document) => !cancelled && setLoaded(document ? { status: 'ready', document } : { status: 'error' }),
        (failure: unknown) => {
          logFailure('Could not read the PDF.', failure)
          if (!cancelled) setLoaded({ status: 'error' })
        },
      )
    const timer = converting ? setTimeout(() => void read(), POLL_MS) : undefined
    if (loaded.status === 'loading') void read()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [id, converting, loaded])
  useConversionEnd(id, converting, onSaved)
  return loaded
}

// When converting turns into anything else, the note and the list catch up.
function useConversionEnd(id: string, converting: boolean, onSaved: (saved: Note) => void): void {
  const [wasConverting, setWasConverting] = useState(false)
  useEffect(() => {
    if (converting) return setWasConverting(true)
    if (!wasConverting) return
    setWasConverting(false)
    getNote(id)
      .then((note) => note && onSaved(note))
      .then(() => reindexNote(id))
      .catch((failure: unknown) => logFailure('Could not refresh the converted PDF.', failure))
  }, [id, converting, wasConverting, onSaved])
}

function PartView({ part, index, cited }: { part: Part; index: number; cited: boolean }) {
  return (
    <li id={`pdf-part-${index}`} className={cited ? 'pdf-part cited' : 'pdf-part'} aria-label={part.headings.join(' › ') || `Part ${index + 1}`}>
      {part.headings.length > 0 && <p className="pdf-path">{part.headings.join(' › ')}</p>}
      {blocksOf(part.text).map((block, at) => (
        <BlockView key={at} block={block} />
      ))}
    </li>
  )
}

// Every cell and line is text, never HTML (D-14).
function BlockView({ block }: { block: Block }) {
  if (block.kind === 'text') return <p className="pdf-text">{block.text}</p>
  return (
    <table className="pdf-table">
      <thead>
        <tr>
          {block.head.map((cell, at) => (
            <th key={at}>{cell}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {block.rows.map((row, at) => (
          <tr key={at}>
            {row.map((cell, column) => (
              <td key={column}>{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
