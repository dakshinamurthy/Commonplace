import { chmod, mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { claudeCli } from './claude'

// TC-025 and TC-SEC-AI-06 (D-23, security F-1): Claude Code starts in a fresh, empty folder of its
// own, so no project's CLAUDE.md, settings or files are near it, and the folder is gone afterwards.
describe('claudeCli', () => {
  const saved = process.env.COMMONPLACE_CLAUDE
  let folder: string

  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), 'commonplace-claude-test-'))
    const script = join(folder, 'record.mjs')
    await writeFile(
      script,
      `#!/usr/bin/env node
import { readdirSync } from 'node:fs'
const args = process.argv.slice(2)
console.log(JSON.stringify({ cwd: process.cwd(), entries: readdirSync('.'), args }))
if (args.includes('fail')) process.exit(3)
`,
    )
    await chmod(script, 0o755)
    process.env.COMMONPLACE_CLAUDE = script
  })
  afterAll(async () => {
    process.env.COMMONPLACE_CLAUDE = saved
    await rm(folder, { recursive: true, force: true })
  })

  const exists = (path: string) => stat(path).then(() => true, () => false)

  it('runs each call in a new empty temp folder, removed when it ends, with the arguments as given', async () => {
    const claude = claudeCli()
    const first = JSON.parse(await claude(['-p', 'one', '--tools', '']))
    const second = JSON.parse(await claude(['-p', 'two']))

    expect(first.args).toEqual(['-p', 'one', '--tools', ''])
    expect(first.entries).toEqual([])
    expect(first.cwd).toContain('commonplace-claude-')
    expect(first.cwd).not.toBe(second.cwd)
    expect(first.cwd).not.toBe(process.cwd())
    expect(await exists(first.cwd)).toBe(false)
    expect(await exists(second.cwd)).toBe(false)
  })

  it('removes the folder when Claude Code fails too', async () => {
    const claude = claudeCli()
    await expect(claude(['fail'])).rejects.toThrow('claude exited with 3')
  })
})
