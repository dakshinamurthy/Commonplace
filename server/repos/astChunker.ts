import type { Node } from 'web-tree-sitter'
import { lineChunks, type Span, spanChunks } from './chunker.ts'
import type { RepoFile } from './files.ts'
import type { NewChunk } from './indexDb.ts'
import { CALLEE_FIELDS, CALLS, type Language, unitKind } from './languages.ts'

// Chunks one parsed code file by its shape (design D-4): a chunk per function and method, a header
// chunk per class (its lines up to the first member that is a chunk of its own), and the lines
// between them as text chunks. Each chunk carries the names it calls, for `chunk_call`.
// Security F-3: the walk is iterative with a depth cap, so deeply nested input can't overflow the stack.
export const MAX_DEPTH = 200
const MAX_NAME = 100
const LEADING_LINES = 12
const LEADING = /comment|attribute_item|decorator/

export function astChunks(file: RepoFile, root: Node, language: Language): NewChunk[] {
  const lines = file.text.split('\n')
  const spans = definitionSpans(root, language)
  trimClassHeaders(spans)
  return withGaps(file, lines, spans, language)
}

interface Visit {
  node: Node
  depth: number
  inClass: boolean
  owner?: Span // the function a call is counted for, once inside one
}

function definitionSpans(root: Node, language: Language): Span[] {
  const spans: Span[] = []
  const stack: Visit[] = [{ node: root, depth: 0, inClass: false }]
  for (let visit = stack.pop(); visit; visit = stack.pop()) {
    const span = visit.owner ? undefined : startedSpan(visit, language)
    if (span) spans.push(span)
    const isClass = span?.kind === 'class'
    const owner = visit.owner ?? (isClass ? undefined : span)
    if (owner && CALLS.has(visit.node.type)) addCall(owner, visit.node)
    stack.push(...children(visit, owner, visit.inClass || isClass))
  }
  return spans.sort((a, b) => a.startLine - b.startLine)
}

// Children to visit, last first so the stack pops them in order; none past the depth cap, so deeper
// nodes stay in their enclosing chunk, their calls uncounted.
function children({ node, depth }: Visit, owner: Span | undefined, inClass: boolean): Visit[] {
  if (depth >= MAX_DEPTH) return []
  const visits: Visit[] = []
  for (const child of node.namedChildren) if (child) visits.push({ node: child, depth: depth + 1, inClass, owner })
  return visits.reverse()
}

function startedSpan({ node, inClass }: Visit, language: Language): Span | undefined {
  const kind = unitKind(node, inClass)
  if (!kind) return undefined
  const named = node.childForFieldName('name') ?? node.childForFieldName('type')
  const symbol = named ? named.text.slice(0, MAX_NAME) : null
  if (kind === 'class' && !symbol) return undefined // an anonymous class is walked, not a chunk
  // `const f = () => {}` starts at its declaration, and a Python function at its decorators.
  const wrapped = node.type === 'variable_declarator' || node.parent?.type === 'decorated_definition'
  const declared = wrapped && node.parent ? node.parent : node
  return { kind, symbol, language, startLine: leadingRow(declared) + 1, endLine: node.endPosition.row + 1, calls: [] }
}

// Where a definition starts, counting the doc comments and attributes right above it.
function leadingRow(node: Node): number {
  let row = node.startPosition.row
  for (let before = node.previousNamedSibling; before && LEADING.test(before.type) && before.endPosition.row >= row - 1; before = before.previousNamedSibling) {
    row = before.startPosition.row
  }
  return row
}

// The last name in what is called: `retry` for `retry()`, `this.#retry()` and `ky.retry()`.
function addCall(owner: Span, call: Node): void {
  const callee = CALLEE_FIELDS.map((field) => call.childForFieldName(field)).find((node) => node)
  if (!callee) return
  const tail = callee.text.slice(-MAX_NAME * 2)
  const name = /[#A-Za-z_$][\w$]*$/.exec(tail)?.[0]
  if (name) owner.calls.push({ line: call.startPosition.row + 1, name: name.slice(0, MAX_NAME) })
}

// A class chunk is its header: its lines up to the first function or class inside it.
function trimClassHeaders(spans: Span[]): void {
  for (const span of spans) {
    if (span.kind !== 'class') continue
    const inner = spans.find((other) => other !== span && other.startLine > span.startLine && other.startLine <= span.endLine)
    if (inner) span.endLine = Math.max(span.startLine, inner.startLine - 1)
  }
}

// Each definition becomes chunks; a function inside one already chunked is part of it. A few lines
// just before a definition (its doc comment, decorators) join its chunk; longer stretches no
// definition covers (imports, top-level code) become text chunks in the file's language.
function withGaps(file: RepoFile, lines: string[], spans: Span[], language: Language): NewChunk[] {
  const chunks: NewChunk[] = []
  let next = 1
  for (const span of spans) {
    if (span.kind !== 'class' && span.endLine < next) continue // inside a function already chunked
    const gap = span.startLine - next
    if (gap > LEADING_LINES) chunks.push(...lineChunks(file, language, next, span.startLine - 1))
    const startLine = gap > LEADING_LINES ? span.startLine : next
    chunks.push(...spanChunks(file.path, lines, { ...span, startLine }))
    next = Math.max(next, span.endLine + 1)
  }
  if (next <= lines.length) chunks.push(...lineChunks(file, language, next, lines.length))
  return chunks
}
