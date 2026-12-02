import type { Placeholder, SignalName, Verdict } from './types'

// The fixed list of fields a rules file may name (M-6). A file can only choose among these; it can
// never add a field, so a name like `__proto__` is just an unknown key in these Maps.
export type SignalSpec =
  | { kind: 'enum'; values: readonly string[]; ordered: boolean } // `ordered`: earlier values are lower
  | { kind: 'flag' }
  | { kind: 'text' } // used in reasons only
  | { kind: 'group'; parts: readonly string[] } // `has` asks whether a part was filled in

export const SIGNALS: ReadonlyMap<string, SignalSpec & { name: SignalName }> = new Map([
  ['goal', { name: 'goal', kind: 'text' }],
  ['reviewed', { name: 'reviewed', kind: 'enum', values: ['metadata', 'transcript', 'footage'], ordered: false }],
  ['segment', { name: 'segment', kind: 'group', parts: ['start', 'end'] }],
  ['reference', { name: 'reference', kind: 'group', parts: ['url', 'supports'] }],
  ['addedValue', { name: 'addedValue', kind: 'enum', values: ['low', 'high'], ordered: true }],
  ['offGoal', { name: 'offGoal', kind: 'flag' }],
] as const)

export const VERDICTS: ReadonlyMap<string, Verdict> = new Map(
  (['Not enough evidence', 'Go to the source', 'Skim', 'Watch', 'Skip'] as const).map((verdict) => [verdict, verdict]),
)

// Each placeholder, and the signal it needs the Signals section to list.
export const PLACEHOLDERS: ReadonlyMap<string, { name: Placeholder; needs: SignalName }> = new Map([
  ['goal', { name: 'goal', needs: 'goal' }],
  ['reviewed', { name: 'reviewed', needs: 'reviewed' }],
  ['addedValue', { name: 'addedValue', needs: 'addedValue' }],
  ['segment.start', { name: 'segment.start', needs: 'segment' }],
  ['segment.end', { name: 'segment.end', needs: 'segment' }],
  ['reference.url', { name: 'reference.url', needs: 'reference' }],
  ['reference.supports', { name: 'reference.supports', needs: 'reference' }],
] as const)

export function listOf(names: Iterable<string>): string {
  return [...names].join(', ')
}
