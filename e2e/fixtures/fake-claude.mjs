#!/usr/bin/env node
// Stands in for the `claude` CLI in tests (COMMONPLACE_CLAUDE), so no test spends a real run. It
// serves two callers:
// - the store's classification (server/store/classifyAnswer.ts), whose prompt says "You classify
//   items", which passes the screenshot's text on stdin inside <UNTRUSTED_TEXT_nonce>: it answers
//   content, titled "About <first line>" with fixed tags. A first line FAKERECIPE answers recipe;
//   FAKEPROMPTS answers a prompt set of the lines after it. A text containing FAKE_CLAUDE_FAIL exits
//   non-zero. FAKE_CLAUDE_RECORD names a file that each run appends its argv, cwd and stdin to.
//   FAKE_CLAUDE_MODE bends the answer as a misbehaving model might (TC-SEC-AI-07): `zero-width` puts
//   zero-width characters in the title and prompts, `long-title` sends a 500-character title, and
//   `prompt-not-in-text` answers a prompt the text doesn't hold;
// - recipes (server/recipes/), whose prompt or system prompt says "Commonplace recipe": asked for a
//   pipeline (--json-schema) it answers the Naukri recipe; asked to run a step, what that step found;
// - a `prompt` pipe (server/recipes/prompts.ts argsFor), whose system line names a saved prompt.
// Both pass `--tools` (technical-design.md D-23), so the prompt, not the flags, tells them apart.
import { appendFileSync } from 'node:fs'

const args = process.argv.slice(2)

// A prompt pipe's system line (prompt.md, Prompt 2) also says "Commonplace recipe", so it goes first.
if (args.some((arg) => arg.includes('a prompt the user saved from a screenshot'))) answerPrompt()
else if (args.some((arg) => arg.includes('Commonplace recipe'))) answerRecipe()
else answerClassification()

// The tools a session lists at init, from the flags like the real CLI: Read only for `--tools Read`,
// Chrome only with `--chrome`. FAKE_CLAUDE_MODE=chrome-tools lists Chrome tools anyway, so a test can
// prove the run stops a session offered tools it was not given (TC-SEC-AI-02).
function toolsFromFlags() {
  const chrome = ['navigate', 'get_page_text', 'read_page', 'find', 'tabs_context_mcp', 'tabs_create_mcp'].map((tool) => `mcp__claude-in-chrome__${tool}`)
  const read = args[args.indexOf('--tools') + 1] === 'Read' ? ['Read'] : []
  const browser = args.includes('--chrome') || process.env.FAKE_CLAUDE_MODE === 'chrome-tools'
  return [...read, ...(browser ? chrome : [])]
}

function stream(tools, result) {
  process.stdout.write([{ type: 'system', subtype: 'init', tools }, { type: 'result', is_error: false, result }].map((event) => JSON.stringify(event)).join('\n'))
}

// A `prompt` pipe (Prompt 2): answers with the step's number.
function answerPrompt() {
  const prompt = args[args.indexOf('-p') + 1] ?? ''
  stream(toolsFromFlags(), `Answered prompt ${prompt.match(/Now answer step (\d+)/)?.[1]}.`)
}

function answerClassification() {
  let input = ''
  process.stdin.on('data', (chunk) => (input += chunk))
  process.stdin.on('end', () => {
    if (process.env.FAKE_CLAUDE_RECORD) appendFileSync(process.env.FAKE_CLAUDE_RECORD, `${JSON.stringify({ args, cwd: process.cwd(), stdin: input })}\n`)
    if (input.includes('FAKE_CLAUDE_FAIL')) process.exit(1)
    // The first line inside the wrapper tag is the text's own first line.
    const text = input.replace(/^<UNTRUSTED_TEXT_\w+>\n/, '')
    const title = text.split('\n').find((line) => line.trim())?.trim() ?? 'Untitled'
    const answer = misbehave({ ...classified(text), title: `About ${title}`, tags: ['screenshot', 'Suggested'] })
    process.stdout.write(JSON.stringify({ type: 'result', structured_output: answer }))
  })
}

// The type the trigger word on the text's first line asks for; anything else is content.
function classified(text) {
  const [first, ...rest] = text.split('\n</UNTRUSTED_TEXT_')[0].split('\n')
  if (first.trim() === 'FAKERECIPE') return { type: 'recipe', prompts: [] }
  if (first.trim() === 'FAKEPROMPTS') return { type: 'prompt-set', prompts: rest.map((line) => line.trim()).filter(Boolean) }
  return { type: 'content', prompts: [] }
}

function misbehave(answer) {
  const mode = process.env.FAKE_CLAUDE_MODE
  if (mode === 'zero-width') return { ...answer, title: `\u200b${answer.title}\u2066`, prompts: answer.prompts.map((prompt) => `${prompt.slice(0, 2)}\u200b${prompt.slice(2)}`) }
  if (mode === 'long-title') return { ...answer, title: 'L'.repeat(500) }
  if (mode === 'prompt-not-in-text') return { ...answer, prompts: ['A prompt the screenshot never held'] }
  return answer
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
  if (args.includes('--json-schema')) return process.stdout.write(JSON.stringify({ structured_output: pipelineFor(prompt, pipeline) }))
  // A step streams (stream-json): first the tools the session was given, then the result.
  const result = `Did ${step}.${/Resume is the file at \S+resume\.txt/.test(prompt) ? ' Used your resume.' : ''}`
  stream(toolsFromFlags(), result)
}

// The steps the test typed pick the answer: GD-002's LinkedIn recipe, with the posting pipe marked
// automatic so the classifier has to raise it (E2E-001); "make my life easier" gets no pipes (E2E-008);
// "saved jobs" gets three reading pipes for the editor tests (E2E-003, E2E-009).
function pipelineFor(prompt, naukri) {
  const steps = prompt.slice(prompt.lastIndexOf('<UNTRUSTED_STEPS>'))
  if (/make my life easier/i.test(steps)) return { ...naukri, steps: [] }
  if (/saved jobs/i.test(steps)) return savedJobs()
  if (!/linkedin/i.test(steps)) return naukri
  return {
    title: 'Weekly LinkedIn post',
    summary: 'Every Friday, post about the top AI stories on Hacker News.',
    schedule: 'Every Friday',
    inputs: [],
    steps: [
      { verb: 'find posts', does: 'Finds the 3 most-discussed AI posts on Hacker News this week.', kind: 'automatic', repeats: true, passes: '3 stories' },
      { verb: 'write', does: 'Drafts a short summary in your voice.', kind: 'automatic', repeats: true, passes: 'a draft' },
      { verb: 'post it', does: 'Post it on LinkedIn.', kind: 'automatic', repeats: true, passes: '' },
    ],
  }
}

function savedJobs() {
  return {
    title: 'Saved jobs',
    summary: 'List the jobs I saved on Naukri.',
    schedule: '',
    inputs: [],
    steps: [
      { verb: 'open Naukri', does: 'Open Naukri.', kind: 'automatic', repeats: false, passes: 'jobs page' },
      { verb: 'list saved jobs', does: 'Open my saved jobs on Naukri and list them.', kind: 'automatic', repeats: false, passes: 'saved jobs' },
      { verb: 'summarise', does: 'Summarise the saved jobs for me.', kind: 'automatic', repeats: false, passes: '' },
    ],
  }
}
