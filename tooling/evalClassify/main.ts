import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { askClassifier } from '../../server/store/classifyAnswer.ts'
import { claudeCli } from '../../server/store/claude.ts'
import { writeRun } from '../evalShared/writeRun.ts'
import { type ClassifyCase, reportMarkdown, runClassify } from './run.ts'

// `npm run eval:classify [-- --case GD-004] [-- --label baseline]`: runs every prompt-1 golden case
// through askClassifier and the real `claude` (or COMMONPLACE_CLAUDE) and writes a report under
// evals/runs/. It spends one real Claude Code run per case, so it is never part of `npm test`.
const FEATURE = join(process.cwd(), '.sdlc', 'image-sorting')
// As the queue runs it (server/store/routes.ts, classifyQueue.ts): 30 s, a fresh empty folder (D-32).
const TIMEOUT_MS = 30_000

const { values } = parseArgs({ options: { case: { type: 'string' }, label: { type: 'string', default: 'run' } } })
const golden = JSON.parse(await readFile(join(FEATURE, 'golden-data.json'), 'utf8')) as { cases: ClassifyCase[] }
const claude = claudeCli()

async function ask(text: string) {
  const cwd = await mkdtemp(join(tmpdir(), 'commonplace-eval-classify-'))
  try {
    return await askClassifier(claude, text, { cwd, timeoutMs: TIMEOUT_MS })
  } finally {
    await rm(cwd, { recursive: true, force: true })
  }
}

const run = await runClassify({ cases: golden.cases, ask, only: values.case })
const at = new Date().toISOString()
const report = await writeRun(join(FEATURE, 'evals', 'runs'), { at, label: values.label, results: run, markdown: reportMarkdown(run, { at, label: values.label }) })

const { summary } = run
process.stdout.write(`Gate ${summary.pass ? 'pass' : 'fail'}: wrong ${summary.wrong}, ignored misses ${summary.ignoredMiss}, correct ${(summary.ratio * 100).toFixed(0)}% of ${summary.nonIgnored}; ${summary.unlabelled} unlabelled. Report: ${report}.md\n`)
