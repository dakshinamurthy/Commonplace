#!/usr/bin/env node
// Stands in for /bin/launchctl in tests (COMMONPLACE_LAUNCHCTL), so no test touches the user's
// launchd. Each call appends its arguments as one line to launchctl.log in the test's LaunchAgents
// folder (COMMONPLACE_LAUNCH_AGENTS). COMMONPLACE_LAUNCHCTL_FAIL=bootstrap makes bootstrap fail.
import { appendFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const folder = process.env.COMMONPLACE_LAUNCH_AGENTS
if (!folder) {
  console.error('fake-launchctl: COMMONPLACE_LAUNCH_AGENTS is not set')
  process.exit(2)
}
const args = process.argv.slice(2)
mkdirSync(folder, { recursive: true })
appendFileSync(join(folder, 'launchctl.log'), `${args.join(' ')}\n`)
if (args[0] === process.env.COMMONPLACE_LAUNCHCTL_FAIL) {
  console.error(`fake-launchctl: ${args[0]} failed`)
  process.exit(5)
}
