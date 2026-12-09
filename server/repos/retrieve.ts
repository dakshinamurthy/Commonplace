import { listValue } from '@duckdb/node-api'
import type { Chunk, IndexDb } from './indexDb.ts'

// The chunks a question is answered from (design D-7): the top 8 of this repo's chunks, then the
// chunks in the same repo that define the names those 8 call (and what those call, a few levels
// deep), then the next-ranked matches, up to 24 chunks or 60,000 characters.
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
  const ranked = rerank(await candidates(db, repoId, question), question)
  const top = ranked.slice(0, TOP_CHUNKS).map(withoutScore)
  const traced = await followCalls(db, repoId, top, questionStems(question))
  const packaging = await packagingChunks(db, repoId, question, traced)
  const constants = await namedConstants(db, repoId, [...traced, ...packaging], questionStems(question))
  // Packaging and constants are small and answer "which versions" and "what default" (C-5 gap,
  // run 2026-12-06T08-47Z-e23a05: GD-025, GD-001), so they go before the hop's tail, which the
  // 24-chunk budget cuts first.
  const chosen = [...top, ...packaging, ...constants, ...traced.slice(top.length)]
  // Only a question that landed on docs gets the fill: on code it made traces noisier and answers
  // longer (eval run 2026-12-07T08-01Z-8e6d6c: C-6 4.00 -> 3.00, C-8 3.67 -> 3.17).
  const onDocs = !top.some((chunk) => chunk.kind !== 'lines' && chunk.kind !== 'section')
  return withinBudget(onDocs ? [...chosen, ...breadth(ranked.slice(TOP_CHUNKS), chosen)] : chosen)
}

// A docs repo has no calls to follow, so a broad question got only the top 8 and a narrow answer
// (dictionary-of-ai-coding, 2026-12-07). The budget left after the hop goes to the next-ranked
// matches, one per file not yet seen before a second from any file; tests and type files stay out.
function breadth(rest: Ranked[], chosen: Chunk[]): Chunk[] {
  const ids = new Set(chosen.map((chunk) => chunk.id))
  const files = new Set(chosen.map((chunk) => chunk.file))
  const open = rest.filter((chunk) => !ids.has(chunk.id) && !TEST_FILE.test(chunk.file) && !TYPE_FILE.test(chunk.file))
  const fresh = open.filter((chunk) => !files.has(chunk.file) && files.add(chunk.file))
  const again = open.filter((chunk) => !fresh.includes(chunk))
  return [...fresh, ...again].slice(0, Math.max(0, MAX_CHUNKS - chosen.length)).map(withoutScore)
}

// Packaging and config files state supported versions, install steps and dependencies; no code
// calls them, so neither BM25 on the question's words nor the call hop reaches them (GD-025).
const PACKAGING_QUESTION = /\b(versions?|install\w*|dependenc\w*|requirements?|compatib\w*)\b/i
const PACKAGING = `
SELECT ${COLUMNS} FROM chunk
WHERE repo_id = ? AND regexp_matches(file, '(^|/)(pyproject\\.toml|setup\\.cfg|setup\\.py|package\\.json)$')
ORDER BY length(file) - length(replace(file, '/', '')), id LIMIT ?`
const PACKAGING_CHUNKS = 3

async function packagingChunks(db: IndexDb, repoId: string, question: string, chosen: Chunk[]): Promise<Chunk[]> {
  if (!PACKAGING_QUESTION.test(question)) return []
  const ids = new Set(chosen.map((chunk) => chunk.id))
  const found = (await db.read(PACKAGING, [repoId, PACKAGING_CHUNKS])) as unknown as Chunk[]
  return found.filter((chunk) => !ids.has(chunk.id))
}

// Constants and defaults (`const defaultRetryOptions = {…}`, `REDIRECT_STATI = (…)`) sit in lines
// chunks between definitions, and are read rather than called, so the hop never adds them (GD-001).
// Only the chosen chunks' own files are searched (a name like `defaults` is defined in many), and
// only constants named for a question word, so they don't push the hop's definitions out of the
// 24-chunk budget (probe of GD-001: ky's unrelated constants did).
const FILE_LINES = `SELECT ${COLUMNS} FROM chunk WHERE repo_id = ? AND kind = 'lines' AND list_contains(?::VARCHAR[], file) ORDER BY id`
const DECLARED = /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)|^([A-Z][A-Z0-9_]{2,})\s*[:=]/gm
const MAX_CONSTANT_CHUNKS = 2

async function namedConstants(db: IndexDb, repoId: string, chosen: Chunk[], stems: string[]): Promise<Chunk[]> {
  const code = chosen.filter((chunk) => chunk.kind !== 'lines' && chunk.kind !== 'section')
  const files = [...new Set(code.map((chunk) => chunk.file))].filter((file) => !TEST_FILE.test(file))
  if (files.length === 0) return []
  const ids = new Set(chosen.map((chunk) => chunk.id))
  const candidates = (await db.read(FILE_LINES, [repoId, listValue(files)])) as unknown as Chunk[]
  const named = (chunk: Chunk) => {
    const users = code.filter((user) => user.file === chunk.file).map((user) => user.text)
    const asked = declaredNames(chunk.text).filter((name) => stems.some((stem) => name.toLowerCase().includes(stem)))
    return asked.some((name) => users.some((text) => mentions(text, name)))
  }
  return candidates.filter((chunk) => !ids.has(chunk.id) && named(chunk)).slice(0, MAX_CONSTANT_CHUNKS)
}

