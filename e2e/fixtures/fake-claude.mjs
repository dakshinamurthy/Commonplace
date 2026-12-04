#!/usr/bin/env node
// Stands in for the `claude` CLI in E2E (COMMONPLACE_CLAUDE). Asked for a pipeline (--json-schema),
// it answers the Naukri recipe; asked to run a step, it answers what that step found.
const args = process.argv.slice(2)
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
const answer = args.includes('--json-schema') ? { structured_output: pipeline } : { result: `Did ${step}.${/Resume is the file at \S+document-1\.txt/.test(prompt) ? ' Used your resume.' : ''}` }
process.stdout.write(JSON.stringify(answer))
