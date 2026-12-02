import { useState } from 'react'
import type { SearchIndex } from '../../search'
import { EMPTY_MESSAGE } from '../messages'
import { type ListedNote, NoteList } from './NoteList'
import { NoteView } from './NoteView'
import { SearchBox } from './SearchBox'
import { useNoteSearch } from './useNoteSearch'

// Notes tab (wireframe 2): the search box and the notes on the left, the opened note on the right.
// `selectedId` comes from the address, so choosing a result is following its link.
export function Notes({ selectedId }: { selectedId: string | undefined }) {
  const state = useNoteSearch()
  const [query, setQuery] = useState('')

  if (state.status === 'loading') return <p>Loading…</p>
  if (state.status === 'error') return <p role="alert">Could not read your notes.</p>
  return (
    <div className="notes">
      <div className="notes-side">
        <SearchBox query={query} onChange={setQuery} />
        <Listing index={state.index} query={query} selectedId={selectedId} />
      </div>
      <div className="notes-main">{selectedId && <NoteView key={selectedId} id={selectedId} />}</div>
    </div>
  )
}

type ListingProps = { index: SearchIndex; query: string; selectedId: string | undefined }

function Listing({ index, query, selectedId }: ListingProps) {
  const everyNote = index.all()
  // "No notes yet" is only for a Notes tab with no notes at all; a search that finds nothing is not that.
  if (everyNote.length === 0) return <p>{EMPTY_MESSAGE}</p>
  const searching = query.trim() !== ''
  const items: ListedNote[] = searching ? index.search(query) : everyNote.map((note) => ({ note, terms: [] }))
  if (items.length === 0) return <p>No notes match</p>
  return (
    <section className="box">
      <h2>{searching ? `Results (${items.length})` : `Notes (${items.length})`}</h2>
      <NoteList items={items} selectedId={selectedId} />
    </section>
  )
}
