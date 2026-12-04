import { randomUUID } from 'node:crypto'
import type { Pipeline } from '../../src/recipes/pipeline.ts'
import type { RunView } from '../../src/recipes/run.ts'
import { type Claude, readAnswer } from './claude.ts'
import { rm } from 'node:fs/promises'
import { type RunFiles, stepArgs } from './prompts.ts'

interface Run extends RunView {
  pipeline: Pipeline
  inputs: Record<string, string>
  files?: RunFiles
  answer?: (allow: boolean) => void
}

// Recipe runs started from the app, kept in memory while the server lives. Each step is its own
// `claude -p`, so an asking step can stop the run and wait for the user's yes (the valve in v5).
export class Runs {
  private runs = new Map<string, Run>()

  constructor(private claude: Claude) {}

  // `files` is removed from disk when the run ends, whatever the outcome.
  start(pipeline: Pipeline, inputs: Record<string, string>, files?: RunFiles): RunView {
    const run: Run = { id: randomUUID(), status: 'running', step: 0, found: [], pipeline, inputs, files }
    this.runs.set(run.id, run)
    void this.go(run)
    return view(run)
  }

  get(id: string): RunView | undefined {
    const run = this.runs.get(id)
    return run && view(run)
  }

  // The user's yes or no at a valve; false when the run isn't waiting.
  answer(id: string, allow: boolean): boolean {
    const run = this.runs.get(id)
    if (!run?.answer) return false
    run.answer(allow)
    return true
  }

  private async go(run: Run): Promise<void> {
    try {
      for (; run.step < run.pipeline.steps.length; run.step++) {
        if (run.pipeline.steps[run.step]?.kind === 'asks' && !(await this.waitForYes(run))) {
          run.status = 'stopped'
          return
        }
        run.found.push(await this.doStep(run))
      }
      run.status = 'done'
    } catch (error) {
      console.error('Recipe run failed.', error instanceof Error ? error.name : '')
      run.status = 'failed'
    } finally {
      if (run.files) await rm(run.files.folder, { recursive: true, force: true })
    }
  }

  private waitForYes(run: Run): Promise<boolean> {
    run.status = 'waiting'
    return new Promise((resolve) => {
      run.answer = (allow) => {
        run.answer = undefined
        run.status = 'running'
        resolve(allow)
      }
    })
  }

  private async doStep(run: Run): Promise<string> {
    const printed = await this.claude(stepArgs(run.pipeline, run.step, { inputs: run.inputs, earlier: run.found, files: run.files }))
    return readAnswer(printed)?.text.slice(0, 4000) ?? 'No answer from this step.'
  }
}

function view({ id, status, step, found }: Run): RunView {
  return { id, status, step, found: [...found] }
}
