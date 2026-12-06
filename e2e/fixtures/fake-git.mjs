#!/usr/bin/env node
// Stands in for git in tests (COMMONPLACE_GIT), so no test reaches GitHub. A clone of any repo
// writes a tiny repo with a retry wrapper; the repo's name picks a failure instead:
// - a name with "private" or "missing" fails as git does for a repo it can't read without a login;
// - "offline" fails as git does without a network;
// - "huge" clones a sparse 210 MB file, so the size limit is tested without using the disk.
// - "slow" adds many files, so indexing takes long enough for the card to show it (E2E-001, E2E-009).
// - "broken" leaves src/broken.ts unreadable, so indexing fails (E2E-008); a fetch (Refresh) makes it
//   readable again, as a fixed upstream would.
// fetch and reset (Refresh) succeed and change nothing else; --version and rev-parse answer as git 2.47 does.
import { chmodSync, closeSync, existsSync, mkdirSync, openSync, ftruncateSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const SLOW_FILES = 3000
const args = process.argv.slice(2)
if (args[0] === '--version') stop('git version 2.47.0')
if (args.includes('rev-parse')) stop('0123456789abcdef0123456789abcdef01234567')
if (args.includes('fetch')) fixBroken(args[args.indexOf('-C') + 1])
if (args.includes('fetch') || args.includes('reset')) process.exit(0)
if (args[0] !== 'clone') process.exit(2)

const [url, into] = args.slice(-2)
if (/private|missing/.test(url)) fail("fatal: could not read Username for 'https://github.com': terminal prompts disabled")
if (/offline/.test(url)) fail(`fatal: unable to access '${url}/': Could not resolve host: github.com`)

mkdirSync(join(into, '.git'), { recursive: true })
mkdirSync(join(into, 'src'), { recursive: true })
writeFileSync(join(into, 'README.md'), '# httpkit\n\nA tiny HTTP client.\n')
writeFileSync(join(into, 'LICENSE'), 'MIT License\n\nCopyright (c) 2024 octo-labs\n')
writeFileSync(join(into, 'src', 'client.ts'), ['export function createClient(options) {', '  return { request: (url) => request(url, options) }', '}', '', 'async function request(url, options) {', '  return withRetry(() => fetch(url), options)', '}'].join('\n'))
writeFileSync(join(into, 'src', 'retry.ts'), ['export async function withRetry(send, { tries = 3 } = {}) {', '  for (let attempt = 0; ; attempt++) {', '    try { return await send() }', '    catch (error) { if (attempt + 1 >= tries) throw error }', '  }', '}'].join('\n'))
if (/slow/.test(url)) {
  mkdirSync(join(into, 'notes'))
  const page = Array.from({ length: 60 }, (_, line) => `Line ${line} of a long note about retries and timeouts.`).join('\n')
  for (let n = 0; n < SLOW_FILES; n++) writeFileSync(join(into, 'notes', `note-${n}.md`), page)
}
if (/broken/.test(url)) {
  writeFileSync(join(into, 'src', 'broken.ts'), 'export function broken() {}\n')
  chmodSync(join(into, 'src', 'broken.ts'), 0o000)
}
if (/huge/.test(url)) {
  const file = openSync(join(into, 'big.bin'), 'w')
  ftruncateSync(file, 210 * 1024 * 1024)
  closeSync(file)
}

function fixBroken(folder) {
  const broken = join(folder ?? '', 'src', 'broken.ts')
  if (folder && existsSync(broken)) chmodSync(broken, 0o644)
}

function stop(printed) {
  process.stdout.write(`${printed}\n`)
  process.exit(0)
}

function fail(message) {
  process.stderr.write(`${message}\n`)
  process.exit(128)
}
