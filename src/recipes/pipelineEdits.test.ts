import { describe, expect, it } from 'vitest'
import type { Pipeline, Step } from './pipeline'
import { EMPTY_STEP, insertStep, isEmptyStep, moveStep, removeStep } from './pipelineEdits'

const pipe = (verb: string): Step => ({ verb, does: `Does ${verb}.`, kind: 'automatic', repeats: false, passes: '' })
const pipeline = (...verbs: string[]): Pipeline => ({ title: 'T', summary: '', schedule: '', inputs: [], steps: verbs.map(pipe) })
const verbs = (edit: { pipeline: Pipeline } | undefined) => edit?.pipeline.steps.map((s) => s.verb)

// TC-007, pipeline half (R-007): each edit gives the new pipeline and where the pipe ended up.
describe('pipeline edits', () => {
  it('inserts an empty pipe after the one named, and refuses a 13th', () => {
    const edit = insertStep(pipeline('A', 'B', 'C'), 0)
    expect(verbs(edit)).toEqual(['A', '', 'B', 'C'])
    expect(edit?.index).toBe(1)
    expect(edit?.pipeline.steps[1]).toEqual(EMPTY_STEP)
    expect(verbs(insertStep(pipeline('A', 'B'), 1))).toEqual(['A', 'B', ''])
    expect(insertStep(pipeline(...'ABCDEFGHIJKL'), 3)).toBeUndefined()
  })

  it('removes a pipe, and refuses to remove the last one', () => {
    const edit = removeStep(pipeline('A', 'B', 'C'), 1)
    expect(verbs(edit)).toEqual(['A', 'C'])
    expect(removeStep(pipeline('A'), 0)).toBeUndefined()
  })

  it('moves a pipe earlier or later and says where it went; nothing past either end', () => {
    expect(moveStep(pipeline('A', 'B', 'C'), 0, 1)).toEqual({ pipeline: pipeline('B', 'A', 'C'), index: 1 })
    expect(moveStep(pipeline('A', 'B', 'C'), 2, -1)).toEqual({ pipeline: pipeline('A', 'C', 'B'), index: 1 })
    expect(moveStep(pipeline('A', 'B', 'C'), 0, -1)).toBeUndefined()
    expect(moveStep(pipeline('A', 'B', 'C'), 2, 1)).toBeUndefined()
  })

  it('never changes the pipeline it was given', () => {
    const original = pipeline('A', 'B', 'C')
    insertStep(original, 0)
    removeStep(original, 0)
    moveStep(original, 0, 1)
    expect(original).toEqual(pipeline('A', 'B', 'C'))
  })

  it('calls a pipe empty only when its label and sentence are blank', () => {
    expect(isEmptyStep(EMPTY_STEP)).toBe(true)
    expect(isEmptyStep({ ...EMPTY_STEP, verb: '  ', passes: 'x' })).toBe(true)
    expect(isEmptyStep({ ...EMPTY_STEP, does: 'Reads.' })).toBe(false)
  })
})
