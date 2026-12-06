import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ChunkPool } from './chunkPool.ts'
import { readRepoFiles } from './files.ts'
import { chunkFiles } from './indexer.ts'

const pools: ChunkPool[] = []
const newPool = (timeoutMs?: number) => {
  const pool = new ChunkPool(timeoutMs)
  pools.push(pool)
  return pool
}
afterEach(async () => {
  await Promise.all(pools.splice(0).map((pool) => pool.close()))
})

// Security F-3 / TC-SEC-003: parsing runs in a worker with limits; a hostile file can't crash or
// stall indexing, and every repo has caps.
describe('chunking in the worker', () => {
  it('chunks code by AST in the worker thread', async () => {
    const chunks = await newPool().chunk({ path: 'a.ts', text: 'export function retry() {\n  return delay()\n}\n' })
    expect(chunks).toEqual([expect.objectContaining({ kind: 'function', symbol: 'retry', calls: ['delay'], startLine: 1, endLine: 3 })])
  })

  it('survives a file of 900,000 open brackets and goes on to the next file', async () => {
    const pool = newPool()
    const chunks = await chunkFiles([{ path: 'evil.js', text: '['.repeat(900000) }, { path: 'ok.py', text: 'def ok():\n    pass\n' }], pool)
    expect(chunks.every((c) => c.text.length <= 6000)).toBe(true)
    expect(chunks.at(-1)).toMatchObject({ file: 'ok.py', symbol: 'ok', kind: 'function' })
  })

  it('kills a worker that takes over the timeout and skips the file', async () => {
    const pool = newPool(1) // shorter than any parse, so the file times out
    expect(await pool.chunk({ path: 'slow.js', text: '['.repeat(900000) })).toBeUndefined()
  })

  // TC-070: a repo the size of ky (about 60 files) chunks well inside 30 s.
  it('chunks 60 code files quickly', async () => {
    const body = Array.from({ length: 40 }, (_, i) => `export function f${i}(x: number) {\n  return g${i}(x) + h(x)\n}\n`).join('\n')
    const files = Array.from({ length: 60 }, (_, i) => ({ path: `src/m${i}.ts`, text: body }))
    const started = Date.now()
    expect((await chunkFiles(files, newPool())).length).toBe(60 * 40)
    expect(Date.now() - started).toBeLessThan(30_000)
  })

  it('stops at the chunk cap', async () => {
    const files = Array.from({ length: 5 }, (_, i) => ({ path: `f${i}.js`, text: `function f${i}() {}\nfunction g${i}() {}\n` }))
    const chunks = await chunkFiles(files, newPool(), 3)
    expect(chunks.map((c) => c.symbol)).toEqual(['f0', 'g0', 'f1'])
  })
})

describe('readRepoFiles caps', () => {
  it('stops at the file cap and at the text cap', async () => {
    const root = await mkdtemp(join(tmpdir(), 'repo-caps-'))
    await mkdir(join(root, 'src'))
    for (const name of ['a', 'b', 'c', 'd']) await writeFile(join(root, 'src', `${name}.txt`), 'x'.repeat(100))
    expect(await readRepoFiles(root, { files: 2, bytes: 10_000 })).toHaveLength(2)
    expect(await readRepoFiles(root, { files: 100, bytes: 250 })).toHaveLength(2)
  })
})
