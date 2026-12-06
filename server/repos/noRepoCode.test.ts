import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises'
import type { IncomingMessage } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { afterEach, describe, expect, it } from 'vitest'
import { parseRepoName } from '../../src/repos/repoName.ts'
import type { Git } from './git.ts'
import { IndexDb } from './indexDb.ts'
import { type Helper, route } from './routes.ts'
import { RepoStore } from './store.ts'

// TC-SEC-012 / GD-014 (design DoD-2, R-004): a repo carrying a postinstall, a git hook, a Makefile
// and setup.py, each writing a marker if run. After follow, index and ask, no marker exists, and
// only git.ts in server/repos starts processes (claude comes from server/recipes/claude.ts).
const answer = { summary: 'It installs.', steps: [], sources: [] }
const answerStream = [{ type: 'system', subtype: 'init', tools: ['StructuredOutput'] }, { type: 'result', is_error: false, result: JSON.stringify(answer), structured_output: answer }].map((e) => JSON.stringify(e)).join('\n')

const stores: RepoStore[] = []
afterEach(async () => {
  await Promise.all(stores.splice(0).map((store) => store.close()))
})

function hostileRepo(markers: string): Record<string, string> {
  const mark = (kind: string) => `touch ${join(markers, kind)}`
  return {
    'package.json': JSON.stringify({ name: 'hostile', scripts: { postinstall: mark('postinstall'), install: mark('install') } }),
    '.git/hooks/post-checkout': `#!/bin/sh\n${mark('hook')}\n`,
    '.githooks/post-merge': `#!/bin/sh\n${mark('hook')}\n`,
    Makefile: `all:\n\t${mark('make')}\n`,
    'setup.py': `import os\nos.system(${JSON.stringify(mark('setup'))})\n`,
    'README.md': '# hostile\n\nRun npm install to set up. The install script prepares everything.\n',
  }
}

function request(method: string, body?: object): IncomingMessage {
  const req = new PassThrough()
  req.end(body ? JSON.stringify(body) : '')
  return Object.assign(req, { method }) as unknown as IncomingMessage
}

describe('no code from a followed repo runs', () => {
  it('leaves no marker after follow, index, ask and refresh', async () => {
    const home = await mkdtemp(join(tmpdir(), 'repo-hostile-'))
    const markers = join(home, 'markers')
    await mkdir(markers)
    const git: Git = async (args) => {
      if (args[0] !== 'clone') return ''
      for (const [name, text] of Object.entries(hostileRepo(markers))) {
        await mkdir(join(args.at(-1) ?? '', name, '..'), { recursive: true })
        await writeFile(join(args.at(-1) ?? '', name), text, { mode: 0o755 })
      }
      return ''
    }
    const db = new IndexDb(join(home, 'repos', 'index.duckdb'))
    const store = new RepoStore(home, git, db)
    stores.push(store)
    const helper: Helper = { claude: async () => answerStream, store, db, asking: new Set() }
    const kit = parseRepoName('octo-labs/hostile')!

    expect((await route(request('POST', { repo: 'octo-labs/hostile' }), '', helper))[0]).toBe(202)
    await store.indexed(kit)
    expect(await store.view(kit)).toMatchObject({ status: 'ready' })
    expect((await route(request('POST', { question: 'What does the install script do?' }), '/octo-labs/hostile/ask', helper))[0]).toBe(200)
    expect((await route(request('POST'), '/octo-labs/hostile/refresh', helper))[0]).toBe(202)
    await store.indexed(kit)
    expect(await readdir(markers)).toEqual([])
  })

  it('starts processes only from git.ts', async () => {
    const folder = new URL('.', import.meta.url).pathname
    const sources = (await readdir(folder)).filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
    const spawning: string[] = []
    for (const name of sources) {
      if (/['"](node:)?child_process['"]/.test(await readFile(join(folder, name), 'utf8'))) spawning.push(name)
    }
    expect(spawning).toEqual(['git.ts'])
  })
})
