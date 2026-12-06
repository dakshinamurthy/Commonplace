import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { claudeCli } from '../../server/recipes/claude.ts'
import { writeRun } from '../evalShared/writeRun.ts'
import { type GoldenCase, reportMarkdown, runGolden } from './run.ts'

// `npm run eval:recipes [-- --case GD-004] [-- --label baseline] [-- --with-chrome]`: runs the recipe
// golden set against the real `claude` (or COMMONPLACE_CLAUDE) and writes a report under evals/runs/.
// It spends real Claude Code runs, so it is never part of `npm test`. --with-chrome adds the pipe
// cases (GD-008..GD-010), which drive Chrome against local pages: have Chrome open and watch them.
const FEATURE = join(process.cwd(), '.sdlc', 'recipe-generator')

const { values } = parseArgs({ options: { case: { type: 'string' }, label: { type: 'string', default: 'run' }, 'with-chrome': { type: 'boolean', default: false } } })
const golden = JSON.parse(await readFile(join(FEATURE, 'golden-data.json'), 'utf8')) as { cases: GoldenCase[] }
const results = await runGolden({ cases: golden.cases, claude: claudeCli(), root: process.cwd(), only: values.case, withChrome: values['with-chrome'] })

const at = new Date().toISOString()
const report = await writeRun(join(FEATURE, 'evals', 'runs'), { at, label: values.label, results, markdown: reportMarkdown(results, { at, label: values.label }) })

const ran = results.filter((r) => r.status === 'ran')
process.stdout.write(`${ran.filter((r) => r.passed).length}/${ran.length} ran cases passed; ${results.length - ran.length} skipped. Report: ${report}.md\n`)
