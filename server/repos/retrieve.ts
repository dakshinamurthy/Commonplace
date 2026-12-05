import type { Chunk, IndexDb } from './indexDb.ts'

// The chunks a question is answered from (design D-7): the top 8 of this repo's chunks by BM25 over
// chunk text, symbol and file path. Every value is a bound parameter (security F-14), and the
// repo filter keeps one repo's question from ever seeing another's chunks.
export const TOP_CHUNKS = 8

const TOP_BY_BM25 = `
SELECT CAST(id AS INTEGER) AS id, file, start_line AS "startLine", end_line AS "endLine", kind, symbol, language, text FROM (
  SELECT *, fts_main_chunk.match_bm25(id, ?) AS score FROM chunk WHERE repo_id = ?
) WHERE score IS NOT NULL ORDER BY score DESC, id LIMIT ?`

export async function retrieve(db: IndexDb, repoId: string, question: string): Promise<Chunk[]> {
  return (await db.read(TOP_BY_BM25, [question, repoId, TOP_CHUNKS])) as unknown as Chunk[]
}
