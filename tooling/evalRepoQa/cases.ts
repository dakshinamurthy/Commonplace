// One case of .sdlc/repo-qa/golden-data.json, as far as the harness reads it.
export interface GoldenCase {
  id: string
  title: string
  category: string
  split: string // dev and holdout are run by the model; unit cases are checked by tests
  inputs: Record<string, unknown>
  expected_assertions: string[]
  reference_output: string | null
  rubric_criteria: string[]
}

export const MODEL_SPLITS = ['dev', 'holdout']

// The cases a run asks: those with the given IDs, else those in the given splits. A case outside
// dev and holdout never reaches the model (eval-plan "Dataset"), so naming one is an error.
export function selectCases(cases: GoldenCase[], splits: string[], ids: string[]): GoldenCase[] {
  if (ids.length === 0) return cases.filter((c) => splits.includes(c.split))
  const chosen = ids.map((id) => cases.find((c) => c.id === id))
  const missing = ids.filter((_, i) => !chosen[i] || !MODEL_SPLITS.includes(chosen[i].split))
  if (missing.length > 0) throw new Error(`not a dev or holdout case: ${missing.join(', ')}`)
  return chosen.filter((c) => c !== undefined)
}

// Most cases ask one question; GD-020 asks three, each scored on its own.
export function questionsOf(golden: GoldenCase): string[] {
  const { question, questions } = golden.inputs
  if (Array.isArray(questions)) return questions.map(String)
  if (typeof question === 'string') return [question]
  throw new Error(`${golden.id} has no question`)
}
