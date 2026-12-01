import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// T-015, TC-SEC-007 (F-7, M-7, D-14, ADR 0006): the source-level half of "untrusted content is
// text". It reads the code the way a reviewer would grep it, so a new banned call or a new `href`
// that skips `safeHttpUrl` fails here before any screen is built.

const SOURCE_DIR = 'src'

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name))
}

const sources = sourceFiles(SOURCE_DIR).map((path) => ({ path, text: readFileSync(path, 'utf8') }))
const uiSources = sources.filter(({ path }) => path.startsWith(join(SOURCE_DIR, 'ui')))

// Lines of every file that match, as `path:line: text`, so a failure says where.
function hits(files: typeof sources, pattern: RegExp): string[] {
  return files.flatMap(({ path, text }) =>
    text
      .split('\n')
      .map((line, index) => ({ line, number: index + 1 }))
      .filter(({ line }) => pattern.test(line))
      .map(({ line, number }) => `${path}:${number}: ${line.trim()}`),
  )
}

describe('the source has no way to turn text into HTML', () => {
  it('has files to check', () => {
    expect(sources.length).toBeGreaterThan(50)
    expect(uiSources.length).toBeGreaterThan(20)
  })

  it.each([
    ['dangerouslySetInnerHTML', /dangerouslySetInnerHTML/],
    ['innerHTML and outerHTML', /\b(inner|outer)HTML\b/],
    ['insertAdjacentHTML', /insertAdjacentHTML/],
    ['document.write', /document\s*\.\s*write(ln)?\s*\(/],
    ['srcdoc', /\bsrcdoc\b/i],
    ['eval', /\beval\s*\(/],
    ['new Function', /\bnew\s+Function\b/],
    ['Function(...) called without new', /(^|[^.\w])Function\s*\(/],
    ['a string passed to setTimeout or setInterval', /\bset(Timeout|Interval)\s*\(\s*['"`]/],
    ['DOMParser (parses text as markup)', /\bDOMParser\b/],
    ['createContextualFragment', /createContextualFragment/],
  ])('never uses %s', (_name, pattern) => {
    expect(hits(sources, pattern)).toEqual([])
  })

  it('imports no Markdown-to-HTML library, in code or in the dependencies', () => {
    const libraries = ['marked', 'markdown-it', 'remark', 'rehype', 'showdown', 'snarkdown', 'micromark', 'commonmark', 'markdown-to-jsx', 'react-markdown', 'dompurify']
    const imports = sources.flatMap(({ path, text }) =>
      [...text.matchAll(/(?:from|import|require\()\s*['"]([^'"]+)['"]/g)]
        .map((match) => match[1] ?? '')
        .filter((name) => libraries.some((library) => name === library || name.startsWith(`${library}/`) || name.startsWith(`@${library}`)))
        .map((name) => `${path}: ${name}`),
    )
    const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as { dependencies?: object; devDependencies?: object }
    const declared = Object.keys({ ...manifest.dependencies, ...manifest.devDependencies }).filter((name) =>
      libraries.some((library) => name === library || name.startsWith(`${library}-`) || name.startsWith(`@${library}`)),
    )

    expect(imports).toEqual([])
    expect(declared).toEqual([])
  })
})

// Where a link may come from. A web address reaches an `href` only through `SafeLink`, which asks
// `safeHttpUrl`; the other two are addresses the app builds itself.
describe('every href in src/ui goes through safeHttpUrl or is an address the app builds', () => {
  const hrefLines = hits(uiSources, /\bhref=|\.href\s*=[^=]|\bhref\s*:|\.setAttribute\(\s*['"]href['"]/)
  const allowed = [
    { why: 'a route the app builds', matches: (line: string) => /href=\{routeHash\(/.test(line) },
    { why: 'the address SafeLink got from safeHttpUrl', matches: (line: string) => line.startsWith(join('src', 'ui', 'SafeLink.tsx')) && /href=\{href\}/.test(line) },
    { why: 'the Blob address of the export download', matches: (line: string) => line.startsWith(join('src', 'ui', 'ExportButton.tsx')) && /link\.href = url$/.test(line) },
  ]

  it('finds the hrefs there are', () => {
    expect(hrefLines.length).toBeGreaterThanOrEqual(6)
  })

  it('has no href that is not one of the allowed kinds', () => {
    const unexplained = hrefLines.filter((line) => !allowed.some((kind) => kind.matches(line)))

    expect(unexplained).toEqual([])
  })

  it('has SafeLink compute its href with safeHttpUrl and fall back to plain text', () => {
    const safeLink = readFileSync(join('src', 'ui', 'SafeLink.tsx'), 'utf8')

    expect(safeLink).toMatch(/const href = safeHttpUrl\(url\)/)
    expect(safeLink).toMatch(/if \(!href\) return <span>\{url\}<\/span>/)
  })

  it('makes the Blob address of the export from a Blob, not from stored text', () => {
    const exportButton = readFileSync(join('src', 'ui', 'ExportButton.tsx'), 'utf8')

    expect(exportButton).toMatch(/const url = URL\.createObjectURL\(/)
  })

  it('has no `<a` element in src/ui that lacks one of those hrefs', () => {
    const anchors = uiSources.flatMap(({ path, text }) => [...text.matchAll(/<a\b[^>]*>/gs)].map((match) => ({ path, tag: match[0] })))

    expect(anchors.length).toBeGreaterThanOrEqual(5)
    for (const { tag } of anchors) expect(tag).toMatch(/href=\{(routeHash\(|href\})/)
  })

  it('sets an image source only from an attachment Blob address', () => {
    const sources = hits(uiSources, /\bsrc=\{/)

    expect(sources.length).toBeGreaterThanOrEqual(2)
    for (const line of sources) expect(line).toMatch(/src=\{imageUrl\}/)
  })
})
