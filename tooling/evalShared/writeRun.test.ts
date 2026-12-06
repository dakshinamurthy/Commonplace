import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { writeRun } from './writeRun'

let folder = ''
afterEach(() => rm(folder, { recursive: true, force: true }))

describe('writeRun', () => {
  it('writes the run as JSON and Markdown named by time and a cleaned label', async () => {
    folder = await mkdtemp(join(tmpdir(), 'eval-shared-'))
    const path = await writeRun(join(folder, 'runs'), { at: '2026-12-06T01:02:03.456Z', label: 'base line!', results: [{ id: 'GD-001' }], markdown: '# Run' })
    expect(path).toBe(join(folder, 'runs', '2026-12-06T01-02-03-456Z-baseline'))
    expect(JSON.parse(await readFile(`${path}.json`, 'utf8'))).toEqual({ at: '2026-12-06T01:02:03.456Z', label: 'base line!', results: [{ id: 'GD-001' }] })
    expect(await readFile(`${path}.md`, 'utf8')).toBe('# Run\n')
  })
})
