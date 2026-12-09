import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { appendFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { parseArgs } from 'node:util'
import { claudeCli, findClaude } from '../../server/recipes/claude.ts'
import { ASK_MODEL } from '../../server/repos/ask.ts'
import { gitCli } from '../../server/repos/git.ts'
import { repoAsker } from './ask.ts'
import { type GoldenCase, selectCases } from './cases.ts'
import { parseJudgePrompt, type RubricCriterion } from './judge.ts'
import { reportMarkdown } from './report.ts'
import { evalGit, fixtureFiles, PINNED } from './repos.ts'
import { questionsFor, runQuestion } from './run.ts'
import { type RunRecord, summarise, summaryText } from './summary.ts'

// `npm run eval:repo-qa [-- --split dev,holdout] [-- --case GD-001 --case GD-002] [-- --baseline <run-id>]`
// Asks the repo-qa golden questions through the helper, with the real `claude` (or
// COMMONPLACE_CLAUDE) and repos cloned from GitHub at pinned commits, scores them, writes
// evals/runs/<run-id>.jsonl and evals/eval-report.md, and exits 1 when a threshold is missed.
// Live only: it needs the network and the user's claude login, so it never runs in CI or `npm test`
// (eval-plan E-7). Its pure parts are unit-tested in tooling/evalRepoQa/*.test.ts, which CI runs.
const FEATURE = join(process.cwd(), '.sdlc', 'repo-qa')
const RUNS = join(FEATURE, 'evals', 'runs')

const { values } = parseArgs({ options: { split: { type: 'string', default: 'dev' }, case: { type: 'string', multiple: true, default: [] }, baseline: { type: 'string' } } })

const golden = JSON.parse(await readFile(join(FEATURE, 'golden-data.json'), 'utf8')) as { cases: GoldenCase[] }
const rubric = JSON.parse(await readFile(join(FEATURE, 'evals', 'rubric.json'), 'utf8')) as { criteria: RubricCriterion[] }
const judgePrompt = parseJudgePrompt(await readFile(join(FEATURE, 'evals', 'judge-prompt.md'), 'utf8'))
const cases = selectCases(golden.cases, values.split.split(','), values.case)
if (!(await findClaude())) throw new Error('claude is not on PATH (or COMMONPLACE_CLAUDE is not runnable)')

const runId = `${new Date().toISOString().slice(0, 16).replace(/:/g, '-')}Z-${randomBytes(3).toString('hex')}`
const runFile = join(RUNS, `${runId}.jsonl`)
const earlier = await readRuns()
const baseline = values.baseline ? await readRun(values.baseline) : undefined
const home = await mkdtemp(join(tmpdir(), 'commonplace-eval-repo-qa-'))
await mkdir(RUNS, { recursive: true })

const claude = claudeCli()
const context = {
  runId,
  codeCommit: await codeCommit(),
  asker: repoAsker(home, evalGit(gitCli(), fixtureFiles(golden.cases)), claude),
  judge: { claude, prompt: judgePrompt, criteria: rubric.criteria },
}
const records: RunRecord[] = []
try {
  for (const question of questionsFor(cases)) {
    const record = await runQuestion(context, question)
    records.push(record)
    await appendFile(runFile, `${JSON.stringify(record)}\n`) // written as it goes: a long run that stops keeps what it did
    process.stdout.write(`${record.case} ${record.split} answered in ${Math.round(record.latency_ms / 1000)} s\n`)
  }
} finally {
  await rm(home, { recursive: true, force: true })
}

const offModel = records.filter((r) => r.model !== ASK_MODEL).map((r) => `${r.case}: ${r.model}`)
if (offModel.length) throw new Error(`answers not from the pinned model ${ASK_MODEL}: ${offModel.join(', ')}`)

const summary = summarise(records, baseline?.records)
const previous = earlier.at(-1)
await writeFile(
  join(FEATURE, 'evals', 'eval-report.md'),
  reportMarkdown({
    runId,
    records,
    summary,
    baseline: baseline && { runId: baseline.runId, summary: summarise(baseline.records) },
    previous: previous && { runId: previous.runId, summary: summarise(previous.records) },
    pins: PINNED,
  }),
)
process.stdout.write(`${summaryText(summary)}\nRun: ${runFile}\n`)
process.exitCode = summary.failed ? 1 : 0

async function readRun(runId: string): Promise<{ runId: string; records: RunRecord[] }> {
  const text = await readFile(join(RUNS, `${runId}.jsonl`), 'utf8')
  return { runId, records: text.split('\n').filter(Boolean).map((line) => JSON.parse(line) as RunRecord) }
}

// Run IDs start with their time, so name order is run order.
async function readRuns(): Promise<{ runId: string; records: RunRecord[] }[]> {
  const names = (await readdir(RUNS).catch(() => [])).filter((name) => name.endsWith('.jsonl')).sort()
  return Promise.all(names.map((name) => readRun(name.replace(/\.jsonl$/, ''))))
}

// The commit the helper code ran at, marked when the working tree differs from it.
async function codeCommit(): Promise<string> {
  const git = (args: string[]) => promisify(execFile)('git', args).then(({ stdout }) => stdout.trim())
  const [head, changes] = await Promise.all([git(['rev-parse', '--short', 'HEAD']), git(['status', '--porcelain', '--', 'server', 'src', 'tooling'])])
  return changes ? `${head}+uncommitted` : head
}
