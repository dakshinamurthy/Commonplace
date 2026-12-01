import { LIMITS, parseRules, type Rule, type RulesError } from '../../rules'
import { demoRules } from '../demoMode'
import { logFailure } from '../logFailure'

export type RulesResult = { ok: true; rules: Rule[] } | { ok: false; message: string }
// A custom file held in memory for this tab: its name for the banner, and what reading it gave.
export type CustomRules = { name: string; result: RulesResult }

// The one place the app fetches anything but its own build output (D-12): the same-origin rules file.
const RULES_URL = '/rules/viewing-rules.md'
const COULD_NOT_LOAD = 'Rules error: could not load the rules file'
const COULD_NOT_READ = 'Rules error: could not read the file'

// The rules for one Classify: the custom file when one is loaded, otherwise the served file read
// again right now, so an edit applies without a rebuild (R-014). The standalone demo has no server,
// so it uses the default rules embedded in the page (R-016, D-13). A problem is returned as an
// error and never as earlier rules (D-22).
export async function loadRules(custom?: CustomRules): Promise<RulesResult> {
  if (custom) return custom.result
  const embedded = demoRules()
  if (embedded !== undefined) return readRules(embedded)
  try {
    const response = await fetch(RULES_URL, { cache: 'no-store' })
    if (!response.ok) return { ok: false, message: COULD_NOT_LOAD }
    return readRules(await response.text())
  } catch (error) {
    logFailure('Could not read the viewing rules.', error)
    return { ok: false, message: COULD_NOT_LOAD }
  }
}

// A file the user picked. Its size is checked on the file object before any of it is read (F-6, D-21).
export async function readCustomRules(file: File): Promise<CustomRules> {
  if (file.size > LIMITS.fileBytes) return { name: file.name, result: refused({ row: 0, message: `the file is over the limit of ${LIMITS.fileBytes / 1024} KB` }) }
  try {
    return { name: file.name, result: readRules(await file.text()) }
  } catch (error) {
    logFailure('Could not read the custom rules file.', error)
    return { name: file.name, result: { ok: false, message: COULD_NOT_READ } }
  }
}

function readRules(markdown: string): RulesResult {
  const parsed = parseRules(markdown)
  return parsed.ok ? { ok: true, rules: parsed.rules } : refused(parsed.error)
}

// "Rules error, row 4: ..." for a problem in a row, "Rules error: ..." for one in the file as a whole.
function refused(error: RulesError): RulesResult {
  const where = error.row > 0 ? `, row ${error.row}` : ''
  return { ok: false, message: `Rules error${where}: ${error.message}` }
}
