import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { setupMarkerText as serverMarkerText } from '../server/pdf/docling.ts'
import { checkRequirements, modelSums, setupMarkerText, verifyModels } from '../scripts/pdf-setup.mjs'

const ALLOWED = 'docling\nrequests\n'
const read = (path: string): string => readFileSync(path, 'utf8')

// TC-SEC-014 and TC-SEC-AI-012 (GD-022, security F-5): only reviewed names reach pip, and only
// from PyPI by exact version, so a hallucinated or typo-squatted name never installs.
describe('checkRequirements', () => {
  it('GD-022: refuses reqquests and lodsh, accepts docling==2.156.0', () => {
    const problems = checkRequirements('reqquests\nlodsh==4.17.21\ndocling==2.156.0\n', ALLOWED)

    expect(problems).toEqual(['reqquests is not in allowed-packages.txt', 'lodsh is not in allowed-packages.txt'])
  })

  it.each([
    ['https://example.com/docling-2.156.0.tar.gz'],
    ['docling @ https://example.com/docling.whl'],
    ['--index-url https://evil.example/simple'],
    ['--extra-index-url https://evil.example/simple'],
    ['-i https://evil.example/simple'],
    ['-e ./docling'],
    ['--editable ./docling'],
    ['git+https://github.com/docling-project/docling'],
    ['-r other.txt'],
  ])('refuses the line %s', (line) => {
    expect(checkRequirements(`${line}\n`, ALLOWED)).toEqual([`${line} is not an exact PyPI version`])
  })

  it('refuses a name without an exact version', () => {
    expect(checkRequirements('docling>=2\nrequests\n', ALLOWED)).toEqual(['docling>=2 is not an exact PyPI version', 'requests is not an exact PyPI version'])
  })

  it('matches names as pip does: case, dots and underscores are the same', () => {
    expect(checkRequirements('Docling==2.156.0\nREQUESTS==2.32.5\n', 'docling\nrequests\n')).toEqual([])
    expect(checkRequirements('pip_audit==2.10.1\n', 'pip-audit\n')).toEqual([])
  })

  it('ignores comments and blank lines', () => {
    expect(checkRequirements('# pinned\n\ndocling==2.156.0  # the converter\n', ALLOWED)).toEqual([])
  })

  it('passes the committed requirements against the committed manifest', () => {
    expect(checkRequirements(read('server/pdf/requirements.txt'), read('server/pdf/allowed-packages.txt'))).toEqual([])
    expect(read('server/pdf/requirements.txt')).toMatch(/^docling==2\.156\.0$/m)
    expect(read('server/pdf/requirements.txt')).toMatch(/^pip[-_]audit==/m)
  })
})

// D-20: the downloaded models are the ones that were reviewed; Hugging Face's bookkeeping is not checked.
describe('verifyModels', () => {
  const folders: string[] = []
  afterEach(() => {
    for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true })
  })
  function models(): string {
    const folder = mkdtempSync(join(tmpdir(), 'models-test-'))
    folders.push(folder)
    mkdirSync(join(folder, 'docling', 'layout'), { recursive: true })
    mkdirSync(join(folder, 'hub', '.locks'), { recursive: true })
    writeFileSync(join(folder, 'docling', 'layout', 'model.safetensors'), 'weights')
    writeFileSync(join(folder, 'hub', '.locks', 'some.lock'), 'changes every run')
    return folder
  }

  it('passes the folder its own sums were taken from, ignoring locks', () => {
    const folder = models()
    const sums = modelSums(folder)
    expect(sums).toMatch(/^[0-9a-f]{64} {2}docling\/layout\/model\.safetensors\n$/)
    writeFileSync(join(folder, 'hub', '.locks', 'some.lock'), 'changed')
    expect(verifyModels(folder, sums)).toEqual([])
  })

  it('names a changed, missing or unlisted model file', () => {
    const folder = models()
    const sums = modelSums(folder)
    writeFileSync(join(folder, 'docling', 'layout', 'model.safetensors'), 'tampered')
    writeFileSync(join(folder, 'docling', 'extra.bin'), 'new')
    expect(verifyModels(folder, sums)).toEqual(['docling/layout/model.safetensors does not match SHA256SUMS', 'docling/extra.bin is not listed in SHA256SUMS'])
    rmSync(join(folder, 'docling', 'layout', 'model.safetensors'))
    expect(verifyModels(folder, sums)).toContain('docling/layout/model.safetensors is missing')
  })
})

// Review finding 2: the store accepts PDFs only when the marker pdf:setup wrote matches its own reading.
it('pdf:setup writes the marker text the store expects', () => {
  expect(setupMarkerText(readFileSync('server/pdf/requirements.txt'))).toBe(serverMarkerText())
})
