import { listValue } from '@duckdb/node-api'
import type { Chunk, IndexDb } from './indexDb.ts'

// The chunks a question is answered from (design D-7): the top 8 of this repo's chunks, then the
// chunks in the same repo that define the names those 8 call (and what those call, a few levels
// deep), up to 24 chunks or 60,000 characters.
// Every value is a bound parameter (security F-14), and every query filters on the repo, so one
// repo's question never sees another's chunks.
export const TOP_CHUNKS = 8
export const MAX_CHUNKS = 24
export const MAX_CHARS = 60_000
// BM25 alone ranked short readme sections, type files and tests above the source that does the
// work (T-003 eval run 2026-12-06T03-13Z-1b9d4d, GD-001), so a wider BM25 pool is re-ranked.
const CANDIDATES = 60
const NAMED_CANDIDATES = 20
// Per called name, the definitions the hop takes: a name like `fetch` is defined in many test files.
const DEFINITIONS_PER_NAME = 2

const COLUMNS = `CAST(id AS INTEGER) AS id, file, start_line AS "startLine", end_line AS "endLine", kind, symbol, language, text`

const TOP_BY_BM25 = `
SELECT ${COLUMNS}, score FROM (
  SELECT *, fts_main_chunk.match_bm25(id, ?) AS score FROM chunk WHERE repo_id = ?
) WHERE score IS NOT NULL ORDER BY score DESC, id LIMIT ?`

// The names the top chunks call, in the order of the chunk that calls them; the repo filter on the
// calling chunk keeps another repo's ids out even if one were passed.
const CALLED_NAMES = `
SELECT k.name FROM chunk_call k JOIN chunk c ON c.id = k.chunk_id
WHERE c.repo_id = ? AND list_contains(?::BIGINT[], k.chunk_id)
GROUP BY k.name ORDER BY min(list_position(?::BIGINT[], k.chunk_id)), k.name`

const DEFINITIONS = `
SELECT ${COLUMNS} FROM chunk
WHERE repo_id = ? AND kind IN ('function', 'method', 'class') AND list_contains(?::VARCHAR[], symbol)
ORDER BY id`

// Definitions whose symbol holds a question word's stem. BM25 reads `#retryFromError` as one token,
// so "retries" never matches it (T-004 check run 2026-12-06T03-35Z-f12ef4, GD-001); these join the
// pool at its median score and are weighed like the rest. The pattern holds only letters a-z.
const NAMED_DEFINITIONS = `
SELECT ${COLUMNS} FROM chunk
WHERE repo_id = ? AND kind IN ('function', 'method', 'class') AND regexp_matches(lower(symbol), ?)
ORDER BY length(symbol), id LIMIT ?`

export async function retrieve(db: IndexDb, repoId: string, question: string): Promise<Chunk[]> {
  const pool = await candidates(db, repoId, question)
  const top = rerank(pool, question).slice(0, TOP_CHUNKS).map(withoutScore)
  return withinBudget(await followCalls(db, repoId, top))
}

// A trace runs through several functions (create → #run → #fetch → timeout, GD-022), so the hop is
// taken again from what it found, nearest calls first, until HOP_LEVELS or the chunk budget.
const HOP_LEVELS = 3

async function followCalls(db: IndexDb, repoId: string, top: Chunk[]): Promise<Chunk[]> {
  const chunks = [...top]
  let callers = top
  for (let level = 0; level < HOP_LEVELS && callers.length > 0 && chunks.length < MAX_CHUNKS; level++) {
    const seen = new Set(chunks.map((chunk) => chunk.id))
    callers = (await calledDefinitions(db, repoId, callers)).filter((chunk) => !seen.has(chunk.id))
    chunks.push(...callers)
  }
  return chunks
}

async function candidates(db: IndexDb, repoId: string, question: string): Promise<Ranked[]> {
  const pool = (await db.read(TOP_BY_BM25, [question, repoId, CANDIDATES])) as unknown as Ranked[]
  const stems = questionStems(question)
  if (pool.length === 0 || stems.length === 0) return pool // no word matched: nothing to name either
  const named = (await db.read(NAMED_DEFINITIONS, [repoId, stems.join('|'), NAMED_CANDIDATES])) as unknown as Chunk[]
  const median = pool[Math.floor(pool.length / 2)]?.score ?? 0
  const known = new Set(pool.map((chunk) => chunk.id))
  return [...pool, ...named.filter((chunk) => !known.has(chunk.id)).map((chunk) => ({ ...chunk, score: median }))]
}

