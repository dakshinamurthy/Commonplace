import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { lineChunks, MAX_CHUNK_CHARS, MAX_CHUNK_LINES } from './chunker.ts'
import { readRepoFiles } from './files.ts'

async function repoWith(files: Record<string, string | Buffer>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'repo-files-'))
  for (const [name, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, name)), { recursive: true })
    await writeFile(join(root, name), content)
  }
  return root
}

describe('readRepoFiles', () => {
  // TC-040 / GD-013 (design D-12): only src/ok.ts of these is indexed.
  it('skips generated folders, lockfiles, minified files, binary files and files over 1 MB', async () => {
    const root = await repoWith({
      'node_modules/x/index.js': 'x',
      'dist/app.js': 'x',
      'vendor/a.go': 'x',
      'build/a.txt': 'x',
      'out/a.txt': 'x',
      'target/a.rs': 'x',
      'coverage/a.txt': 'x',
      '.git/config': '[core]',
      'package-lock.json': '{}',
      'yarn.lock': 'x',
      'a.min.js': 'x',
      'logo.png': Buffer.from([0x89, 0x50, 0x00, 0x47]),
      'huge.txt': 'a'.repeat(1.5 * 1024 * 1024),
      'src/ok.ts': 'export const ok = 1\n',
    })
    expect((await readRepoFiles(root)).map((file) => file.path)).toEqual(['src/ok.ts'])
  })

  it('reads each kept file as text, with a /-separated path relative to the root', async () => {
    const root = await repoWith({ 'README.md': '# hi\n', 'src/deep/a.ts': 'a()\n' })
    expect(await readRepoFiles(root)).toEqual([
      { path: 'README.md', text: '# hi\n' },
      { path: 'src/deep/a.ts', text: 'a()\n' },
    ])
  })

  // TC-SEC-006 (security F-8): links and special files planted after the clone are never read.
  it('never follows a link made after the clone, to a file or a folder', async () => {
    const root = await repoWith({ 'src/ok.ts': 'ok\n' })
    await symlink('/etc/hosts', join(root, 'hosts.txt'))
    await symlink('/etc', join(root, 'etc'))
    expect((await readRepoFiles(root)).map((file) => file.path)).toEqual(['src/ok.ts'])
  })

  it('does not hang on a FIFO', async () => {
    const root = await repoWith({ 'src/ok.ts': 'ok\n' })
    execFileSync('mkfifo', [join(root, 'pipe.txt')])
    expect((await readRepoFiles(root)).map((file) => file.path)).toEqual(['src/ok.ts'])
  }, 5000)
})

describe('lineChunks', () => {
  it('splits a file into chunks of at most 60 lines, with 1-based inclusive line numbers', () => {
    const text = Array.from({ length: 130 }, (_, n) => `line ${n + 1}`).join('\n')
    const chunks = lineChunks({ path: 'a.txt', text })
    expect(chunks.map((c) => [c.startLine, c.endLine])).toEqual([[1, 60], [61, 120], [121, 130]])
    expect(chunks[1]?.text.split('\n')[0]).toBe('line 61')
    expect(chunks[0]).toMatchObject({ file: 'a.txt', kind: 'lines', symbol: null, language: 'text' })
    expect(chunks.every((c) => c.text.split('\n').length <= MAX_CHUNK_LINES)).toBe(true)
  })

  it('keeps every chunk within 6,000 characters, cutting a long line on character boundaries', () => {
    const line = `${'a'.repeat(MAX_CHUNK_CHARS - 1)}😀${'b'.repeat(10)}`
    const chunks = lineChunks({ path: 'a.txt', text: `first\n${line}\nlast` })
    expect(chunks.every((c) => c.text.length <= MAX_CHUNK_CHARS)).toBe(true)
    expect(chunks.map((c) => c.text).join('')).toContain('😀')
    expect(chunks.map((c) => [c.startLine, c.endLine])).toEqual([[1, 1], [2, 2], [2, 2], [3, 3]])
  })

  it('makes no chunk of blank lines only', () => {
    expect(lineChunks({ path: 'a.txt', text: '\n\n  \n' })).toEqual([])
  })
})
