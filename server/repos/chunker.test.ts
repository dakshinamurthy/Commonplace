import { describe, expect, it } from 'vitest'
import { MAX_CHUNK_CHARS, MAX_CHUNK_LINES, TEXT_CHUNK_LINES } from './chunker.ts'
import { chunkFile } from './chunkWorker.ts'
import type { NewChunk } from './indexDb.ts'

const summary = (chunks: NewChunk[]) => chunks.filter((c) => c.kind !== 'lines').map((c) => ({ kind: c.kind, symbol: c.symbol, calls: c.calls }))

// TC-041 / GD-011: each of the six languages gives named function, method and class chunks with
// their lines and the names they call.
const FIXTURES: Array<[string, string, Array<{ kind: string; symbol: string; calls: string[] }>]> = [
  ['retry.js', `import x from 'y'\n\nclass Ky {\n  limit = 2\n\n  retry() {\n    return this.#delay(sleep(1))\n  }\n}\n\nexport function withRetry(fn) {\n  return new Ky().retry(fn)\n}\n\nconst backoff = (n) => Math.pow(2, n)\n`, [
    { kind: 'class', symbol: 'Ky', calls: [] }, { kind: 'method', symbol: 'retry', calls: ['#delay', 'sleep'] },
    { kind: 'function', symbol: 'withRetry', calls: ['retry', 'Ky'] }, { kind: 'function', symbol: 'backoff', calls: ['pow'] }]],
  ['retry.ts', `export class Ky {\n  private limit: number = 2\n  async retry(): Promise<void> {\n    await delay(this.limit)\n  }\n}\nexport interface Options {\n  retries: number\n}\n`, [
    { kind: 'class', symbol: 'Ky', calls: [] }, { kind: 'method', symbol: 'retry', calls: ['delay'] }, { kind: 'class', symbol: 'Options', calls: [] }]],
  ['View.tsx', `export function View() {\n  const n = useCount()\n  return <div>{format(n)}</div>\n}\n`, [{ kind: 'function', symbol: 'View', calls: ['useCount', 'format'] }]],
  ['session.py', `import os\n\nclass Session:\n    timeout = 3\n\n    @cached\n    def send(self, request):\n        return self.adapter.send(request)\n\ndef get_adapter(url):\n    return HTTPAdapter(url)\n`, [
    { kind: 'class', symbol: 'Session', calls: [] }, { kind: 'method', symbol: 'send', calls: ['send'] }, { kind: 'function', symbol: 'get_adapter', calls: ['HTTPAdapter'] }]],
  ['client.go', `package main\n\ntype Client struct {\n\tretries int\n}\n\nfunc (c *Client) Do(req string) error {\n\treturn c.send(req)\n}\n\nfunc New() *Client {\n\treturn fmt.Sprint(1)\n}\n`, [
    { kind: 'class', symbol: 'Client', calls: [] }, { kind: 'method', symbol: 'Do', calls: ['send'] }, { kind: 'function', symbol: 'New', calls: ['Sprint'] }]],
  ['lib.rs', `struct Client {\n    retries: u32,\n}\n\nimpl Client {\n    fn send(&self) -> u32 {\n        self.retry(backoff(1))\n    }\n}\n\nfn backoff(n: u32) -> u32 {\n    std::cmp::max(n, 1)\n}\n`, [
    { kind: 'class', symbol: 'Client', calls: [] }, { kind: 'class', symbol: 'Client', calls: [] }, { kind: 'method', symbol: 'send', calls: ['retry', 'backoff'] }, { kind: 'function', symbol: 'backoff', calls: ['max'] }]],
  ['Client.java', `public class Client {\n  private int retries = 2;\n\n  public Client() {\n    init();\n  }\n\n  public void send(String body) {\n    Request r = new Request(body);\n    transport.execute(r);\n  }\n}\n`, [
    { kind: 'class', symbol: 'Client', calls: [] }, { kind: 'method', symbol: 'Client', calls: ['init'] }, { kind: 'method', symbol: 'send', calls: ['Request', 'execute'] }]],
]

