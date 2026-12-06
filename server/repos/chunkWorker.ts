import { createRequire } from 'node:module'
import { parentPort } from 'node:worker_threads'
import { Language as Grammar, Parser } from 'web-tree-sitter'
import { astChunks } from './astChunker.ts'
import { lineChunks, markdownChunks } from './chunker.ts'
import type { RepoFile } from './files.ts'
import type { NewChunk } from './indexDb.ts'
import { GRAMMARS, type Language, languageOf } from './languages.ts'

// Chunks files inside a worker thread (security F-3): a hostile file that makes the parser spin or
// eat memory stalls or kills this thread, never the Vite server's. The host (chunkPool.ts) posts one
// file at a time and gets its chunks back. tree-sitter parses the text in wasm; nothing in it is run.
export type ChunkReply = { chunks: NewChunk[] } | { failed: true }

const require = createRequire(import.meta.url)
const grammars = new Map<Language, Promise<Grammar>>()
let ready: Promise<void> | undefined

async function grammar(language: Language): Promise<Grammar> {
  ready ??= Parser.init()
  await ready
  let loading = grammars.get(language)
  if (!loading) {
    loading = Grammar.load(require.resolve(GRAMMARS[language]))
    grammars.set(language, loading)
  }
  return loading
}

export async function chunkFile(file: RepoFile): Promise<NewChunk[]> {
  const language = languageOf(file.path)
  if (language === 'markdown') return markdownChunks(file)
  if (!language) return lineChunks(file)
  const loaded = await grammar(language) // also runs Parser.init, which must come before new Parser
  const parser = new Parser()
  try {
    parser.setLanguage(loaded)
    const tree = parser.parse(file.text)
    if (!tree) return lineChunks(file, language)
    try {
      return astChunks(file, tree.rootNode, language)
    } finally {
      tree.delete()
    }
  } finally {
    parser.delete()
  }
}

// A file that fails to chunk is reported, and the host skips it (F-3).
parentPort?.on('message', (file: RepoFile) => {
  chunkFile(file).then(
    (chunks) => parentPort?.postMessage({ chunks } satisfies ChunkReply),
    (error: unknown) => {
      console.error('Chunking a file failed.', error instanceof Error ? error.name : '')
      parentPort?.postMessage({ failed: true } satisfies ChunkReply)
    },
  )
})
