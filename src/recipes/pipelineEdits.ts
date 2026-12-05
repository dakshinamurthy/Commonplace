import { MAX_STEPS, type Pipeline, type Step } from './pipeline'

// Insert, remove and move a pipe (spec R-007). Each answers the new pipeline and the pipe's place
// in it, or undefined when the edit isn't allowed: a 13th pipe, removing the only one, or moving
// past either end. The pipeline given is never changed.
export interface PipelineEdit {
  pipeline: Pipeline
  index: number
}

// A new pipe, opened empty in the editor; one left empty is dropped, never saved (UF-004).
export const EMPTY_STEP: Step = { verb: '', does: '', kind: 'automatic', repeats: false, passes: '' }

export function isEmptyStep(step: Step): boolean {
  return !step.verb.trim() && !step.does.trim()
}

export function insertStep(pipeline: Pipeline, after: number): PipelineEdit | undefined {
  if (pipeline.steps.length >= MAX_STEPS) return undefined
  const steps = [...pipeline.steps]
  steps.splice(after + 1, 0, EMPTY_STEP)
  return { pipeline: { ...pipeline, steps }, index: after + 1 }
}

export function removeStep(pipeline: Pipeline, index: number): PipelineEdit | undefined {
  if (pipeline.steps.length <= 1) return undefined
  return { pipeline: { ...pipeline, steps: pipeline.steps.filter((_, i) => i !== index) }, index }
}

// `by` is -1 (earlier) or 1 (later).
export function moveStep(pipeline: Pipeline, index: number, by: -1 | 1): PipelineEdit | undefined {
  const to = index + by
  if (to < 0 || to >= pipeline.steps.length) return undefined
  const steps = [...pipeline.steps]
  const [moved] = steps.splice(index, 1)
  if (!moved) return undefined
  steps.splice(to, 0, moved)
  return { pipeline: { ...pipeline, steps }, index: to }
}
