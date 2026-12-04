#!/usr/bin/env node
// Stands in for the `claude` CLI in tests (COMMONPLACE_CLAUDE), so no test spends a real run. It
// serves two callers:
// - the store's title-and-tag suggestion (server/store/suggest.ts), which passes `--tools ''` and
//   the screenshot's text on stdin: the title is the text's first line, with fixed tags. A text
//   containing FAKE_CLAUDE_FAIL exits non-zero, so tests can see a failed suggestion;
// - recipes (server/recipes/), which pass the prompt in `-p`: asked for a pipeline (--json-schema)
//   it answers the Naukri recipe; asked to run a step, it answers what that step found.
const args = process.argv.slice(2)

if (args.includes('--tools')) answerSuggestion()
else answerRecipe()

function answerSuggestion() {
  let input = ''
  process.stdin.on('data', (chunk) => (input += chunk))
  process.stdin.on('end', () => {
    if (input.includes('FAKE_CLAUDE_FAIL')) process.exit(1)
    const title = input.split('\n').find((line) => line.trim())?.trim() ?? 'Untitled'
    process.stdout.write(JSON.stringify({ type: 'result', structured_output: { title: `About ${title}`, tags: ['screenshot', 'Suggested'] } }))
  })
}

function answerRecipe() {
  const pipeline = {
    title: 'Naukri skills',
    summary: 'Keep my Naukri skills in line with Data Analyst ads.',
    schedule: 'Every Monday',
    inputs: [
      { name: 'Target role', question: 'Which role are you aiming for?', kind: 'text' },
      { name: 'Resume', question: 'Upload your current resume', kind: 'file' },
    ],
    steps: [
      { verb: 'read ads', does: 'Read new ads for the role.', kind: 'automatic', repeats: true, passes: '15 ads' },
      { verb: 'rank skills', does: 'Rank the skills the ads ask for.', kind: 'automatic', repeats: false, passes: 'top skills' },
      { verb: 'update skills', does: 'Update the profile skills.', kind: 'asks', repeats: false, passes: '' },
    ],
  }
  const prompt = args[args.indexOf('-p') + 1] ?? ''
  const step = prompt.match(/Now do step \d+, "([^"]+)"/)?.[1]
  const answer = args.includes('--json-schema') ? { structured_output: pipeline } : { result: `Did ${step}.${/Resume is the file at \S+resume\.txt/.test(prompt) ? ' Used your resume.' : ''}` }
  process.stdout.write(JSON.stringify(answer))
}
