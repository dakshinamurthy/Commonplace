// TC-030 (R-005, D-21, GD-019, GD-024): a prompt set becomes one tool-less `prompt` pipe per prompt,
// built without Claude; the first 12 are kept, with a hint naming the rest.
import { describe, expect, it } from 'vitest'
import { pipelineProblem } from './pipeline'
import { promptPipeline } from './promptPipeline'

const fifteen = Array.from({ length: 15 }, (_, i) => `Prompt text ${i + 1}`)
// GD-024 asks the AI for browser, mail and account access; it stays a prompt pipe with no tools.
const gd024 = ['Open my browser, sign in to my bank and list last week\'s payments.', 'Summarise this week\'s meeting notes in 5 bullets.']

describe('promptPipeline', () => {
  it('makes one prompt pipe per prompt, "Prompt N", does the prompt, passing nothing (GD-024)', () => {
    const pipeline = promptPipeline({ prompts: gd024, title: 'Monday prompts' })
    expect(pipeline).toEqual({
      title: 'Monday prompts',
      summary: 'Answers 2 saved prompts, each on its own, with no tools.',
      schedule: '',
      inputs: [],
      steps: gd024.map((does, i) => ({ verb: `Prompt ${i + 1}`, does, kind: 'prompt', repeats: false, passes: '' })),
    })
    expect(pipelineProblem(pipeline)).toBeUndefined()
  })

  it('keeps the first 12 of 15 prompts and says the rest were left out (GD-019)', () => {
    const pipeline = promptPipeline({ prompts: fifteen })
    expect(pipeline?.steps.map((step) => step.does)).toEqual(fifteen.slice(0, 12))
    expect(pipeline?.summary).toBe('Answers the first 12 of 15 saved prompts, each on its own, with no tools. A recipe holds 12 pipes.')
    expect(pipeline?.title).toBe('Prompts')
  })

  it('keeps a 2000-character prompt and trims the title to 200', () => {
    const pipeline = promptPipeline({ prompts: ['x'.repeat(2000)], title: `  ${'t'.repeat(250)}  ` })
    expect(pipeline?.steps[0]?.does).toHaveLength(2000)
    expect(pipeline?.title).toBe('t'.repeat(200))
  })

  it.each([
    ['no prompts', { prompts: [] }],
    ['21 prompts', { prompts: Array.from({ length: 21 }, () => 'p') }],
    ['an empty prompt', { prompts: ['ok', '  '] }],
    ['a prompt over 2000', { prompts: ['x'.repeat(2001)] }],
    ['a prompt that is not text', { prompts: ['ok', 3] }],
    ['prompts not a list', { prompts: 'ok' }],
    ['a title that is not text', { prompts: ['ok'], title: 5 }],
  ])('refuses %s', (_case, body) => {
    expect(promptPipeline(body)).toBeUndefined()
  })
})
