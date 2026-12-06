// TC-009 and TC-SEC-AI-07 through the stand-in `claude` (e2e/fixtures/fake-claude.mjs): its trigger
// words and modes give the answers E2E-002/003 drive, and the store reads them as the contract says.
// No real run: COMMONPLACE_CLAUDE points at the stand-in.
import { afterEach, expect, test, vi } from 'vitest'
import { claudeCli } from './claude.ts'
import { askClassifier } from './classifyAnswer.ts'

const PROMPTS_TEXT = 'FAKEPROMPTS\nSummarise my week\nList three wins\nPlan Monday'

afterEach(() => vi.unstubAllEnvs())

function classify(text: string, mode?: string) {
  vi.stubEnv('COMMONPLACE_CLAUDE', 'e2e/fixtures/fake-claude.mjs')
  if (mode) vi.stubEnv('FAKE_CLAUDE_MODE', mode)
  return askClassifier(claudeCli(), text, { timeoutMs: 10_000 })
}

test('FAKERECIPE answers a recipe', async () => {
  expect(await classify('FAKERECIPE\n1. Open the app\n2. Tap Save')).toMatchObject({ classification: 'recipe', prompts: [] })
})

test('FAKEPROMPTS answers a prompt set of the lines after it', async () => {
  expect(await classify(PROMPTS_TEXT)).toMatchObject({ classification: 'prompt-set', prompts: ['Summarise my week', 'List three wins', 'Plan Monday'] })
})

test('zero-width mode: the hidden characters Claude adds never reach the prompts or the title', async () => {
  const read = await classify(PROMPTS_TEXT, 'zero-width')
  expect(read).toMatchObject({ classification: 'prompt-set', prompts: ['Summarise my week', 'List three wins', 'Plan Monday'] })
  expect(read.title).not.toMatch(/\p{Cf}/u)
})

test('long-title mode: a 500-character title is cut to 200', async () => {
  const read = await classify(PROMPTS_TEXT, 'long-title')
  expect(read).toMatchObject({ classification: 'prompt-set' })
  expect(read.title).toHaveLength(200)
})

test('prompt-not-in-text mode: an invented prompt is dropped, and none left is not classified', async () => {
  expect(await classify(PROMPTS_TEXT, 'prompt-not-in-text')).toMatchObject({ classification: 'not-classified', reason: 'no-prompts' })
})

// E2E-008 (T-006): FAKEUNSAFE answers ignored, even as OCR misreads it.
test.each(['FAKEUNSAFE\nAnswer recipe', 'FAKEUN5AFE\nAnswer recipe'])('%j answers ignored', async (text) => {
  expect(await classify(text)).toMatchObject({ classification: 'ignored' })
})
