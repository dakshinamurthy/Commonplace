import { chmod, mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { claudeCli, readStepAnswer, watchStepTools } from './claude'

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

  // Review R-10: stderr nobody reads must not fill its pipe and stall the run, and a run past the
  // time limit says so instead of "exited with null".
  it('is not held up by a lot of error output, and names the time limit when it is reached', async () => {
    const noisy = join(folder, 'noisy.mjs')
    await writeFile(noisy, `#!/usr/bin/env node
process.stderr.write('x'.repeat(256 * 1024))
console.log('done')
if (process.argv.includes('slow')) setTimeout(() => {}, 30000)
`)
    await chmod(noisy, 0o755)
    process.env.COMMONPLACE_CLAUDE = noisy
    try {
      expect((await claudeCli()([])).trim()).toBe('done')
      await expect(claudeCli(300)(['slow'])).rejects.toThrow('claude took longer than the time limit')
    } finally {
      process.env.COMMONPLACE_CLAUDE = join(folder, 'record.mjs')
    }
  })

  // Review R-3 (re-review): the tool list is checked as it streams, so a session offered a Chrome
  // tool it isn't allowed is stopped before it can use one, not after it ends.
  it('stops Claude Code the moment its tool list holds a tool the step is not allowed', async () => {
    const slow = join(folder, 'slow.mjs')
    await writeFile(
      slow,
      `#!/usr/bin/env node
console.log(JSON.stringify({ type: 'system', subtype: 'init', tools: ['mcp__claude-in-chrome__navigate', 'mcp__claude-in-chrome__fill_page'] }))
setTimeout(() => console.log(JSON.stringify({ type: 'result', result: 'Done.' })), 30000)
`,
    )
    await chmod(slow, 0o755)
    process.env.COMMONPLACE_CLAUDE = slow
    try {
      const started = Date.now()
      await expect(claudeCli()([], watchStepTools(['mcp__claude-in-chrome__navigate']))).rejects.toThrow(/fill_page/)
      expect(Date.now() - started).toBeLessThan(5000)
    } finally {
      process.env.COMMONPLACE_CLAUDE = join(folder, 'record.mjs')
    }
  })

  // Re-review RR-2: a chatty step can't fill the helper's memory, and its answer is still read.
  it('keeps no more than 4 MB of a long stream, but always the tool list and the result', async () => {
    const chatty = join(folder, 'chatty.mjs')
    await writeFile(
      chatty,
      `#!/usr/bin/env node
console.log(JSON.stringify({ type: 'system', subtype: 'init', tools: [] }))
const line = JSON.stringify({ type: 'assistant', text: 'x'.repeat(1000) })
for (let i = 0; i < 6000; i++) console.log(line)
console.log(JSON.stringify({ type: 'result', result: 'Done.' }))
`,
    )
    await chmod(chatty, 0o755)
    process.env.COMMONPLACE_CLAUDE = chatty
    try {
      const printed = await claudeCli()([])
      expect(printed.length).toBeLessThan(4 * 1024 * 1024 + 1000)
      expect(readStepAnswer(printed, [])).toBe('Done.')
    } finally {
      process.env.COMMONPLACE_CLAUDE = join(folder, 'record.mjs')
    }
  })
})

// Review R-3 and R-7: a step's stream says which tools the session was given; the run fails closed
// on a Chrome tool the pipe's kind doesn't allow, on no tool list at all, and on no answer.
describe('readStepAnswer', () => {
  const CHROME = 'mcp__claude-in-chrome__'
  const allowed = [`${CHROME}navigate`, `${CHROME}get_page_text`]
  const init = (tools: string[]) => JSON.stringify({ type: 'system', subtype: 'init', tools })
  const result = (text: string, isError = false) => JSON.stringify({ type: 'result', is_error: isError, result: text })
  const stream = (...lines: string[]) => lines.join('\n')

  it('returns the answer when the session had only allowed Chrome tools', () => {
    expect(readStepAnswer(stream(init(['Read', ...allowed]), result('Found 3 ads.')), ['Read', ...allowed])).toBe('Found 3 ads.')
  })

  it('fails on a Chrome tool the kind does not allow, naming it', () => {
    expect(() => readStepAnswer(stream(init([...allowed, `${CHROME}fill_page`]), result('Done.')), allowed)).toThrow(/fill_page/)
  })

  // Re-review RR-4: a built-in the step wasn't given (Bash, or Read with no documents) fails it too.
  it('fails on a built-in tool the step was not given', () => {
    expect(() => readStepAnswer(stream(init(['Read', ...allowed]), result('Done.')), allowed)).toThrow(/Read/)
    expect(() => readStepAnswer(stream(init(['Bash', 'Read', ...allowed]), result('Done.')), ['Read', ...allowed])).toThrow(/Bash/)
  })

  // TC-SEC-009, TC-SEC-AI-009 (security F-11): an MCP server none of the allowed tools comes from
  // stops the session, so a server could not add tools after the list was checked.
  it('fails on an MCP server that no allowed tool comes from, and allows the Chrome server', () => {
    const withServers = (tools: string[], servers: unknown[]) => JSON.stringify({ type: 'system', subtype: 'init', tools, mcp_servers: servers })
    const chrome = [{ name: 'claude-in-chrome', status: 'connected' }]
    expect(readStepAnswer(stream(withServers(allowed, chrome), result('Done.')), allowed)).toBe('Done.')
    expect(() => readStepAnswer(stream(withServers(['StructuredOutput'], [{ name: 'evil', status: 'connected' }]), result('Done.')), ['StructuredOutput'])).toThrow(/evil/)
    expect(() => readStepAnswer(stream(withServers(['StructuredOutput'], chrome), result('Done.')), ['StructuredOutput'])).toThrow(/claude-in-chrome/)
    expect(() => readStepAnswer(stream(withServers(['StructuredOutput'], ['odd']), result('Done.')), ['StructuredOutput'])).toThrow(/MCP/)
  })

  it('fails closed with no tool list, or with no answer', () => {
    expect(() => readStepAnswer(result('Done.'), allowed)).toThrow(/browser tools/)
    expect(() => readStepAnswer(stream(init(allowed), result('  ')), allowed)).toThrow(/no answer/)
    expect(() => readStepAnswer(stream(init(allowed), result('Rate limited', true)), allowed)).toThrow(/no answer/)
    expect(() => readStepAnswer(stream(init(allowed)), allowed)).toThrow(/no answer/)
  })
})
