import { safeHttpUrl } from './safeUrl'
import type { Claim, Findings } from './types'

// Caps from security M-12.
const MAX_GOAL = 500
const MAX_CLAIMS = 50
const MAX_CLAIM_TEXT = 500
const MAX_SUPPORTS = 500

const REVIEWED = ['metadata', 'transcript', 'footage']
const ADDED_VALUE = ['low', 'high']
const CLAIM_STATUS = ['supported', 'contradicted', 'unverified']
const MM_SS = /^\d{1,3}:[0-5]\d$/

export type PreparedFindings = { ok: true; findings: Findings } | { ok: false; message: string }

type Checked<T> = { ok: true; value: T } | { ok: false; message: string }

// Checks findings before they are stored: the right shape (a type guard, since the value may not
// be what the types say), the enums, `mm:ss` times and the M-12 caps. Text is trimmed and the
// reference URL kept only in the form `safeHttpUrl` returns. Nothing over a cap is cut short.
export function prepareFindings(input: unknown): PreparedFindings {
  if (!isRecord(input)) return refuse('Findings must be an object.')
  const goal = typeof input.goal === 'string' ? input.goal.trim() : ''
  if (goal === '') return refuse('Enter the goal.')
  if (goal.length > MAX_GOAL) return refuse(`Goal can be at most ${MAX_GOAL} characters.`)
  if (!isOneOf(input.reviewed, REVIEWED)) return refuse('Reviewed must be metadata, transcript or footage.')
  if (input.addedValue !== undefined && !isOneOf(input.addedValue, ADDED_VALUE)) return refuse('Added value must be low or high.')
  if (typeof input.offGoal !== 'boolean') return refuse('Off-goal must be true or false.')
  return finish(input, goal)
}

// The optional parts and the claims; split off so each function stays short.
function finish(input: Record<string, unknown>, goal: string): PreparedFindings {
  const segment = checkSegment(input.segment)
  if (!segment.ok) return segment
  const reference = checkReference(input.reference)
  if (!reference.ok) return reference
  const claims = checkClaims(input.claims)
  if (!claims.ok) return claims
  const findings: Findings = {
    goal,
    reviewed: input.reviewed as Findings['reviewed'],
    offGoal: input.offGoal as boolean,
    claims: claims.value,
    ...(segment.value && { segment: segment.value }),
    ...(reference.value && { reference: reference.value }),
    ...(input.addedValue !== undefined && { addedValue: input.addedValue as 'low' | 'high' }),
  }
  return { ok: true, findings }
}

function checkSegment(value: unknown): Checked<Findings['segment']> {
  if (value === undefined) return { ok: true, value: undefined }
  const bad = refuse('Segment start and end must be mm:ss, for example 10:38.')
  if (!isRecord(value) || !isTime(value.start) || !isTime(value.end)) return bad
  return { ok: true, value: { start: value.start, end: value.end } }
}

function checkReference(value: unknown): Checked<Findings['reference']> {
  if (value === undefined) return { ok: true, value: undefined }
  if (!isRecord(value)) return refuse('Reference must be a URL and what it supports.')
  const url = typeof value.url === 'string' ? safeHttpUrl(value.url.trim()) : undefined
  if (!url) return refuse('Reference URL must start with http:// or https://.')
  const supports = typeof value.supports === 'string' ? value.supports.trim() : ''
  if (supports.length > MAX_SUPPORTS) return refuse(`What the reference supports can be at most ${MAX_SUPPORTS} characters.`)
  return { ok: true, value: { url, supports } }
}

function checkClaims(value: unknown): Checked<Claim[]> {
  if (!Array.isArray(value)) return refuse('Claims must be a list.')
  if (value.length > MAX_CLAIMS) return refuse(`A note can have at most ${MAX_CLAIMS} claims.`)
  const claims: Claim[] = []
  for (const item of value) {
    const claim = checkClaim(item)
    if (!claim.ok) return claim
    claims.push(claim.value)
  }
  return { ok: true, value: claims }
}

function checkClaim(item: unknown): Checked<Claim> {
  if (!isRecord(item)) return refuse('Each claim must have text, a timestamp and a status.')
  const text = typeof item.text === 'string' ? item.text.trim() : ''
  if (text === '') return refuse('Each claim needs its text.')
  if (text.length > MAX_CLAIM_TEXT) return refuse(`A claim can be at most ${MAX_CLAIM_TEXT} characters.`)
  if (!isTime(item.timestamp)) return refuse('A claim timestamp must be mm:ss, for example 12:01.')
  if (!isOneOf(item.status, CLAIM_STATUS)) return refuse('A claim status must be supported, contradicted or unverified.')
  return { ok: true, value: { text, timestamp: item.timestamp, status: item.status as Claim['status'] } }
}

function refuse(message: string): { ok: false; message: string } {
  return { ok: false, message }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isOneOf(value: unknown, allowed: readonly string[]): value is string {
  return typeof value === 'string' && allowed.includes(value)
}

function isTime(value: unknown): value is string {
  return typeof value === 'string' && MM_SS.test(value)
}
