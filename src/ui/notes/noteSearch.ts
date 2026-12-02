import { getNote } from '../../notes'
import { buildSearchIndex, type SearchIndex } from '../../search'

const CHANGED = 'commonplace:search-index-changed'

// One index per tab, built from the stored notes the first time a screen needs it (D-5: rebuilt on
// load). A failed build is forgotten, so the next visit to the Notes tab tries again.
let loading: Promise<SearchIndex> | undefined

export function loadSearchIndex(): Promise<SearchIndex> {
  loading ??= buildSearchIndex().catch((error: unknown) => {
    loading = undefined
    throw error
  })
  return loading
}

// Tells the Notes tab (when it is showing) that the index changed, so it lists again.
export function onSearchIndexChanged(listener: () => void): () => void {
  window.addEventListener(CHANGED, listener)
  return () => window.removeEventListener(CHANGED, listener)
}

// Delete all: takes every note out of the index (`remove` of each), so a search finds nothing even
// before the page reloads (D-5, M-11). With no index built yet there is nothing to clear.
export async function clearSearchIndex(): Promise<void> {
  if (!loading) return
  const index = await loading
  for (const note of index.all()) index.remove(note.id)
  window.dispatchEvent(new Event(CHANGED))
}

// Called after a note is kept or saved (D-5: updated on save): the stored note replaces the one in
// the index. With no index built yet there is nothing to update; the first build reads the new note.
export async function reindexNote(id: string): Promise<void> {
  if (!loading) return
  const [index, note] = await Promise.all([loading, getNote(id)])
  if (!note) return
  index.upsert(note)
  window.dispatchEvent(new Event(CHANGED))
}

// Called after a note is deleted: it leaves the index at once, so the Notes list and search stop
// showing it. With no index built yet there is nothing to remove.
export async function unindexNote(id: string): Promise<void> {
  if (!loading) return
  const index = await loading
  index.remove(id)
  window.dispatchEvent(new Event(CHANGED))
}
