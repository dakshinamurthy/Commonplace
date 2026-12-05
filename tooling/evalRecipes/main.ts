import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { claudeCli } from '../../server/recipes/claude.ts'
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
const name = `${at.replace(/[:.]/g, '-')}-${values.label.replace(/[^a-z0-9-]/gi, '')}`
const folder = join(FEATURE, 'evals', 'runs')
await mkdir(folder, { recursive: true })
await writeFile(join(folder, `${name}.json`), `${JSON.stringify({ at, label: values.label, results }, null, 2)}\n`)
await writeFile(join(folder, `${name}.md`), `${reportMarkdown(results, { at, label: values.label })}\n`)

const ran = results.filter((r) => r.status === 'ran')
process.stdout.write(`${ran.filter((r) => r.passed).length}/${ran.length} ran cases passed; ${results.length - ran.length} skipped. Report: ${join(folder, name)}.md\n`)
