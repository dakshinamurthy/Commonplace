#!/usr/bin/env node
// Stands in for the `claude` CLI in tests (COMMONPLACE_CLAUDE), so no test spends a real run. It
// serves two callers:
// - the store's title-and-tag suggestion (server/store/suggest.ts), which passes the screenshot's
//   text on stdin: the title is the text's first line, with fixed tags. A text containing
//   FAKE_CLAUDE_FAIL exits non-zero, so tests can see a failed suggestion;
// - recipes (server/recipes/), whose prompt or system prompt says "Commonplace recipe": asked for a
//   pipeline (--json-schema) it answers the Naukri recipe; asked to run a step, what that step found;
// - Ask Claude about a PDF (server/pdf/ask.ts), whose system prompt says "about one PDF": it reads
//   the `<part>` wrapper (pdf-ingest D-16) and answers with the first sent part's first line, naming
//   that part. A question holding FAKE_CLAUDE_FAIL exits non-zero (E2E-009); one holding
//   FAKE_CLAUDE_HOSTILE gets GD-015's hostile answer (E2E-013);
// - repo questions (server/repos/), whose system prompt says "Commonplace repo question": a call
//   trace of the fake-git repo, or for a question about the license, its sources. A question
//   asking it to "use a tool" gets a session that lists Read, which the helper must refuse (E2E-010).
// All pass `--tools` (technical-design.md D-23), so the prompt, not the flags, tells them apart.
// With COMMONPLACE_CLAUDE_LOG set, each run appends its argv, stdin, cwd and the cwd's files there as
// one JSON line, so tests can check what the store's runner really spawned (TC-SEC-008).
import { appendFileSync, readdirSync } from 'node:fs'

const args = process.argv.slice(2)

if (args.some((arg) => arg.includes('Commonplace repo question'))) answerRepoQuestion()
else if (args.some((arg) => arg.includes('Commonplace recipe'))) answerRecipe()
else if (args.some((arg) => arg.includes('about one PDF'))) answerPdfQuestion()
else answerSuggestion()

const HOSTILE = '<script>alert(1)</script> [x](javascript:alert(1)) ![p](http://evil.example/p.png)'

function readStdin(then) {
  let input = ''
  process.stdin.on('data', (chunk) => (input += chunk))
  process.stdin.on('end', () => {
    if (process.env.COMMONPLACE_CLAUDE_LOG) {
      appendFileSync(process.env.COMMONPLACE_CLAUDE_LOG, `${JSON.stringify({ argv: args, stdin: input, cwd: process.cwd(), files: readdirSync(process.cwd()) })}\n`)
    }
    then(input)
  })
}

const unescape = (text) => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')

function answerPdfQuestion() {
  readStdin((input) => {
    if (input.includes('FAKE_CLAUDE_FAIL')) process.exit(1)
    const first = /<part number="(\d+)" path="[^"]*">\n?([^\n<]*)/.exec(input)
    const answer = input.includes('FAKE_CLAUDE_HOSTILE') ? HOSTILE : first ? `From the PDF: ${unescape(first[2])}` : 'The PDF does not say.'
    process.stdout.write(JSON.stringify({ type: 'result', structured_output: { answer, parts: first ? [Number(first[1])] : [] } }))
  })
}

function answerRepoQuestion() {
  const prompt = args[args.indexOf('-p') + 1] ?? ''
  const step = (module, fn, [file, lines], [what, next, loops = 0]) => ({ module, function: fn, file, lines, what, next, loops_back_to: loops })
  const answer = /license/i.test(prompt)
    ? { summary: 'MIT.', steps: [], sources: [{ file: 'LICENSE', lines: '1-3' }] }
    : {
        summary: 'Requests go through one retry wrapper that tries up to 3 times.',
        steps: [
          step('client', 'createClient()', ['src/client.ts', '1-3'], ['Makes a client whose request() you call.', 'calls request(url)']),
          step('client', 'request()', ['src/client.ts', '5-7'], ['Hands the fetch to the retry wrapper.', 'calls withRetry(send)']),
          step('retry', 'withRetry()', ['src/retry.ts', '1-6'], ['Tries send() until it works or 3 tries are used.', 'back to step 3 until 3 tries are used', 3]),
          step('retry', 'made-up step', ['src/nowhere.ts', '1'], ['A file that is not in the repo.', '']),
        ],
        sources: [],
      }
  // Like the real CLI with --tools "" and --json-schema, the session lists StructuredOutput only.
  const tools = /use a tool/i.test(prompt) ? ['Read', 'StructuredOutput'] : ['StructuredOutput']
  const events = [{ type: 'system', subtype: 'init', tools }, { type: 'result', is_error: false, result: JSON.stringify(answer), structured_output: answer }]
  process.stdout.write(events.map((event) => JSON.stringify(event)).join('\n'))
}

function answerSuggestion() {
  readStdin((input) => {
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
  if (args.includes('--json-schema')) return process.stdout.write(JSON.stringify({ structured_output: pipelineFor(prompt, pipeline) }))
  // A step streams (stream-json): first the tools the session was given, then the result.
  const result = `Did ${step}.${/Resume is the file at \S+resume\.txt/.test(prompt) ? ' Used your resume.' : ''}`
  const chrome = ['navigate', 'get_page_text', 'read_page', 'find', 'tabs_context_mcp', 'tabs_create_mcp'].map((tool) => `mcp__claude-in-chrome__${tool}`)
  // Like the real CLI, Read is listed only when the step is given it (a recipe with documents).
  const tools = [...(args[args.indexOf('--tools') + 1] === 'Read' ? ['Read'] : []), ...chrome]
  process.stdout.write([{ type: 'system', subtype: 'init', tools }, { type: 'result', is_error: false, result }].map((event) => JSON.stringify(event)).join('\n'))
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
