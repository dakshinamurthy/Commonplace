import { randomUUID } from 'node:crypto'
import type { Recipe } from '../../src/recipes/recipe.ts'
import type { RunTrigger, RunView } from '../../src/recipes/run.ts'
import { type Claude, readStepAnswer, watchStepTools } from './claude.ts'
import { argsFor, type RunFiles } from './prompts.ts'
import { notWaiting, REASON, type RunRecord, runView } from './runRecord.ts'
import type { RecipeStore } from './store.ts'

type RunStore = Pick<RecipeStore, 'saveRun' | 'getRun' | 'listRuns' | 'runFiles' | 'getRecipe'>
type RunnableRecipe = Pick<Recipe, 'id' | 'pipeline' | 'inputs'>

// Recipe runs, from the app or a recipe's schedule. A run lives on disk, not in this process
// (technical-design.md D-2): each step's output is written as it goes, and at an asking pipe the
// run is saved as `waiting` and its loop ends. Allow once, in whichever process answers, reads the
// file and carries on. Each step is its own `claude -p` (prompts.ts).
export class Runs {
  private answering = new Set<string>() // two answers in this process can't both win (D-20)
  private starting = new Set<string>() // recipe ids between the route's check and the first save (D-5)

  private claude: Claude
  private store: RunStore
  private now: () => Date

  // Plain fields, not constructor parameter properties: scheduled.ts runs under node's type
  // stripping, which has no parameter properties (tsconfig erasableSyntaxOnly holds the line).
  constructor(claude: Claude, store: RunStore, now: () => Date = () => new Date()) {
    this.claude = claude
    this.store = store
    this.now = now
  }

  // Run on the card: answers at once, while the run goes on. undefined when another start of this
  // recipe is still being saved, so a double submit can't start two runs (review D-5).
  async start(recipe: RunnableRecipe, trigger: RunTrigger = 'app'): Promise<RunView | undefined> {
    if (this.starting.has(recipe.id)) return undefined
    this.starting.add(recipe.id)
    try {
      const run = await this.begin(recipe, trigger, 'running')
      void this.go(run, false)
      return runView(run)
    } finally {
      this.starting.delete(recipe.id)
    }
  }

  // A scheduled run (scheduled.ts): goes until it ends or pauses at an asking pipe, then answers.
  async runUntilPause(recipe: RunnableRecipe, trigger: RunTrigger): Promise<RunView> {
    const run = await this.begin(recipe, trigger, 'running')
    await this.go(run, false)
    return (await this.get(run.id)) ?? runView(run)
  }

  // A run that could not start, saved so its card says why (D-4, D-17).
  async notStarted(recipe: RunnableRecipe, trigger: RunTrigger, reason: string): Promise<RunView> {
    return runView(await this.begin(recipe, trigger, 'failed', reason))
  }

  private async begin({ id: recipeId, pipeline, inputs }: RunnableRecipe, trigger: RunTrigger, status: 'running' | 'failed', reason?: string): Promise<RunRecord> {
    const at = this.stamp()
    const run: RunRecord = { id: randomUUID(), recipeId, at, trigger, status, step: 0, found: [], pipeline, inputs, updatedAt: at, ...(reason && { reason }) }
    await this.store.saveRun(run)
    return run
  }

  async get(id: string): Promise<RunView | undefined> {
    const run = await this.store.getRun(id)
    return run && runView(run)
  }

  // The runs the Recipes tab counts (D-13); expired ones have already read as stopped.
  async waiting(): Promise<RunView[]> {
    return (await this.store.listRuns()).filter((run) => run.status === 'waiting').map(runView)
  }

  // The user's answer at an asking pipe: the only way a waiting run goes on (security F-4). It
  // re-reads the file and acts only on a run still waiting, writing `running` before the pipe
  // starts, so a second answer is refused (D-20). False when nothing was waiting.
  async answer(id: string, allow: boolean): Promise<boolean> {
    if (this.answering.has(id)) return false
    this.answering.add(id)
    try {
      const run = await this.store.getRun(id)
      if (run?.status !== 'waiting') return false
      const answered = notWaiting(run)
      if (!allow) {
        await this.store.saveRun({ ...answered, status: 'stopped', reason: REASON.stopped, updatedAt: this.stamp() })
        return true
      }
      const resumed: RunRecord = { ...answered, status: 'running', updatedAt: this.stamp() }
      await this.store.saveRun(resumed)
      void this.go(resumed, true)
      return true
    } finally {
      this.answering.delete(id)
    }
  }

  // Runs pipes from `run.step` until the end or the next asking pipe. `approved` is the yes for
  // the pipe at `run.step`, and for that pipe only.
  private async go(run: RunRecord, approved: boolean): Promise<void> {
    try {
      const files = await this.store.runFiles(run.pipeline) // documents are read afresh on every resume
      for (; run.step < run.pipeline.steps.length; run.step++) {
        if (run.pipeline.steps[run.step]?.kind === 'asks' && !approved) return await this.pause(run)
        approved = false
        // Saved before the pipe starts, so the card names the pipe running (review R-8); this
        // save also carries what the pipe before it found.
        if (!(await this.saved(run))) return
        run.found.push(await this.runPipe(run, files))
      }
      await this.saved({ ...run, status: 'done' })
    } catch (error) {
      // The message only (e.g. "claude exited with 1"): never the step's prompt or output (F-9).
      const message = error instanceof Error ? error.message : 'unknown error'
      console.error('Recipe run failed.', error instanceof Error ? error.name : '')
      await this.saved({ ...run, status: 'failed', reason: `A step failed: ${message}` })
    }
  }

  // One pipe: its own `claude -p`, with the tools its kind allows and no others (R-3, RR-4). argsFor
  // is the only dispatcher, so an unknown kind fails the run rather than falling back (D-29).
  // A prompt pipe's answer is shown, never fed on: it was made with no tools from text anyone can
  // shape, so it must not steer a later pipe that has Chrome (D-30, security F-2).
  private async runPipe(run: RunRecord, files: RunFiles | undefined): Promise<string> {
    const earlier = run.found.filter((_, index) => run.pipeline.steps[index]?.kind !== 'prompt')
    const { args, allowed } = argsFor(run.pipeline, run.step, { inputs: run.inputs, earlier, files })
    const printed = await this.claude(args, watchStepTools(allowed))
    return readStepAnswer(printed, allowed).slice(0, 4000)
  }

  private async pause(run: RunRecord): Promise<void> {
    await this.saved({ ...run, status: 'waiting', waitingSince: this.stamp() })
  }

  // False when the recipe was deleted while it ran: nothing is written and the run goes no
  // further, so a deleted recipe leaves no run behind (review R-16). A failed write is logged, not
  // thrown: the run goes on.
  private async saved(run: RunRecord): Promise<boolean> {
    try {
      if (!(await this.store.getRecipe(run.recipeId))) return false
      await this.store.saveRun({ ...run, found: [...run.found], updatedAt: this.stamp() })
    } catch (error) {
      console.error('Could not save the recipe run.', error instanceof Error ? error.name : '')
    }
    return true
  }

  private stamp(): string {
    return this.now().toISOString()
  }
}
