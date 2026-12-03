import { Store } from './database.ts'
import { keepDraft, saveDraft } from './draftsStore.ts'
import { addLink } from './linksStore.ts'
import { listNotes } from './notesStore.ts'

// Inserts three linked sample notes into the store file and reads them back, so a fresh store can
// be tried at once. Run it while the store server is stopped: a DuckDB file has one writer.
const SAMPLES = [
  { title: 'DuckDB as an embedded graph store', text: 'Nodes and edges as plain tables; traversal with recursive CTEs.', tags: ['duckdb', 'graphs'], urls: ['https://duckdb.org/docs/'] },
  { title: 'Recursive CTEs for graph walks', text: 'WITH RECURSIVE walks note_link to any depth.', tags: ['sql', 'graphs'], urls: ['https://duckdb.org/docs/sql/query_syntax/with'] },
  { title: 'Reading list: local-first software', text: 'Keep the data on the machine; sync is optional.', tags: ['local-first'], urls: ['https://www.inkandswitch.com/local-first/'] },
]

async function insertSample(store: Store, sample: (typeof SAMPLES)[number]): Promise<string> {
  const id = crypto.randomUUID()
  await saveDraft(store, { id, source: 'link', ocrText: '', urls: sample.urls, ocrStatus: 'done', capturedAt: new Date().toISOString() })
  const kept = await keepDraft(store, id, sample)
  if (!kept.ok) throw new Error(`Could not keep the sample "${sample.title}": ${kept.message}`)
  return kept.noteId
}

const store = await Store.open(process.env.COMMONPLACE_DB ?? 'data/commonplace.duckdb')
const ids: string[] = []
for (const sample of SAMPLES) ids.push(await insertSample(store, sample))
await addLink(store, ids[1]!, ids[0]!, 'shared tag: graphs')
for (const note of await listNotes(store)) process.stdout.write(`${note.title} | tags: ${note.tags.join(", ")} | urls: ${note.urls.join(", ")}\n`)
store.close()
