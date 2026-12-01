// The public face of `rules`: pure functions, no React, no storage, nothing from the rest of `src/`.
export { classify } from './classify'
export { LIMITS } from './limits'
export { parseRules } from './parseRules'
export type {
  Classification,
  ClaimFinding,
  ParseResult,
  Rule,
  RuleFindings,
  RulesError,
  Segment,
  Verdict,
} from './types'
