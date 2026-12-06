// Sets up PDF conversion once per clone (D-11, D-20, ADR 0012): makes the project's .venv, installs
// server/pdf/requirements.txt after checking every line against the reviewed manifest, audits the
// result with pip-audit, downloads Docling's models and the tokenizer into the git-ignored .models/,
// and checks them against the committed server/pdf/SHA256SUMS. Conversions then run offline.
//
//   npm run pdf:setup              set up, then verify the models against SHA256SUMS
//   npm run pdf:setup -- --update  set up, then rewrite SHA256SUMS (after a deliberate upgrade)
//   npm run pdf:setup -- --verify  offline: check an existing setup against SHA256SUMS and, if it
//                                  matches, write the marker (for a setup made before the marker)
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PDF_DIR = join(ROOT, 'server', 'pdf')
const VENV_PYTHON = join(ROOT, '.venv', 'bin', 'python')
const MODELS = join(ROOT, '.models')
const SUMS_FILE = join(PDF_DIR, 'SHA256SUMS')
// The store converts only once this exists and holds the requirements' hash (server/pdf/docling.ts).
const SETUP_MARKER = join(MODELS, '.setup-complete')

// `name==version` and nothing else: a URL, another index, an editable or VCS line, an included file
// or a loose version could each install something nobody reviewed (security F-5, plan OQ-P7).
const EXACT_PIN = /^([A-Za-z0-9][A-Za-z0-9._-]*)==([A-Za-z0-9.+!_-]+)$/
// A name alone is checked against the manifest first, so an unknown one is named as unknown.
const BARE_NAME = /^([A-Za-z0-9][A-Za-z0-9._-]*)$/

// pip treats case, dots, dashes and underscores in a name as the same (PEP 503).
function normalName(name) {
  return name.toLowerCase().replace(/[-_.]+/g, '-')
}

function contentLines(text) {
  return text
    .split('\n')
    .map((line) => line.replace(/(^|\s)#.*$/, '').trim())
    .filter(Boolean)
}

// Returns what is wrong, one readable line each; an empty list means every requirement may install.
export function checkRequirements(requirementsText, allowedText) {
  const allowed = new Set(contentLines(allowedText).map(normalName))
  const problems = []
  for (const line of contentLines(requirementsText)) {
    const name = (EXACT_PIN.exec(line) ?? BARE_NAME.exec(line))?.[1]
    if (name && !allowed.has(normalName(name))) problems.push(`${name} is not in allowed-packages.txt`)
    else if (!EXACT_PIN.test(line)) problems.push(`${line} is not an exact PyPI version`)
  }
  return problems
}

// Hugging Face's own bookkeeping (locks, download metadata, the blob store the snapshots link
// into) changes from run to run, so only the model files themselves are checked.
const NOT_MODEL_FILES = new Set(['blobs', 'xet', 'CACHEDIR.TAG', 'version.txt'])

function modelFiles(folder) {
  const found = []
  for (const name of readdirSync(folder)) {
    if (name.startsWith('.') || NOT_MODEL_FILES.has(name)) continue
    const path = join(folder, name)
    if (statSync(path).isDirectory()) found.push(...modelFiles(path))
    else found.push(path)
  }
  return found
}

// "<hash>  <path>" lines, sorted by path, the format `shasum -a 256 -c` reads.
export function modelSums(modelsDir) {
  const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')
  const paths = modelFiles(modelsDir).map((file) => relative(modelsDir, file)).sort()
  return paths.map((path) => `${sha256(join(modelsDir, path))}  ${path}`).join('\n') + '\n'
}

// Returns what differs from SHA256SUMS, one readable line each; empty when every model matches.
export function verifyModels(modelsDir, sumsText) {
  const wanted = new Map(contentLines(sumsText).map((line) => line.split(/\s+/, 2).reverse()))
  const found = new Map(contentLines(modelSums(modelsDir)).map((line) => line.split(/\s+/, 2).reverse()))
  const problems = []
  for (const [path, hash] of wanted) {
    if (!found.has(path)) problems.push(`${path} is missing`)
    else if (found.get(path) !== hash) problems.push(`${path} does not match SHA256SUMS`)
  }
  for (const path of found.keys()) if (!wanted.has(path)) problems.push(`${path} is not listed in SHA256SUMS`)
  return problems
}

function run(step, program, args, env = process.env) {
  process.stdout.write(`pdf:setup: ${step}\n`)
  const result = spawnSync(program, args, { cwd: ROOT, env, stdio: 'inherit' })
  if (result.error) throw new Error(`${step} could not start: ${result.error.message}`)
  if (result.status !== 0) throw new Error(`${step} failed (exit code ${String(result.status ?? result.signal)}).`)
}

function checkManifest() {
  const requirements = readFileSync(join(PDF_DIR, 'requirements.txt'), 'utf8')
  const problems = checkRequirements(requirements, readFileSync(join(PDF_DIR, 'allowed-packages.txt'), 'utf8'))
  if (problems.length > 0) throw new Error(`requirements.txt has lines that may not install:\n  ${problems.join('\n  ')}`)
}

function installPackages() {
  if (!existsSync(VENV_PYTHON)) run('making .venv', 'python3', ['-m', 'venv', join(ROOT, '.venv')])
  const requirements = join(PDF_DIR, 'requirements.txt')
  run('installing pinned packages', VENV_PYTHON, ['-m', 'pip', 'install', '--require-virtualenv', '--no-input', '-r', requirements])
  run('auditing with pip-audit', VENV_PYTHON, ['-m', 'pip_audit', '--progress-spinner', 'off'])
}

// HF_HOME is the repo's folder, so nothing goes to ~/.cache/huggingface (TC-036).
function downloadModels() {
  const env = { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', HF_HOME: MODELS, HF_HUB_DISABLE_TELEMETRY: '1' }
  run('downloading Docling models and the tokenizer', VENV_PYTHON, [join(PDF_DIR, 'fetch_models.py')], env)
}

function checkModels(update) {
  if (update) writeFileSync(SUMS_FILE, modelSums(MODELS))
  if (!existsSync(SUMS_FILE)) throw new Error(`${SUMS_FILE} is missing; run npm run pdf:setup -- --update after reviewing.`)
  const problems = verifyModels(MODELS, readFileSync(SUMS_FILE, 'utf8'))
  if (problems.length > 0) throw new Error(`Docling's models do not match SHA256SUMS:\n  ${problems.join('\n  ')}`)
}

// Same text as setupMarkerText() in server/pdf/docling.ts: changed pins mean setup must run again.
export function setupMarkerText(requirementsText) {
  return createHash('sha256').update(requirementsText).digest('hex') + '\n'
}

// The very last step, so a setup that stopped anywhere earlier leaves no marker (review finding 2).
function writeSetupMarker() {
  writeFileSync(SETUP_MARKER, setupMarkerText(readFileSync(join(PDF_DIR, 'requirements.txt'))))
}

function setUp(argv) {
  checkManifest()
  if (argv.includes('--verify')) {
    if (!existsSync(VENV_PYTHON)) throw new Error('There is no .venv; run npm run pdf:setup.')
  } else {
    installPackages()
    downloadModels()
  }
  checkModels(argv.includes('--update'))
  writeSetupMarker()
}

function main() {
  try {
    setUp(process.argv)
    process.stdout.write('pdf:setup: done. PDFs now convert on this computer, offline.\n')
  } catch (failure) {
    console.error(failure instanceof Error ? failure.message : String(failure))
    process.exit(1)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
