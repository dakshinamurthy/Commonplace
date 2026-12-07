#!/usr/bin/env node
// Stands in for the `claude` CLI in tests (COMMONPLACE_CLAUDE), so no test spends a real run. It
// serves several callers:
// - the store's classification (server/store/classifyAnswer.ts), whose prompt says "You classify
//   items", which passes the screenshot's text on stdin inside <UNTRUSTED_TEXT_nonce>: it answers
//   content, titled "About <first line>" with fixed tags. A first line FAKERECIPE answers recipe;
//   FAKEPROMPTS answers a prompt set of the lines after it. A text containing FAKEFAIL (or the older
//   FAKE_CLAUDE_FAIL) writes its stdin to stderr and exits 1; FAKESHAPE answers the wrong shape,
//   FAKEUNCLEAR answers unclear, FAKEUNSAFE answers ignored (T-006), FAKESLOW answers after 3 s, FAKEHOLD after 10 s (T-007: longer than one OCR, so the next image waits), and FAKESLEEP answers only after 60 s (T-005). FAKE_CLAUDE_RECORD names a file that each run appends its argv, cwd and stdin to.
//   FAKE_CLAUDE_MODE bends the answer as a misbehaving model might (TC-SEC-AI-07): `zero-width` puts
//   zero-width characters in the title and prompts, `long-title` sends a 500-character title, and
//   `prompt-not-in-text` answers a prompt the text doesn't hold. Lifecycle modes misbehave as a
//   process (TC-SEC-06, D-32): `ignore-sigterm` and `hang` never answer (the first shrugs off
//   SIGTERM), `exit-now` exits 1 before reading stdin, and `flood` prints over 1 MB;
// - recipes (server/recipes/), whose prompt or system prompt says "Commonplace recipe": asked for a
//   pipeline (--json-schema) it answers the Naukri recipe; asked to run a step, what that step found;
// - a `prompt` pipe (server/recipes/prompts.ts argsFor), whose system line names a saved prompt;
// - Ask Claude about a PDF (server/pdf/ask.ts), whose system prompt says "about one PDF": it reads
//   the `<part>` wrapper (pdf-ingest D-16) and answers with the first sent part's first line, naming
//   that part. A question holding FAKE_CLAUDE_FAIL exits non-zero (E2E-009); one holding
//   FAKE_CLAUDE_HOSTILE gets GD-015's hostile answer (E2E-013);
// - Ask and Learn over the collection (server/learn/), whose system prompt says "Commonplace
//   collection": it reads the numbered <note> wrappers and answers from each note's first line,
//   citing it. The --json-schema says which: an answer, a course (lessons) or a deck (cards). A
//   request holding FAKE_NOTFOUND answers found: false; FAKE_UNCITED cites a note never sent.
// - repo questions (server/repos/), whose system prompt says "Commonplace repo question": a call
//   trace of the fake-git repo, or for a question about the license, its sources. A question
//   asking it to "use a tool" gets a session that lists Read, which the helper must refuse (E2E-010).
// All pass `--tools` (technical-design.md D-23), so the prompt, not the flags, tells them apart.
// With COMMONPLACE_CLAUDE_LOG set, each run appends its argv, stdin, cwd and the cwd's files there as
// one JSON line, so tests can check what the store's runner really spawned (TC-SEC-008).
import { appendFileSync, readdirSync } from 'node:fs'

const args = process.argv.slice(2)

// A prompt pipe's system line (prompt.md, Prompt 2) also says "Commonplace recipe", so it goes first.
if (args.some((arg) => arg.includes('a prompt the user saved from a screenshot'))) answerPrompt()
else if (args.some((arg) => arg.includes('Commonplace repo question'))) answerRepoQuestion()
else if (args.some((arg) => arg.includes('Commonplace recipe'))) answerRecipe()
else if (args.some((arg) => arg.includes('about one PDF'))) answerPdfQuestion()
else if (args.some((arg) => arg.includes('Commonplace collection'))) answerCollection()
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

function answerClassification() {
  if (misbehaveAsProcess()) return
  readStdin((input) => {
    if (process.env.FAKE_CLAUDE_RECORD) appendFileSync(process.env.FAKE_CLAUDE_RECORD, `${JSON.stringify({ args, cwd: process.cwd(), stdin: input })}\n`)
    if (says(input, 'FAKEFAIL') || input.includes('FAKE_CLAUDE_FAIL')) return failLoudly(input)
    if (says(input, 'FAKESLOW')) return setTimeout(() => answerText(input), 3_000)
    if (says(input, 'FAKEHOLD')) return setTimeout(() => answerText(input), 10_000)
    if (says(input, 'FAKESLEEP')) return setTimeout(() => answerText(input), 60_000)
    answerText(input)
  })
}

