import { describe, expect, it } from 'vitest'
import { describeSchedule, parseSchedule, suggestSchedule } from './schedule'

// TC-010 (R-008, D-6): only 1–7 unique weekdays 0–6 and a 24-hour HH:MM make a schedule.
describe('TC-010 parseSchedule', () => {
  it.each([
    ['no days', { days: [], time: '09:00' }],
    ['eight days', { days: [0, 1, 2, 3, 4, 5, 6, 1], time: '09:00' }],
    ['a repeated day', { days: [1, 1], time: '09:00' }],
    ['day 7', { days: [7], time: '09:00' }],
    ['day -1', { days: [-1], time: '09:00' }],
    ['a fractional day', { days: [1.5], time: '09:00' }],
    ['a day as text', { days: ['1'], time: '09:00' }],
    ['24:00', { days: [1], time: '24:00' }],
    ['9:00', { days: [1], time: '9:00' }],
    ['09:60', { days: [1], time: '09:60' }],
    ['no time', { days: [1] }],
    ['not an object', 'Mondays'],
  ])('rejects %s', (_, value) => {
    expect(parseSchedule(value)).toBeUndefined()
  })

  it('accepts every day at 00:00 and one day at 23:59, days in order, nothing else kept', () => {
    expect(parseSchedule({ days: [6, 0, 3, 1, 2, 5, 4], time: '00:00', extra: 'x' })).toEqual({ days: [0, 1, 2, 3, 4, 5, 6], time: '00:00' })
    expect(parseSchedule({ days: [1], time: '23:59' })).toEqual({ days: [1], time: '23:59' })
  })
})

// TC-008 (R-008, D-16): Claude's schedule text prefills the row; anything unclear is Monday 09:00.
describe('TC-008 suggestSchedule', () => {
  it.each([
    ['Every Monday', [1]],
    ['Mondays and Thursdays', [1, 4]],
    ['every friday morning', [5]],
    ['Daily', [0, 1, 2, 3, 4, 5, 6]],
    ['Every day', [0, 1, 2, 3, 4, 5, 6]],
    ['Weekdays', [1, 2, 3, 4, 5]],
    ['', [1]],
    ['When I remember', [1]],
  ])('%j → days %j at 09:00', (text, days) => {
    expect(suggestSchedule(text)).toEqual({ days, time: '09:00' })
  })
})

describe('describeSchedule', () => {
  it.each([
    [{ days: [1], time: '09:00' }, 'Mondays at 09:00'],
    [{ days: [1, 4], time: '08:30' }, 'Mondays and Thursdays at 08:30'],
    [{ days: [0, 1, 5], time: '07:00' }, 'Mondays, Fridays and Sundays at 07:00'],
    [{ days: [1, 2, 3, 4, 5], time: '09:00' }, 'Weekdays at 09:00'],
    [{ days: [0, 1, 2, 3, 4, 5, 6], time: '06:15' }, 'Every day at 06:15'],
  ])('%j → %s', (schedule, text) => {
    expect(describeSchedule(schedule)).toBe(text)
  })
})
