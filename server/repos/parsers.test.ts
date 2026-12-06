import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { Language, Parser } from 'web-tree-sitter'
import { GRAMMARS } from './languages.ts'

const root = new URL('../../', import.meta.url)
const json = async (path: string) => JSON.parse(await readFile(new URL(path, root), 'utf8'))

// Security F-6 / TC-SEC-005, TC-SEC-AI-006 / GD-021: the parser packages are exactly the vetted
// ones, pinned exactly, with no native tree-sitter, and every grammar loads from its .wasm.
const VETTED = {
  'web-tree-sitter': '0.27.2',
  'tree-sitter-javascript': '0.25.0',
  'tree-sitter-typescript': '0.23.2',
  'tree-sitter-python': '0.25.0',
  'tree-sitter-go': '0.25.0',
  'tree-sitter-rust': '0.24.0',
  'tree-sitter-java': '0.23.5',
}

describe('parser packages', () => {
  it('are exactly the vetted packages, pinned exactly', async () => {
    const { dependencies, devDependencies } = await json('package.json')
    const parsers = Object.entries({ ...dependencies, ...devDependencies }).filter(([name]) => name.includes('tree-sitter'))
    expect(Object.fromEntries(parsers)).toEqual(VETTED)
  })

  it('install no native tree-sitter, and come from the npm registry', async () => {
    const { packages } = await json('package-lock.json')
    expect(packages['node_modules/tree-sitter']).toBeUndefined()
    for (const [name, version] of Object.entries(VETTED)) {
      expect(packages[`node_modules/${name}`]).toMatchObject({ version, resolved: `https://registry.npmjs.org/${name}/-/${name.split('/').at(-1)}-${version}.tgz` })
    }
  })

  it('load every grammar from its .wasm', async () => {
    await Parser.init()
    const require = createRequire(import.meta.url)
    for (const file of Object.values(GRAMMARS)) expect((await Language.load(require.resolve(file))).abiVersion).toBeGreaterThanOrEqual(14)
  })
})