// Chunks defining what the top chunks call, ordered as their names were, none already in the top.
async function calledDefinitions(db: IndexDb, repoId: string, top: Chunk[]): Promise<Chunk[]> {
  const ids = top.map((chunk) => chunk.id)
  if (ids.length === 0) return []
  const idList = listValue(ids.map(BigInt))
  const names = (await db.read(CALLED_NAMES, [repoId, idList, idList])).map((row) => String(row.name))
  if (names.length === 0) return []
  const defined = (await db.read(DEFINITIONS, [repoId, listValue(names)])) as unknown as Chunk[]
  const order = new Map(names.map((name, index) => [name, index]))
  const rank = (chunk: Chunk) => order.get(chunk.symbol ?? '') ?? names.length
  // A call most often means the definition in the caller's own file (`self.send` in sessions.py is
  // Session.send, not an adapter's send; T-005, GD-024), so those come first for each name.
  const callerFiles = new Set(top.map((chunk) => chunk.file))
  const elsewhere = (chunk: Chunk) => (callerFiles.has(chunk.file) ? 0 : 1)
  const outside = defined.filter((chunk) => !ids.includes(chunk.id) && !TEST_FILE.test(chunk.file) && !TYPE_FILE.test(chunk.file))
  return firstPerName(outside.sort((a, b) => rank(a) - rank(b) || elsewhere(a) - elsewhere(b)))
}

// Test and type files are left out of the hop: they define stubs of the names source calls, and
// filled the 24 chunks before the source definitions did (T-004 probe of GD-001 and GD-022).
function firstPerName(chunks: Chunk[]): Chunk[] {
  const taken = new Map<string, number>()
  return chunks.filter((chunk) => {
    const count = taken.get(chunk.symbol ?? '') ?? 0
    taken.set(chunk.symbol ?? '', count + 1)
    return count < DEFINITIONS_PER_NAME
  })
}

interface Ranked extends Chunk {
  score: number
}

// BM25 times a weight for what the chunk is: code definitions up, a symbol named in the question
// up, tests, docs and type declarations down. Ties keep BM25's order.
export function rerank(pool: Ranked[], question: string): Ranked[] {
  const stems = questionStems(question)
  const weighed = pool.map((chunk, order) => ({ chunk, order, score: chunk.score * weight(chunk, stems) }))
  return weighed.sort((a, b) => b.score - a.score || a.order - b.order).map(({ chunk }) => chunk)
}

const TEST_FILE = /(^|\/)(tests?|__tests__|spec|specs|test-d)\/|[._-](test|spec)\.[a-z]+$|(^|\/)test_[^/]*$/i
const DOC_FILE = /\.(md|mdx|rst|txt|adoc)$/i
const TYPE_FILE = /\.d\.[cm]?ts$|(^|\/)types?(\/|\.[cm]?ts$)/i

function weight(chunk: Chunk, stems: string[]): number {
  let factor = 1
  if (TEST_FILE.test(chunk.file)) factor *= 0.3
  if (DOC_FILE.test(chunk.file) || chunk.kind === 'section') factor *= 0.5
  if (TYPE_FILE.test(chunk.file)) factor *= 0.5
  if (chunk.kind !== 'lines' && chunk.kind !== 'section') factor *= 1.5
  const symbol = (chunk.symbol ?? '').toLowerCase()
  if (symbol && stems.some((stem) => symbol.includes(stem))) factor *= 1.5
  return factor
}

// Question words that name no code, left out so "does" or "repo" can't lift a symbol.
const QUESTION_WORDS = new Set(['what', 'when', 'where', 'which', 'does', 'this', 'that', 'repo', 'with', 'happen', 'handle', 'work'])

// Words of four letters or more, plural cut first, then cut to five letters, so "retries" ("retr")
// meets "retryFromError".
export function questionStems(question: string): string[] {
  const words = (question.toLowerCase().match(/[a-z]{4,}/g) ?? []).map((word) => word.replace(/(ies|s)$/, ''))
  return words.filter((word) => word.length >= 4 && !QUESTION_WORDS.has(word)).map((word) => word.slice(0, 5))
}

function withoutScore(row: Chunk & { score?: number }): Chunk {
  const { id, file, startLine, endLine, kind, symbol, language, text } = row
  return { id, file, startLine, endLine, kind, symbol, language, text }
}

// At most MAX_CHUNKS chunks and MAX_CHARS characters of chunk text (security F-13, SC-005). The
// chunk that crosses the budget is cut, on a code-point boundary so no character is split.
export function withinBudget(chunks: Chunk[]): Chunk[] {
  const kept: Chunk[] = []
  let left = MAX_CHARS
  for (const chunk of chunks.slice(0, MAX_CHUNKS)) {
    if (left <= 0) break
    const text = cutToChars(chunk.text, left)
    if (text !== chunk.text) return [...kept, { ...chunk, text }] // the budget ends inside this chunk
    kept.push(chunk)
    left -= text.length
  }
  return kept
}

function cutToChars(text: string, limit: number): string {
  if (text.length <= limit) return text
  const high = text.charCodeAt(limit - 1)
  const end = high >= 0xd800 && high <= 0xdbff ? limit - 1 : limit // don't keep half a surrogate pair
  return text.slice(0, end)
}
