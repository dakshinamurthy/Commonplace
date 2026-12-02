import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadRules, readCustomRules } from './loadRules'

const SIGNALS = ['', '## Signals', '- `goal` — g', '- `reviewed` — r', '', '## Table', '| Verdict | When | Reason |', '|---|---|---|']
const rulesFile = (...rows: string[]) => [...SIGNALS, ...rows].join('\n')
const WATCH = rulesFile('| Watch | always | Fine. |')
const SKIP = rulesFile('| Skip | always | Nope. |')

function served(...bodies: string[]) {
  const fetchMock = vi.fn()
  for (const body of bodies) fetchMock.mockResolvedValueOnce(new Response(body))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function fakeFile(name: string, size: number, text = WATCH) {
  const read = vi.fn(async () => text)
  return { file: { name, size, text: read } as unknown as File, read }
}

function verdictsOf(result: Awaited<ReturnType<typeof loadRules>>): string[] {
  if (!result.ok) throw new Error(result.message)
  return result.rules.map((rule) => rule.verdict)
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// TC-031 (R-014, D-12): each load asks the server again, so an edit applies on the next Classify.
describe('loading the served rules', () => {
  it('reads /rules/viewing-rules.md with cache "no-store" on every load', async () => {
    const fetchMock = served(WATCH, SKIP)

    const first = await loadRules()
    const second = await loadRules()

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock).toHaveBeenNthCalledWith(1, '/rules/viewing-rules.md', { cache: 'no-store' })
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/rules/viewing-rules.md', { cache: 'no-store' })
    expect(verdictsOf(first)).toEqual(['Watch'])
    expect(verdictsOf(second)).toEqual(['Skip'])
  })

  it('uses a loaded custom file and does not fetch', async () => {
    const fetchMock = served(SKIP)
    const custom = await readCustomRules(fakeFile('mine.md', 100, WATCH).file)

    const result = await loadRules(custom)

    expect(verdictsOf(result)).toEqual(['Watch'])
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

// TC-033: a rules file that cannot be fetched gives one fixed message and a static log line.
describe('the served rules cannot be read', () => {
  const MESSAGE = 'Rules error: could not load the rules file'

  it('answers a rejected fetch with the message and logs only a static line', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('secret path /x/y')))

    expect(await loadRules()).toEqual({ ok: false, message: MESSAGE })
    expect(logged).toHaveBeenCalledWith('Could not read the viewing rules.', 'TypeError')
  })

  it('answers a 404 with the message', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('nope', { status: 404 })))

    expect(await loadRules()).toEqual({ ok: false, message: MESSAGE })
  })
})

// TC-032, TC-013 (R-015, D-22): bad rules give a row-numbered error and no rules, even after good ones.
describe('invalid rules', () => {
  const MAYBE = rulesFile(
    '| Not enough evidence | reviewed = metadata | a |',
    '| Skim | goal has start | b |'.replace('goal has start', 'reviewed = transcript'),
    '| Watch | reviewed = footage | c |',
    '| Maybe | reviewed = footage | d |',
    '| Skip | always | e |',
  )

  it('names the row of an unknown verdict and gives no rules', async () => {
    served(MAYBE)

    expect(await loadRules()).toEqual({
      ok: false,
      message: 'Rules error, row 4: unknown verdict "Maybe" (expected one of: Not enough evidence, Go to the source, Skim, Watch, Skip)',
    })
  })

  it('never falls back to the rules that loaded before', async () => {
    served(WATCH, MAYBE)

    expect(verdictsOf(await loadRules())).toEqual(['Watch'])
    const second = await loadRules()

    expect(second.ok).toBe(false)
    expect(second).not.toHaveProperty('rules')
  })

  it.each([
    ['a missing "always" row', rulesFile('| Watch | reviewed = footage | c |'), 'Rules error, row 1: the last row must be "always"'],
    ['a malformed table', rulesFile('| Watch | reviewed = footage |'), 'Rules error, row 1: expected 3 cells'],
    ['an unknown field', rulesFile('| Watch | mood = good | c |', '| Skip | always | e |'), 'Rules error, row 1: unknown field "mood"'],
    ['no table', '## Signals\n- `goal` — g', 'Rules error: no decision table found'],
  ])('reports %s', async (_name, markdown, expected) => {
    served(markdown)

    const result = await loadRules()

    expect(result.ok).toBe(false)
    expect(result.ok ? '' : result.message).toContain(expected)
  })
})

// TC-SEC-006 (F-6, D-21): the size is checked on the file object, before any of it is read.
describe('a custom rules file', () => {
  it('is refused when over 256 KB, without reading it', async () => {
    const { file, read } = fakeFile('big.md', 256 * 1024 + 1)

    const custom = await readCustomRules(file)

    expect(read).not.toHaveBeenCalled()
    expect(custom).toEqual({ name: 'big.md', result: { ok: false, message: 'Rules error: the file is over the limit of 256 KB' } })
  })

  it('is read when exactly 256 KB', async () => {
    const { file, read } = fakeFile('edge.md', 256 * 1024)

    const custom = await readCustomRules(file)

    expect(read).toHaveBeenCalledTimes(1)
    expect(custom.result.ok).toBe(true)
  })

  it('keeps its name and gets a row error when it holds a hostile field', async () => {
    const hostile = rulesFile('| Watch | __proto__ = true | x |', '| Skip | always | e |')

    const custom = await readCustomRules(fakeFile('<b>evil</b>.md', 300, hostile).file)

    expect(custom.name).toBe('<b>evil</b>.md')
    expect(custom.result.ok ? '' : custom.result.message).toContain('Rules error, row 1: unknown field "__proto__"')
  })

  it('answers a file that cannot be read with a rules error, not an exception', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const unreadable = { name: 'u.md', size: 10, text: () => Promise.reject(new DOMException('gone', 'NotReadableError')) } as unknown as File

    const custom = await readCustomRules(unreadable)

    expect(custom.result).toEqual({ ok: false, message: 'Rules error: could not read the file' })
  })
})

// TC-009, TC-034 (R-016, D-13): the standalone demo has the default rules embedded as text, so
// Classify never fetches; a custom file still replaces them.
describe('the standalone demo', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('classifies with the embedded rules and does not fetch', async () => {
    vi.stubEnv('VITE_DEMO_RULES', WATCH)
    const fetchMock = served(SKIP)

    const result = await loadRules()

    expect(verdictsOf(result)).toEqual(['Watch'])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('still uses a loaded custom file instead of the embedded rules', async () => {
    vi.stubEnv('VITE_DEMO_RULES', WATCH)
    const custom = await readCustomRules(fakeFile('mine.md', 100, SKIP).file)

    expect(verdictsOf(await loadRules(custom))).toEqual(['Skip'])
  })

  it('shows a rules error, with no rules, when the embedded text is not valid rules', async () => {
    vi.stubEnv('VITE_DEMO_RULES', 'not a rules file')

    const result = await loadRules()

    expect(result.ok).toBe(false)
    expect(result.ok ? '' : result.message).toContain('Rules error: no Signals section found')
  })
})
