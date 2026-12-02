// The reviewer's findings as the rules see them. `notes` stores the same shape; `rules` imports
// nothing from `src/` (architecture map), so the two are kept equal by the compiler where `ui`
// passes one to the other.
export type RuleFindings = {
  goal: string
  reviewed: 'metadata' | 'transcript' | 'footage'
  segment?: { start: string; end: string }
  reference?: { url: string; supports: string }
  addedValue?: 'low' | 'high'
  offGoal: boolean
  claims: ClaimFinding[]
}

export type ClaimFinding = {
  text: string
  timestamp: string
  status: 'supported' | 'contradicted' | 'unverified'
}

export type Verdict = 'Not enough evidence' | 'Go to the source' | 'Skim' | 'Watch' | 'Skip'

// The fields a condition may read, in the order the Signals section lists them.
export type SignalName = 'goal' | 'reviewed' | 'segment' | 'reference' | 'addedValue' | 'offGoal'
export type Operator = '=' | '!=' | '>=' | '<=' | 'has'
export type Condition = { signal: SignalName; operator: Operator; value: string }

// A reason is text and `{placeholders}`; a placeholder is only ever one of these names, so the
// file can never make the code read any other path (M-6).
export type Placeholder =
  | 'goal'
  | 'reviewed'
  | 'addedValue'
  | 'segment.start'
  | 'segment.end'
  | 'reference.url'
  | 'reference.supports'
export type ReasonPart = { kind: 'text'; text: string } | { kind: 'placeholder'; name: Placeholder }

export type Rule = {
  verdict: Verdict
  conditions: Condition[]
  always: boolean
  reason: ReasonPart[]
}

export type RulesError = { row: number; message: string }
export type ParseResult = { ok: true; rules: Rule[] } | { ok: false; error: RulesError }

// What `ui` renders: text as text, a URL as a link that `safeHttpUrl` still has to accept (M-7).
export type Segment = { kind: 'text'; text: string } | { kind: 'url'; url: string }

export type Classification = {
  verdict: Verdict
  reason: Segment[]
  // The relevant segment, when the matching row is about one; the verdict is shown with it.
  segment?: { start: string; end: string }
  goal: string
  reviewed: RuleFindings['reviewed']
  // Claim support is the reviewer's, listed apart from the verdict (D-20, R-013).
  claims: ClaimFinding[]
}
