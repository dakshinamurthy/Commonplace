import { execFile } from 'node:child_process'
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { parseSchedule, type Schedule } from '../../src/recipes/schedule.ts'
import { findClaude } from './claude.ts'
import { UUID, UUID_PATTERN } from './store.ts'

// One LaunchAgent per scheduled recipe (technical-design.md D-5, ADR 0010). launchd starts
// scheduled.ts at each chosen weekday and time, also while Commonplace is closed. Tests point
// COMMONPLACE_LAUNCHCTL at a stand-in and COMMONPLACE_LAUNCH_AGENTS at a folder of their own, the
// way COMMONPLACE_CLAUDE stands in for claude.
const run = promisify(execFile)
const PREFIX = 'com.commonplace.recipe.'
const JOB_FILE = new RegExp(`^${PREFIX.replace(/\./g, '\\.')}(${UUID_PATTERN})\\.plist$`)
// fileURLToPath, not .pathname: a folder with a space would stay "%20" and the job couldn't start (review R-12).
const SCRIPT = fileURLToPath(new URL('./scheduled.ts', import.meta.url))
const LAUNCHCTL_TIMEOUT = 30_000

export interface JobPaths {
  node: string
  script: string
  claude: string
  home: string // the data folder, ~/.commonplace
}

export interface Launchd {
  install(recipeId: string, schedule: Schedule): Promise<void>
  remove(recipeId: string): Promise<void>
  removeAll(): Promise<void>
}

// `jobChanged`: the failure came after the old job was taken down, so the schedule it served is
// gone too (review D-6). A failure before that (Claude Code not found) leaves a working job alone.
export class LaunchdError extends Error {
  jobChanged: boolean

  constructor(message: string, jobChanged = false) {
    super(message)
    this.jobChanged = jobChanged
  }
}

// launchd needs absolute paths: it starts jobs with a minimal PATH (D-5), so node's folder is added
// for claude's `#!/usr/bin/env node`.
export function plist(recipeId: string, schedule: Schedule, paths: JobPaths): string {
  if (!UUID.test(recipeId)) throw new LaunchdError('Not a recipe id.')
  const valid = parseSchedule(schedule)
  if (!valid) throw new LaunchdError('Not a schedule.')
  const [hour, minute] = valid.time.split(':').map(Number)
  const log = join(paths.home, 'logs', `${recipeId}.log`)
  const env = { COMMONPLACE_CLAUDE: paths.claude, COMMONPLACE_HOME: paths.home, PATH: `${dirname(paths.node)}:/usr/bin:/bin` }
  const args = [paths.node, '--no-warnings', paths.script, recipeId].map((arg) => `<string>${xml(arg)}</string>`)
  const entries = valid.days.map((day) => `<dict><key>Weekday</key><integer>${day}</integer><key>Hour</key><integer>${hour}</integer><key>Minute</key><integer>${minute}</integer></dict>`)
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${PREFIX}${recipeId}</string>
  <key>ProgramArguments</key>
  <array>
    ${args.join('\n    ')}
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    ${Object.entries(env).map(([key, value]) => `<key>${key}</key><string>${xml(value)}</string>`).join('\n    ')}
  </dict>
  <key>StartCalendarInterval</key>
  <array>
    ${entries.join('\n    ')}
  </array>
  <key>StandardOutPath</key>
  <string>${xml(log)}</string>
  <key>StandardErrorPath</key>
  <string>${xml(log)}</string>
</dict>
</plist>
`
}

// The real launchd, or the stand-ins the tests name. `home` is the data folder the jobs will use.
export function launchd(home: string): Launchd {
  const launchctl = process.env.COMMONPLACE_LAUNCHCTL ?? '/bin/launchctl'
  const agents = process.env.COMMONPLACE_LAUNCH_AGENTS ?? join(homedir(), 'Library', 'LaunchAgents')
  const domain = `gui/${process.getuid?.() ?? 0}`
  const launch = (args: string[]) => run(launchctl, args, { timeout: LAUNCHCTL_TIMEOUT })
  // bootout fails when the job isn't loaded, which is the normal case before a first install or
  // after a reboot; the plist file is what decides whether a job exists. Only that failure is
  // ignored: any other one surfaces (review R-21).
  const bootout = (recipeId: string) => launch(['bootout', `${domain}/${PREFIX}${recipeId}`]).catch(ignoreNotLoaded)
  const file = (recipeId: string) => join(agents, `${PREFIX}${recipeId}.plist`)
  const remove = async (recipeId: string) => {
    if (!UUID.test(recipeId)) throw new LaunchdError('Not a recipe id.')
    // The plist goes even when bootout fails, so no job is left to load at the next login (D-1).
    try {
      await bootout(recipeId)
    } finally {
      await rm(file(recipeId), { force: true })
    }
  }
  return {
    install: (recipeId, schedule) => installJob({ home, domain, file, bootout, launch }, recipeId, schedule),
    remove,
    async removeAll() {
      const names = await readdir(agents).catch((error: NodeJS.ErrnoException) => (error.code === 'ENOENT' ? [] : Promise.reject(error)))
      for (const name of names) {
        const recipeId = name.match(JOB_FILE)?.[1]
        if (recipeId) await remove(recipeId)
      }
    },
  }
}

function xml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
}

interface Jobs {
  home: string
  domain: string
  file: (recipeId: string) => string
  bootout: (recipeId: string) => Promise<unknown>
  launch: (args: string[]) => Promise<unknown>
}

// Writes the job and loads it. A failure after the old job came down removes the new plist and
// says the job changed, so the route turns the schedule off (R-18, D-6).
async function installJob({ home, domain, file, bootout, launch }: Jobs, recipeId: string, schedule: Schedule): Promise<void> {
  const claude = await findClaude()
  if (!claude) throw new LaunchdError('Claude Code was not found.')
  const xmlText = plist(recipeId, schedule, { node: process.execPath, script: SCRIPT, claude, home })
  await mkdir(join(home, 'logs'), { recursive: true, mode: 0o700 })
  await mkdir(dirname(file(recipeId)), { recursive: true })
  await writeFile(file(recipeId), xmlText, { mode: 0o644 }) // launchd must be able to read it
  try {
    await bootout(recipeId)
    await launch(['bootstrap', domain, file(recipeId)])
  } catch (error) {
    await rm(file(recipeId), { force: true })
    throw new LaunchdError(`launchctl failed: ${error instanceof Error ? error.message : String(error)}`, true)
  }
}

// launchctl exits 3 ("No such process") or 113 ("Could not find specified service") for a job
// that isn't loaded, as checked on macOS 27.
const NOT_LOADED = [3, 113]

function ignoreNotLoaded(error: unknown): void {
  const code = (error as { code?: unknown }).code
  if (typeof code === 'number' && NOT_LOADED.includes(code)) return
  throw error instanceof Error ? new LaunchdError(`launchctl bootout failed: ${error.message}`) : error
}
