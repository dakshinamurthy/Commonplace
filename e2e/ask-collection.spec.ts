import { expect, type Page, test } from './fixtures/test'

// Ask & Learn over the collection (`.sdlc/ask-collection/progress.yaml`, spike; prototype v2).
// One smoke test per flow. Claude is the stand-in (e2e/fixtures/fake-claude.mjs), which answers
// from each sent note's first line and cites it, so what the page shows can be checked exactly.

const SAME_ORIGIN = { 'sec-fetch-site': 'same-origin' }
const NOTES = [
  { title: 'Spaced repetition', text: 'Review at growing intervals so memory lasts.' },
  { title: 'Retrieval practice', text: 'Testing yourself strengthens memory more than re-reading.' },
  { title: 'Interleaving', text: 'Mixing topics in practice builds memory for choosing methods.' },
  { title: 'Anchoring', text: 'The first number in a negotiation pulls the deal towards it.' },
]

// Notes go in the way the app makes them: a draft, then Keep.
async function seedNotes(page: Page): Promise<void> {
  for (const note of NOTES) {
    const id = crypto.randomUUID()
    const draft = { id, source: 'link', ocrText: '', urls: [], ocrStatus: 'done', capturedAt: new Date().toISOString() }
    expect((await page.request.post('/api/store/drafts', { data: { draft }, headers: SAME_ORIGIN })).ok()).toBe(true)
    const keep = await page.request.post(`/api/store/drafts/${id}/keep`, { data: { fields: { ...note, tags: [], urls: [] } }, headers: SAME_ORIGIN })
    expect(keep.ok()).toBe(true)
  }
}

test.beforeEach(async ({ page }) => {
  await seedNotes(page)
  await page.goto('/#/ask')
})

test('a question is answered from the matching notes, with a Sources list that opens them', async ({ page }) => {
  await page.getByLabel('Question').fill('How does negotiation anchoring work?')
  await page.getByRole('button', { name: 'Ask', exact: true }).click()
  const card = page.getByRole('region', { name: 'Ask your collection' })
  await expect(card.getByText('Anchoring: The first number in a negotiation pulls the deal towards it.')).toBeVisible()
  await card.getByRole('link', { name: 'Anchoring' }).click()
  await expect(page).toHaveURL(/#\/notes\//)
})

test('a question no note matches says "No results found"', async ({ page }) => {
  await page.getByLabel('Question').fill('quantum tunnelling')
  await page.getByRole('button', { name: 'Ask', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: 'No results found' })).toBeVisible()
})

test('a micro course is made in the background, saved to the Library, and taken lesson by lesson with quizzes', async ({ page }) => {
  await page.getByRole('textbox', { name: 'Topic', exact: true }).fill('memory')
  await page.getByLabel('Level').selectOption('advanced')
  await page.getByRole('button', { name: 'Generate' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Generating your micro course' })).toBeVisible()

  await page.getByRole('link', { name: 'Open the Library' }).click()
  const card = page.getByRole('article', { name: 'Course: memory' })
  await expect(card).toContainText('3 lessons')
  await expect(card).toContainText('advanced')
  await card.getByRole('link', { name: 'Start' }).click()

  for (let lesson = 0; lesson < 3; lesson++) {
    const next = page.getByRole('button', { name: lesson === 2 ? 'Finish course' : 'Next lesson →' })
    await expect(next).toBeDisabled()
    await page.getByRole('radio').first().check()
    await expect(page.getByText('Correct.')).toBeVisible()
    await next.click()
  }
  await expect(page.getByRole('article', { name: 'Course: memory' }).locator('.learn-badge')).toHaveText('completed')
})

test('battle cards are made from an answer and flipped card by card, with their sources on demand', async ({ page }) => {
  await page.getByLabel('Question').fill('memory practice')
  await page.getByRole('button', { name: 'Ask', exact: true }).click()
  await page.getByRole('button', { name: 'Make battle cards' }).click()
  await page.getByRole('link', { name: 'Open the Library' }).click()
  await page.getByRole('article', { name: 'Deck: memory practice' }).getByRole('link', { name: 'Start' }).click()

  await expect(page.getByText('Card 1 of 3')).toBeVisible()
  await page.getByRole('button', { name: /Sources \(\d\)/ }).click()
  await expect(page.getByText('Built only from these notes')).toBeVisible()
  await page.getByRole('button', { name: 'Next card →' }).click()
  await expect(page.getByText('Card 2 of 3')).toBeVisible()

  // Progress lasts: the Library says in progress, and Continue opens the same card.
  await page.getByRole('link', { name: '← Library' }).click()
  const card = page.getByRole('article', { name: 'Deck: memory practice' })
  await expect(card.locator('.learn-badge')).toHaveText('in progress')
  await card.getByRole('link', { name: 'Continue' }).click()
  await expect(page.getByText('Card 2 of 3')).toBeVisible()
})

test('the Library is tagged and filtered by tag and status, and keeps both after a reload', async ({ page }) => {
  for (const topic of ['memory', 'negotiation']) {
    await page.getByRole('textbox', { name: 'Topic', exact: true }).fill(topic)
    await page.getByRole('button', { name: 'Generate' }).click()
    await expect(page.getByRole('status').filter({ hasText: topic })).toBeVisible()
  }
  await page.goto('/#/library')
  const memory = page.getByRole('article', { name: 'Course: memory' })
  await memory.getByLabel('Add tag').fill('study')
  await memory.getByLabel('Add tag').press('Enter')
  await page.getByRole('article', { name: 'Course: negotiation' }).getByLabel('Status').selectOption('completed')

  await page.reload()
  await page.getByRole('button', { name: '#study' }).click()
  await expect(page.getByRole('article')).toHaveCount(1)
  await page.getByRole('button', { name: '#study' }).click()
  await page.getByRole('group', { name: 'Filter by status' }).getByRole('button', { name: 'completed' }).click()
  await expect(page.getByRole('article')).toHaveCount(1)
  await expect(page.getByRole('article')).toHaveAccessibleName('Course: negotiation')
})
