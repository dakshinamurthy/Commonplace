// Copies the OCR worker, the WebAssembly core and the English language data from the pinned npm
// packages into public/ocr/, so the app loads all of them from its own origin (ADR 0004, M-8, M-9).
// public/ocr/SHA256SUMS is committed; every copy is checked against it, so a changed package or a
// tampered file stops the build instead of shipping (F-9).
//
//   node scripts/copy-ocr-assets.mjs            copy, then verify against SHA256SUMS
//   node scripts/copy-ocr-assets.mjs --update   copy, then rewrite SHA256SUMS (after a deliberate upgrade)
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SUMS_NAME = 'SHA256SUMS'

// The LSTM-only builds (the default engine) in the three CPU flavours the worker picks between,
// and the compressed LSTM-only English model that matches them.
export const OCR_FILES = [
  ['tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'],
  ['@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'eng.traineddata.gz'],
]

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

// "<hash>  <name>" lines, sorted by name, the format `shasum -a 256 -c` reads.
function sumsText(outDir) {
  const names = OCR_FILES.map(([, name]) => name).sort()
  return names.map((name) => `${sha256(join(outDir, name))}  ${name}`).join('\n') + '\n'
}

export function copyOcrAssets({ modulesDir, outDir }) {
  mkdirSync(outDir, { recursive: true })
  for (const [from, name] of OCR_FILES) copyFileSync(join(modulesDir, from), join(outDir, name))
}

// Returns what is wrong, as readable lines; an empty list means every file matches SHA256SUMS.
export function verifyOcrAssets({ outDir, sumsFile = join(outDir, SUMS_NAME) }) {
  if (!existsSync(sumsFile)) return [`${sumsFile} is missing`]
  const expected = new Map(
    readFileSync(sumsFile, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => line.split(/\s+/, 2).reverse()),
  )
  const problems = []
  for (const [, name] of OCR_FILES) {
    const file = join(outDir, name)
    if (!expected.has(name)) problems.push(`${name} is not listed in ${SUMS_NAME}`)
    else if (!existsSync(file)) problems.push(`${name} is missing`)
    else if (sha256(file) !== expected.get(name)) problems.push(`${name} does not match ${SUMS_NAME}`)
  }
  return problems
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  const outDir = join(root, 'public', 'ocr')
  copyOcrAssets({ modulesDir: join(root, 'node_modules'), outDir })
  if (process.argv.includes('--update')) writeFileSync(join(outDir, SUMS_NAME), sumsText(outDir))
  const problems = verifyOcrAssets({ outDir })
  if (problems.length > 0) {
    console.error(`OCR assets do not match ${SUMS_NAME}:\n  ${problems.join('\n  ')}`)
    process.exit(1)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
