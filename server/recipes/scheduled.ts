import { execFile } from 'node:child_process'
import { access, constants } from 'node:fs/promises'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Recipe } from '../../src/recipes/recipe.ts'
import { claudeCli } from './claude.ts'
import { Runs } from './runs.ts'
import { RecipeStore, UUID } from './store.ts'

// What launchd starts at a recipe's scheduled time (technical-design.md D-5, ADR 0010), also with
// Commonplace closed: `node scheduled.ts <recipe id>`. It runs the recipe's pipes until the first
// asking pipe, saves the run as waiting there, and exits; the user answers later in the app. It
// never answers for them (security F-4). Its output goes to the job's log file, so every line
// carries ids and statuses only, never inputs or what a page said (F-9).

const NOT_STARTED = "Scheduled run didn't start"

export interface Checks {
  chromeOpen: () => Promise<boolean>
  claudeFound: () => Promise<boolean>
}

// One firing. Always 0 for a recipe id: a skipped or failed firing is recorded, not retried.
export async function fireRecipe(recipeId: string, store: RecipeStore, runs: Runs, checks: Checks): Promise<number> {
  const recipe = await store.getRecipe(recipeId)
  if (!recipe) return done(`${recipeId}: no such recipe, nothing to run`)
  if (recipe.activeRun) return done(`${recipeId}: skipped: run ${recipe.activeRun.id} is ${recipe.activeRun.status}`) // D-7
  const reason = await whyNotStart(recipe, store, checks)
  if (reason) {
    const run = await runs.notStarted(recipe, 'schedule', reason)
    return done(`${recipeId}: run ${run.id} failed to start`)
  }
  const run = await runs.runUntilPause(recipe, 'schedule')
  return done(`${recipeId}: run ${run.id} ${run.status}`)
}

// What the card says when a run can't start: a missing answer or document first (D-17), then no
// Chrome or no Claude Code (D-4). Nothing unattended opens Chrome.
async function whyNotStart(recipe: Recipe, store: RecipeStore, checks: Checks): Promise<string | undefined> {
  for (const input of recipe.pipeline.inputs) {
    const given = input.kind === 'file' ? await store.findDocument(input.name) : recipe.inputs[input.name]?.trim()
    if (!given) return `Needs ${input.name}`
  }
  if (!(await checks.chromeOpen())) return `${NOT_STARTED}: Chrome isn't open`
  if (!(await checks.claudeFound())) return `${NOT_STARTED}: Claude Code not found`
  return undefined
}

function done(line: string): number {
  process.stdout.write(`${new Date().toISOString()} scheduled recipe ${line}\n`)
  return 0
}

// `pgrep -x "Google Chrome"` exits 0 when Chrome runs. Tests name a stand-in (COMMONPLACE_PGREP).
function chromeOpen(): Promise<boolean> {
  const pgrep = process.env.COMMONPLACE_PGREP ?? '/usr/bin/pgrep'
  return new Promise((resolve) => execFile(pgrep, ['-x', 'Google Chrome'], (error) => resolve(!error)))
}

// The claude the plist names (an absolute path, D-5), or one on PATH, and runnable.
async function claudeFound(): Promise<boolean> {
  const named = process.env.COMMONPLACE_CLAUDE ?? 'claude'
  const candidates = named.includes('/') ? [named] : (process.env.PATH ?? '').split(delimiter).map((dir) => join(dir, named))
  for (const path of candidates) {
    if (await access(path, constants.X_OK).then(() => true, () => false)) return true
  }
  return false
}

async function main(arg: string | undefined): Promise<number> {
  // Only a recipe id reaches the disk (D-22): a path or anything else is refused before any file.
  if (!arg || !UUID.test(arg)) {
    console.error('scheduled recipe: not a recipe id')
    return 2
  }
  const store = new RecipeStore(process.env.COMMONPLACE_HOME ?? join(homedir(), '.commonplace'))
  return fireRecipe(arg, store, new Runs(claudeCli(), store), { chromeOpen, claudeFound })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = await main(process.argv[2])
