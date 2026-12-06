import type { NewChunk } from './indexDb.ts'

// What the AST chunker knows about each of the six languages (design D-4, D-6): which file
// extensions it parses, which grammar `.wasm` parses them, and which tree-sitter node types are
// definitions, containers and calls. Every other file is chunked as text.
export type Language = 'javascript' | 'typescript' | 'tsx' | 'python' | 'go' | 'rust' | 'java'

// Grammar files, resolved from each package's folder (security F-6: only the vetted packages).
export const GRAMMARS: Record<Language, string> = {
  javascript: 'tree-sitter-javascript/tree-sitter-javascript.wasm',
  typescript: 'tree-sitter-typescript/tree-sitter-typescript.wasm',
  tsx: 'tree-sitter-typescript/tree-sitter-tsx.wasm',
  python: 'tree-sitter-python/tree-sitter-python.wasm',
  go: 'tree-sitter-go/tree-sitter-go.wasm',
  rust: 'tree-sitter-rust/tree-sitter-rust.wasm',
  java: 'tree-sitter-java/tree-sitter-java.wasm',
}

const EXTENSIONS: Record<string, Language> = {
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript',
  ts: 'typescript', mts: 'typescript', cts: 'typescript', tsx: 'tsx',
  py: 'python', go: 'go', rs: 'rust', java: 'java',
}

export function languageOf(path: string): Language | 'markdown' | undefined {
  const extension = path.slice(path.lastIndexOf('.') + 1).toLowerCase()
  if (extension === 'md' || extension === 'markdown') return 'markdown'
  return path.includes('.') ? EXTENSIONS[extension] : undefined
}

// Functions and methods: one chunk each, nested functions included in it.
const FUNCTIONS = new Set([
  'function_declaration', 'generator_function_declaration', 'function_definition', 'function_item',
  'method_definition', 'method_declaration', 'constructor_declaration',
])
// Always methods, wherever they sit (a Go method is declared outside its type).
const METHODS = new Set(['method_definition', 'method_declaration', 'constructor_declaration'])
// Classes and their kin: the header is a chunk of its own and the members are walked.
const CONTAINERS = new Set([
  'class_declaration', 'abstract_class_declaration', 'class_definition', 'interface_declaration', 'enum_declaration',
  'record_declaration', 'struct_item', 'enum_item', 'trait_item', 'impl_item', 'type_spec',
])
// `const retry = async () => {}` is a function in JS and TS code.
const FUNCTION_VALUES = new Set(['arrow_function', 'function_expression', 'function'])

export const CALLS = new Set(['call_expression', 'new_expression', 'call', 'method_invocation', 'object_creation_expression'])
// The field holding what is called, by call node type across the grammars.
export const CALLEE_FIELDS = ['function', 'constructor', 'name', 'type']

export interface SyntaxNodeLike {
  type: string
  childForFieldName(field: string): SyntaxNodeLike | null
}

export type UnitKind = Exclude<NewChunk['kind'], 'section' | 'lines'>

// The chunk kind a node starts, or undefined when it starts none; `inClass` makes a function a method.
export function unitKind(node: SyntaxNodeLike, inClass: boolean): UnitKind | undefined {
  if (CONTAINERS.has(node.type)) return 'class'
  if (FUNCTIONS.has(node.type)) return METHODS.has(node.type) || inClass ? 'method' : 'function'
  const value = node.type === 'variable_declarator' ? node.childForFieldName('value') : null
  if (value && FUNCTION_VALUES.has(value.type)) return 'function'
  return undefined
}