describe('chunkFile: code by AST', () => {
  it.each(FIXTURES)('chunks %s by function, method and class, with the names each calls', async (path, text, expected) => {
    const chunks = await chunkFile({ path, text })
    expect(summary(chunks)).toEqual(expected)
    const lines = text.split('\n')
    for (const chunk of chunks) expect(chunk.text).toBe(lines.slice(chunk.startLine - 1, chunk.endLine).join('\n'))
    expect(chunks.every((c) => c.language === chunks[0]?.language && c.file === path)).toBe(true)
  })

  it('gives a method chunk its lines, the doc comment above it included', async () => {
    const text = `class A {\n  /** Retries. */\n  retry() {\n    go()\n  }\n}\n`
    const method = (await chunkFile({ path: 'a.ts', text })).find((c) => c.kind === 'method')
    expect(method).toMatchObject({ symbol: 'retry', startLine: 2, endLine: 5, language: 'typescript' })
  })

  // TC-042: a 400-line function is split into chunks of at most 150 lines and 6,000 characters.
  it('splits a 400-line function, each piece keeping its symbol', async () => {
    const body = Array.from({ length: 398 }, (_, i) => `  step${i}()`).join('\n')
    const chunks = await chunkFile({ path: 'long.js', text: `function long() {\n${body}\n}\n` })
    const pieces = chunks.filter((c) => c.symbol === 'long')
    expect(pieces.length).toBeGreaterThanOrEqual(3)
    expect(pieces.every((c) => c.endLine - c.startLine + 1 <= MAX_CHUNK_LINES && c.text.length <= MAX_CHUNK_CHARS)).toBe(true)
    expect(pieces[0]?.calls).toContain('step0')
    expect(pieces[0]?.calls).not.toContain('step397')
  })

  // TC-SEC-003: a deeply nested file is chunked without overflowing the stack.
  it('walks a deeply nested file without recursion', async () => {
    const text = `function deep() {\n  return ${'['.repeat(5000)}${']'.repeat(5000)}\n}\n`
    const chunks = await chunkFile({ path: 'deep.js', text })
    expect(chunks.some((c) => c.symbol === 'deep')).toBe(true)
  })
})

describe('chunkFile: docs and text', () => {
  // TC-042: Markdown by heading; fenced `#` lines are not headings.
  it('chunks Markdown by heading', async () => {
    const text = `Intro line\n# Install\nnpm i ky\n\`\`\`sh\n# not a heading\n\`\`\`\n## Retry\nRetries twice.\n`
    const chunks = await chunkFile({ path: 'README.md', text })
    expect(chunks.map((c) => [c.kind, c.symbol, c.startLine, c.endLine])).toEqual([
      ['section', null, 1, 1], ['section', 'Install', 2, 6], ['section', 'Retry', 7, 9],
    ])
  })

  // Underlined (setext) headings, up to three spaces of indent and closing hashes, as CommonMark
  // reads them; a `---` rule after a blank line and YAML front matter are not headings.
  it('reads underlined, indented and closed headings', async () => {
    const text = `---\ntitle: Ky\n---\nInstall\n=======\nnpm i ky\n\n---\n\nUsage\n-----\n   ## Retry ##\nRetries twice.\n`
    const chunks = await chunkFile({ path: 'README.md', text })
    expect(chunks.map((c) => [c.symbol, c.startLine, c.endLine])).toEqual([
      [null, 1, 3], ['Install', 4, 9], ['Usage', 10, 11], ['Retry', 12, 14],
    ])
  })

  // TC-042: YAML (any other text) gives chunks of about 60 lines, cut at blank lines.
  it('chunks other text by about 60 lines, at blank lines', async () => {
    const block = (n: number) => Array.from({ length: 9 }, (_, i) => `key${n}_${i}: v`).join('\n')
    const text = Array.from({ length: 20 }, (_, n) => block(n)).join('\n\n')
    const chunks = await chunkFile({ path: 'config.yaml', text })
    expect(chunks.every((c) => c.kind === 'lines' && c.language === 'text')).toBe(true)
    expect(chunks.every((c) => c.endLine - c.startLine + 1 <= TEXT_CHUNK_LINES)).toBe(true)
    expect(chunks.slice(0, -1).every((c) => text.split('\n')[c.endLine - 1] === '')).toBe(true)
    expect(chunks.length).toBeGreaterThanOrEqual(3)
  })

  // TC-SEC-003: a 1 MB single line is hard-split into chunks of at most 6,000 characters.
  it('hard-splits a 1 MB single line', async () => {
    const chunks = await chunkFile({ path: 'blob.js', text: `var x = "${'a'.repeat(1024 * 1024)}"` })
    expect(chunks.length).toBeGreaterThan(170)
    expect(chunks.every((c) => c.text.length <= MAX_CHUNK_CHARS)).toBe(true)
  })
})
