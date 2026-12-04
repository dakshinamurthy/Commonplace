import { describe, expect, it } from 'vitest'
import { parsePipeline } from './pipeline'

const step = { verb: 'read job ads', does: 'Read 10–15 job ads', kind: 'automatic', repeats: true, passes: '15 job ads' }
const good = { title: 'Naukri', summary: 'Every Monday…', schedule: 'Every Monday', inputs: [{ name: 'Target role', question: 'Which role?' }], steps: [step] }

describe('parsePipeline', () => {
  it('accepts the exact shape', () => {
    expect(parsePipeline(good)).toEqual(good)
  })

  it('drops fields it does not know', () => {
    expect(parsePipeline({ ...good, extra: '<script>' })).toEqual(good)
  })

  it.each([
    ['not an object', 'text'],
    ['no steps', { ...good, steps: [] }],
    ['an unknown kind', { ...good, steps: [{ ...step, kind: 'delete-everything' }] }],
    ['repeats not a boolean', { ...good, steps: [{ ...step, repeats: 'yes' }] }],
    ['a title too long', { ...good, title: 'x'.repeat(301) }],
    ['too many steps', { ...good, steps: Array(13).fill(step) }],
    ['a bad input', { ...good, inputs: [{ name: 1 }] }],
  ])('refuses %s', (_name, value) => {
    expect(parsePipeline(value)).toBeUndefined()
  })
})