// OCR of the test screenshots misreads some capitals (FAKEFAIL came back as FAKEFATL), so trigger
// words are compared with the letters it confuses folded together.
function fold(text) {
  return text.toUpperCase().replace(/[ILT1|!]/g, 'I').replace(/[O0]/g, 'O').replace(/[S5]/g, 'S')
}

function says(text, word) {
  return fold(text).includes(fold(word))
}

// Echoes the text to stderr, so a test can prove stderr never reaches a log (TC-SEC-07).
function failLoudly(input) {
  process.stderr.write(`could not classify: ${input}`)
  process.exit(1)
}

// Whether a lifecycle mode took over the run.
function misbehaveAsProcess() {
  const mode = process.env.FAKE_CLAUDE_MODE
  if (mode === 'exit-now') process.exit(1)
  if (mode === 'ignore-sigterm') process.on('SIGTERM', () => undefined)
  if (mode === 'ignore-sigterm' || mode === 'hang') {
    setInterval(() => undefined, 1_000)
    return true
  }
  if (mode === 'flood') {
    process.stdout.write('x'.repeat(2 * 1024 * 1024))
    return true
  }
  return false
}

function answerText(input) {
  // The first line inside the wrapper tag is the text's own first line.
  const text = input.replace(/^<UNTRUSTED_TEXT_\w+>\n/, '')
  const title = text.split('\n').find((line) => line.trim())?.trim() ?? 'Untitled'
  const answer = misbehave({ ...classified(text), title: `About ${title}`, tags: ['screenshot', 'Suggested'] })
  process.stdout.write(JSON.stringify({ type: 'result', structured_output: answer }))
}

// The type the trigger word on the text's first line asks for; anything else is content.
function classified(text) {
  const [first, ...rest] = text.split('\n</UNTRUSTED_TEXT_')[0].split('\n')
  if (says(first, 'FAKEUNSAFE')) return { type: 'ignored', prompts: [] }
  if (fold(first.trim()) === fold('FAKERECIPE')) return { type: 'recipe', prompts: [] }
  if (fold(first.trim()) === fold('FAKESHAPE')) return { type: 'content', prompts: [], extra: 'not in the schema' }
  if (fold(first.trim()) === fold('FAKEUNCLEAR')) return { type: 'unclear', prompts: [] }
  if (fold(first.trim()) === fold('FAKEPROMPTS')) return { type: 'prompt-set', prompts: rest.map((line) => line.trim()).filter(Boolean) }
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

function answerCollection() {
  const schema = args[args.indexOf('--json-schema') + 1] ?? ''
  readStdin((input) => {
    const request = unescape(/<request>([^<]*)<\/request>/.exec(input)?.[1] ?? '')
    const notes = [...input.matchAll(/<note number="(\d+)" title="([^"]*)">\n?([^\n<]*)/g)].map((m) => ({ n: Number(m[1]), title: unescape(m[2]), line: unescape(m[3]) }))
    const cite = (note) => (request.includes('FAKE_UNCITED') ? [99] : [note.n])
    const claim = (note) => ({ text: `${note.title}: ${note.line}`, notes: cite(note) })
    const pick = (i) => notes[i % notes.length]
    const found = !request.includes('FAKE_NOTFOUND') && notes.length > 0
    let output
    if (schema.includes('lessons')) {
      const lessons = [0, 1, 2].map((i) => ({ title: `Lesson about ${pick(i).title}`, body: [claim(pick(i))], quiz: { question: `What does "${pick(i).title}" say?`, options: [pick(i).line, 'Something else'], answer: 0, notes: cite(pick(i)) } }))
      output = { found, title: `Course: ${request}`, lessons: found ? lessons : [] }
    } else if (schema.includes('cards')) {
      const cards = [0, 1, 2].map((i) => ({ concept: pick(i).title, heading: `Scene ${i + 1}`, scenario: [claim(pick(i))], takeaway: [claim(pick(i))] }))
      output = { found, title: `Deck: ${request}`, cards: found ? cards : [] }
    } else {
      output = { found, sentences: found ? notes.slice(0, 2).map(claim) : [] }
    }
    process.stdout.write(JSON.stringify({ type: 'result', structured_output: output }))
  })
}
