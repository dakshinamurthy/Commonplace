// When a recipe runs on its own (spec R-008, technical-design.md D-6). Kept apart from the
// pipeline's `schedule` text: only the user's Turn on makes a launchd job (D-16).
export interface Schedule {
  days: number[] // 0 = Sunday … 6 = Saturday, 1–7 of them, unique, in order
  time: string // "HH:MM", 24-hour
}

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
// Monday first, as the card's chips and labels read.
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6]
const WEEKDAYS = [1, 2, 3, 4, 5]
const DEFAULT: Schedule = { days: [1], time: '09:00' }

// A schedule from the browser or a recipe file, or undefined when any part is out of range.
export function parseSchedule(value: unknown): Schedule | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { days, time } = value as Record<string, unknown>
  if (typeof time !== 'string' || !TIME.test(time) || !Array.isArray(days)) return undefined
  const valid = days.every((day) => Number.isInteger(day) && day >= 0 && day <= 6)
  if (!valid || days.length === 0 || new Set(days).size !== days.length) return undefined
  return { days: [...(days as number[])].sort((a, b) => a - b), time }
}

// The row's prefill from Claude Code's text ("Every Monday" → Monday 09:00). Unclear text gets
// Monday 09:00: the user picks the real days before Turn on.
export function suggestSchedule(text: string): Schedule {
  const lower = text.toLowerCase()
  if (/\b(daily|every day)\b/.test(lower)) return { ...DEFAULT, days: EVERY_DAY }
  if (/\bweekdays\b/.test(lower)) return { ...DEFAULT, days: WEEKDAYS }
  const days = EVERY_DAY.filter((day) => new RegExp(`\\b${DAY_NAMES[day]?.toLowerCase()}s?\\b`).test(lower))
  return days.length > 0 ? { ...DEFAULT, days } : DEFAULT
}

// "Mondays and Thursdays at 08:30", shown on the card while the schedule is on.
export function describeSchedule({ days, time }: Schedule): string {
  if (days.length === 7) return `Every day at ${time}`
  if (days.join() === WEEKDAYS.join()) return `Weekdays at ${time}`
  const names = WEEK_ORDER.filter((day) => days.includes(day)).map((day) => `${DAY_NAMES[day]}s`)
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]
  return `${list} at ${time}`
}