function declaredNames(text: string): string[] {
  return [...text.matchAll(DECLARED)].map((match) => match[1] ?? match[2] ?? '').filter(Boolean)
}

function mentions(text: string, name: string): boolean {
  const escaped = name.replace(/[$]/g, '\\$')
  return new RegExp(`(^|[^\\w$])${escaped}($|[^\\w$])`).test(text)
}

// A trace runs through several functions (createRequest → create → #run → #retry → #fetch, GD-022),
// so the hop is taken again from what it found, nearest calls first, up to HOP_LEVELS.
const HOP_LEVELS = 4

async function followCalls(db: IndexDb, repoId: string, top: Chunk[], stems: string[]): Promise<Chunk[]> {
  const chunks = [...top]
  let callers = top
  for (let level = 0; level < HOP_LEVELS && callers.length > 0; level++) {
    const seen = new Set(chunks.map((chunk) => chunk.id))
    callers = (await calledDefinitions(db, repoId, callers)).filter((chunk) => !seen.has(chunk.id))
    chunks.push(...callers)
  }
  const { relevance, callerOf } = await chainRelevance(db, repoId, chunks, stems)
  const tail = chunks.slice(top.length).map((chunk, order) => ({ chunk, order, chain: relevance.get(chunk.id) ?? 0, own: questionWords(chunk, stems) }))
  // A definition holding the words itself goes before one that only leads to them.
  tail.sort((a, b) => b.chain - a.chain || b.own - a.own || a.order - b.order)
  return withCallers(top, tail.map(({ chunk }) => chunk), callerOf)
}

// Each definition comes right after the chain of hop chunks that calls it, so the budget never keeps
// `#fetch` but cuts `#retry`, the link from `#run` to it (run 2026-12-06T09-58Z-c762f1, GD-022).
function withCallers(top: Chunk[], ordered: Chunk[], callerOf: Map<number, Chunk>): Chunk[] {
  const kept = [...top]
  const ids = new Set(top.map((chunk) => chunk.id))
  const keep = (chunk: Chunk): void => {
    if (ids.has(chunk.id)) return
    ids.add(chunk.id) // before its caller, so a call cycle ends here
    const caller = callerOf.get(chunk.id)
    if (caller) keep(caller)
    kept.push(chunk)
  }
  for (const chunk of ordered) keep(chunk)
  return kept
}

// Taken level by level, the first level's leaf helpers filled the 24-chunk budget and `#retry`,
// three calls down from `create`, was cut (C-6 gap, GD-022). So the whole hop is gathered and
// ordered by how many question words a definition holds, or the best of what it calls: `#retry`
// names no question word but leads to `#fetch`, which holds "timeout" and "request".
const CALLS_OF = `
SELECT CAST(k.chunk_id AS INTEGER) AS id, k.name FROM chunk_call k JOIN chunk c ON c.id = k.chunk_id
WHERE c.repo_id = ? AND list_contains(?::BIGINT[], k.chunk_id)`

interface Chain {
  relevance: Map<number, number> // question words a chunk holds, or the best of what it calls
  callerOf: Map<number, Chunk> // the first gathered chunk that calls it
}

async function chainRelevance(db: IndexDb, repoId: string, chunks: Chunk[], stems: string[]): Promise<Chain> {
  if (chunks.length === 0) return { relevance: new Map(), callerOf: new Map() }
  const calls = await db.read(CALLS_OF, [repoId, listValue(chunks.map((chunk) => BigInt(chunk.id)))])
  const bySymbol = groupBy(chunks, (chunk) => chunk.symbol ?? '')
  const callees = groupBy(calls, (row) => Number(row.id))
  const called = (chunk: Chunk) => (callees.get(chunk.id) ?? []).flatMap((row) => bySymbol.get(String(row.name)) ?? [])
  const relevance = new Map(chunks.map((chunk) => [chunk.id, questionWords(chunk, stems)]))
  const callerOf = new Map<number, Chunk>()
  for (const chunk of chunks) for (const callee of called(chunk)) if (!callerOf.has(callee.id)) callerOf.set(callee.id, chunk)
  // Deepest first, so a callee's chain is scored before the chunk that calls it.
  for (const chunk of [...chunks].reverse()) {
    const best = Math.max(0, ...called(chunk).map((callee) => relevance.get(callee.id) ?? 0))
    relevance.set(chunk.id, Math.max(relevance.get(chunk.id) ?? 0, best))
  }
  return { relevance, callerOf }
}

// Map.groupBy is ES2024, past this project's TypeScript lib.
function groupBy<T, K>(items: T[], key: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>()
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item])
  return groups
}

function questionWords(chunk: Chunk, stems: string[]): number {
  const text = chunk.text.toLowerCase()
  return new Set(stems.filter((stem) => text.includes(stem))).size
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
