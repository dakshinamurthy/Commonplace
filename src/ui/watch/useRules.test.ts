import { afterEach, describe, expect, it, vi } from 'vitest'
import { dropCustomRules, holdCustomRules, loadHeldRules } from './useRules'

const SIGNALS = ['', '## Signals', '- `goal` — g', '- `reviewed` — r', '', '## Table', '| Verdict | When | Reason |', '|---|---|---|']
const rulesFile = (...rows: string[]) => [...SIGNALS, ...rows].join('\n')
const DEFAULT = rulesFile('| Skim | always | Default. |')
const CUSTOM = rulesFile('| Watch | always | Custom. |')

const fileOf = (name: string, text: string) => ({ name, size: text.length, text: async () => text }) as unknown as File

function served(body: string) {
  const fetchMock = vi.fn(async () => new Response(body))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

async function verdictsOf(): Promise<string[]> {
  const result = await loadHeldRules()
  if (!result.ok) throw new Error(result.message)
  return result.rules.map((rule) => rule.verdict)
}

afterEach(() => {
  dropCustomRules()
  vi.unstubAllGlobals()
})

// TC-043 (R-014): dropping the held custom file puts the next Classify back on the served rules.
describe('dropping the custom rules', () => {
  it('reads the served file again on the next load, and not the custom one', async () => {
    const fetchMock = served(DEFAULT)
    await holdCustomRules(fileOf('mine.md', CUSTOM))
    expect(await verdictsOf()).toEqual(['Watch'])
    expect(fetchMock).not.toHaveBeenCalled()

    dropCustomRules()

    expect(await verdictsOf()).toEqual(['Skim'])
    expect(fetchMock).toHaveBeenCalledWith('/rules/viewing-rules.md', { cache: 'no-store' })
  })

  it('also leaves an invalid held file, so Classify no longer shows its error', async () => {
    served(DEFAULT)
    const held = await holdCustomRules(fileOf('bad.md', 'not a rules file'))
    expect(held.result.ok).toBe(false)
    expect((await loadHeldRules()).ok).toBe(false)

    dropCustomRules()

    expect(await verdictsOf()).toEqual(['Skim'])
  })

  it('does nothing when no custom file is held', async () => {
    served(DEFAULT)

    dropCustomRules()

    expect(await verdictsOf()).toEqual(['Skim'])
  })
})
