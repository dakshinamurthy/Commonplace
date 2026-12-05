import { execFile } from 'node:child_process'
import { chmod, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Pipeline, Step } from '../../src/recipes/pipeline'
import { RecipeStore } from './store'

const SCRIPT = new URL('./scheduled.ts', import.meta.url).pathname
const step = (verb: string, kind: Step['kind'] = 'automatic'): Step => ({ verb, does: `${verb}.`, kind, repeats: false, passes: '' })
const pipeline = (steps: Step[], inputs: Pipeline['inputs'] = []): Pipeline => ({ title: 'T', summary: '', schedule: 'Every Monday', inputs, steps })

// T-007 seam: scheduled.ts run the way launchd runs it, a node process with the plist's env, on a
// folder of its own, with stand-ins for claude and pgrep. launchd's own firing is the real check
// in the task notes.
let home: string
let bin: string
let store: RecipeStore
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'commonplace-scheduled-'))
  bin = await mkdtemp(join(tmpdir(), 'commonplace-scheduled-bin-'))
  store = new RecipeStore(home)
  // Prints what `claude -p --output-format stream-json --verbose` does: the session's tools, then the result.
  const events = [{ type: 'system', subtype: 'init', tools: ['Read'] }, { type: 'result', is_error: false, result: 'Read it. SECRET-PAGE' }]
  await script('claude', `#!/usr/bin/env node\nprocess.stdout.write(${JSON.stringify(events.map((event) => JSON.stringify(event)).join('\n'))})\n`)
  await chrome(true)
})
afterEach(async () => {
  await rm(home, { recursive: true, force: true })
  await rm(bin, { recursive: true, force: true })
})

async function script(name: string, body: string) {
  await writeFile(join(bin, name), body)
  await chmod(join(bin, name), 0o755)
}
const chrome = (open: boolean) => script('pgrep', `#!/bin/sh\n[ "$1 $2" = "-x Google Chrome" ] && exit ${open ? 0 : 1}\nexit 2\n`)

function fire(arg: string, env: Record<string, string> = {}): Promise<{ code: number; output: string }> {
  const base = { COMMONPLACE_HOME: home, COMMONPLACE_CLAUDE: join(bin, 'claude'), COMMONPLACE_PGREP: join(bin, 'pgrep'), PATH: process.env.PATH ?? '', TMPDIR: tmpdir() }
  return new Promise((resolve) => {
    execFile(process.execPath, ['--no-warnings', SCRIPT, arg], { env: { ...base, ...env } }, (error, stdout, stderr) => {
      resolve({ code: error ? Number(error.code ?? 1) : 0, output: stdout + stderr })
    })
  })
}
const runs = async (recipeId: string) => {
  const folder = join(home, 'runs', recipeId)
  const names = await readdir(folder).catch(() => [])
  return Promise.all(names.map(async (name) => JSON.parse(await readFile(join(folder, name), 'utf8'))))
}

describe('scheduled.ts', () => {
  // UF-006, R-009: reads on its own, stops at the asking pipe, and leaves it for the user.
  it('runs a scheduled recipe to its asking pipe and leaves it waiting', async () => {
    const recipe = await store.saveRecipe(pipeline([step('read ads'), step('update skills', 'asks')]), {})
    const { code, output } = await fire(recipe.id)
    expect(code).toBe(0)
    const [run] = await runs(recipe.id)
    expect(run).toMatchObject({ trigger: 'schedule', status: 'waiting', step: 1, found: ['Read it. SECRET-PAGE'] })
    expect(output).toContain(`run ${run.id} waiting`)
  })

  // TC-019 (D-7): a firing while the last run still goes or waits is skipped.
  it('TC-019 skips a firing while a run of the recipe is waiting, with a log line and no new run', async () => {
    const recipe = await store.saveRecipe(pipeline([step('update skills', 'asks')]), {})
    await fire(recipe.id)
    const { code, output } = await fire(recipe.id)
    expect(code).toBe(0)
    expect(await runs(recipe.id)).toHaveLength(1)
    expect(output).toMatch(/skipped: run [0-9a-f-]{36} is waiting/)
  })

  // TC-020 (D-4, R-100): no unattended Chrome or Claude Code; the card says why.
  it('TC-020 saves a failed run when Chrome is not open', async () => {
    const recipe = await store.saveRecipe(pipeline([step('read ads')]), {})
    await chrome(false)
    expect((await fire(recipe.id)).code).toBe(0)
    expect(await runs(recipe.id)).toEqual([expect.objectContaining({ trigger: 'schedule', status: 'failed', reason: "Scheduled run didn't start: Chrome isn't open" })])
    expect((await store.getRecipe(recipe.id))?.lastRun?.reason).toBe("Scheduled run didn't start: Chrome isn't open")
  })

  it('TC-020 saves a failed run when the claude path is missing', async () => {
    const recipe = await store.saveRecipe(pipeline([step('read ads')]), {})
    await fire(recipe.id, { COMMONPLACE_CLAUDE: join(bin, 'gone', 'claude') })
    expect(await runs(recipe.id)).toEqual([expect.objectContaining({ status: 'failed', reason: "Scheduled run didn't start: Claude Code not found" })])
  })

  // TC-021 (D-17, GD-001): a missing answer or document fails at the start, by name.
  it('TC-021 fails "Needs Resume" when the document is missing, and "Needs <name>" for an unanswered input', async () => {
    const resume = await store.saveRecipe(pipeline([step('read resume')], [{ name: 'Resume', question: 'Your resume', kind: 'file' }]), {})
    await fire(resume.id)
    expect(await runs(resume.id)).toEqual([expect.objectContaining({ status: 'failed', reason: 'Needs Resume' })])

    const role = await store.saveRecipe(pipeline([step('read ads')], [{ name: 'Target role', question: 'Which role?', kind: 'text' }]), { 'Target role': ' ' })
    await fire(role.id)
    expect(await runs(role.id)).toEqual([expect.objectContaining({ status: 'failed', reason: 'Needs Target role' })])
  })

  it('logs a deleted recipe and exits 0, with no run', async () => {
    const { code, output } = await fire('0f8fad5b-d9cb-469f-a165-70867728950e')
    expect(code).toBe(0)
    expect(output).toContain('0f8fad5b-d9cb-469f-a165-70867728950e: no such recipe')
    expect(await readdir(home)).toEqual([])
  })

  // TC-SEC-05 (D-22, F-6): only a recipe id, and nothing touched otherwise.
  it.each(['../x', '%2e%2e', '', 'not-a-uuid'])('TC-SEC-05 refuses %j and touches no file', async (arg) => {
    const { code } = await fire(arg)
    expect(code).not.toBe(0)
    expect(await readdir(home)).toEqual([])
  })

  // TC-SEC-10 (F-9): the launchd log gets ids and statuses, never inputs or what a page said.
  it('TC-SEC-10 keeps inputs and page text out of the log', async () => {
    const recipe = await store.saveRecipe(pipeline([step('read ads')], [{ name: 'Role', question: 'Which role?', kind: 'text' }]), { Role: 'SECRET-INPUT' })
    const { output } = await fire(recipe.id)
    expect((await runs(recipe.id))[0]).toMatchObject({ status: 'done', found: ['Read it. SECRET-PAGE'] })
    expect(output).not.toContain('SECRET-INPUT')
    expect(output).not.toContain('SECRET-PAGE')
  })

  // TC-SEC-02, other half (security F-4): a scheduled run never says yes for the user.
  it('TC-SEC-02 never answers a waiting pipe', async () => {
    expect(await readFile(SCRIPT, 'utf8')).not.toMatch(/\.answer\(/)
  })
})
