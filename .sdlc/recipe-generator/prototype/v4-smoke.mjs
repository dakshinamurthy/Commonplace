// Throwaway click-through of prototype v4: every flow end to end, failing on any console error.
import { chromium } from '/Users/dakshinamurthybm/Commonplace/node_modules/playwright/index.mjs'

const url = new URL('./v4/index.html', import.meta.url).href
const browser = await chromium.launch()
const page = await browser.newPage()
const errors = []
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
page.on('pageerror', (e) => errors.push(String(e)))
page.on('requestfailed', (r) => errors.push('failed: ' + r.url()))
await page.goto(url)
const note = async () => (await page.locator('.note').innerText()).replace(/\s+/g, ' ')

// Image flow: the recipe is a note; one question; no input grid, no per-step selects.
await page.click('#plus'); await page.click('text=Recipe')
await page.click('text=From an image'); await page.click('text=use the sample')
await page.waitForSelector('.note')
console.log('note:', await note())
console.log('question:', await page.locator('.question b').innerText())
console.log('selects on page:', await page.locator('select').count(), '| text inputs:', await page.locator('input[type=text]').count())
console.log('inferred:', await page.locator('.from').innerText())
await page.click('.question >> text=30 days notice')
console.log('after answer, question left:', await page.locator('.question').count())

// Click-to-edit a slot: role → Business Analyst, Enter saves; Escape cancels.
await page.click('.slot[data-key="fact:role"]')
await page.fill('#edit', 'Business Analyst'); await page.keyboard.press('Enter')
console.log('role slots now:', await page.locator('.slot[data-key="fact:role"]').allInnerTexts(), '| focus back on slot:', await page.evaluate(() => document.activeElement?.dataset.key))
await page.click('.slot[data-key="fact:count"]'); await page.fill('#edit', '99'); await page.keyboard.press('Escape')
console.log('count after Escape:', await page.locator('.slot[data-key="fact:count"]').innerText())

// Marks: change the resume upload (asks first) to automatic; picker chips, no dropdown.
await page.click('.mark[data-key="mark:3"]')
console.log('picker chips:', (await page.locator('.picker button[aria-pressed]').allInnerTexts()).join(' / '))
await page.click('.picker >> text=Automatic')
console.log('step 4 mark now:', await page.locator('.mark[data-key="mark:3"]').getAttribute('aria-label'))
await page.click('.mark[data-key="mark:3"]'); await page.click('.picker >> text=Asks first')

// Schedule only when something repeats: turn the three repeating steps automatic → "Every" goes.
for (const i of [0, 1, 2]) { await page.click(`.mark[data-key="mark:${i}"]`); await page.click('.picker >> text=Automatic') }
console.log('no repeats, note starts:', (await note()).slice(0, 40), '| day slot:', await page.locator('.slot[data-key="fact:day"]').count())
for (const i of [0, 1, 2]) { await page.click(`.mark[data-key="mark:${i}"]`); await page.click('.picker >> text=Repeats') }
await page.click('.slot[data-key="fact:day"]'); await page.selectOption('#edit', 'Tuesday')
console.log('day:', (await note()).slice(0, 20))

// Tool defaults to browser and is one underlined word.
console.log('tool:', await page.locator('.slot[data-key="fact:tool"]').innerText())
console.log('rule kept:', (await page.locator('pre.code').innerText()).includes('never read or type one-time codes'))

// v4: the output phrase at the end of the note, with a preview of what gets made; the rule in every output.
const made = async () => page.locator('.made').innerText()
const line = async () => (await page.locator('[data-part=output]').innerText()).replace(/\s+/g, ' ')
const RULE = 'Never read or type one-time codes'
console.log('output line:', await line())
console.log('widget preview:', (await page.locator('.made .widget').innerText()).replace(/\s+/g, ' '))
await page.click('.slot[data-key="fact:output"]'); await page.selectOption('#edit', 'script')
console.log('script line:', await line())
console.log('python file:', await page.locator('.made pre.tree').innerText(), '| rule:', (await made()).includes(RULE), '| cron Tuesday:', (await made()).includes('0 9 * * 2'))
for (const lang of ['Node', 'shell']) {
  await page.click('.slot[data-key="fact:lang"]'); await page.selectOption('#edit', lang)
  console.log(lang, 'file:', await page.locator('.made pre.tree').innerText(), '| rule:', (await made()).includes(RULE))
}
await page.click('.slot[data-key="fact:output"]'); await page.selectOption('#edit', 'skill tool')
console.log('skill line:', await line())
console.log('skill tree:', (await page.locator('.made pre.tree').innerText()).replace(/\n/g, ' / '))
await page.click('.made summary')
console.log('rule in SKILL.md, tool:', (await page.locator('.made pre.code').allInnerTexts()).map((x) => x.includes(RULE)))
await page.click('.slot[data-key="fact:output"]'); await page.selectOption('#edit', 'widget')

// Save and run: asks before changes, checks you-do-this steps.
await page.click('text=Save recipe'); await page.click('text=Run now')
const seen = []
for (let n = 0; n < 20; n++) {
  const btn = page.locator('button:has-text("Allow once"), button:has-text("I\'ve done it"), button:has-text("Run again")').first()
  await btn.waitFor({ timeout: 6000 })
  const t = await btn.innerText()
  if (t.includes('Run again')) break
  if (t.includes("I've done it") && !seen.includes('later')) { seen.push('later'); await page.click('text=Later: carry on'); continue }
  seen.push(t.trim()); await btn.click()
}
console.log('answers:', seen.join(' / '))
console.log('end:', (await page.locator('ol.log ~ p').allInnerTexts()).join(' | ').replace(/\s+/g, ' '))
await page.click('text=Run again'); await page.waitForSelector('text=Allow once'); await page.click('text=Deny and stop')
console.log('deny:', await page.locator('text=Stopped at step').innerText())
await page.click('text=Back to recipes')
console.log('list:', (await page.locator('.list .item').first().innerText()).replace(/\s+/g, ' '))
console.log('widgets on Recipes:', (await page.locator('.widgets .widget').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ')).join(' || '))

// Typed flow: every step repeats on Monday; numbers and tag underlined; nothing to ask.
await page.click('#plus'); await page.click('text=Recipe'); await page.click('text=Make recipe')
console.log('empty error:', await page.locator('[role=alert]').innerText())
await page.click('text=Fill in an example'); await page.click('text=Make recipe')
console.log('typed title:', await page.locator('.title-edit').innerText())
console.log('typed note:', await note(), '| questions:', await page.locator('.question').count())
// Edit wording and add a step.
await page.click('.mark[data-key="mark:1"]'); await page.click('[aria-label="Edit wording of step 2"]')
await page.fill('#edit', 'find posts about AI agents'); await page.keyboard.press('Enter')
await page.click('text=+ Add a step'); await page.fill('#edit', 'email me the note'); await page.keyboard.press('Enter')
console.log('edited note:', await note())
await page.click('.slot[data-key="fact:output"]'); await page.selectOption('#edit', 'script')
await page.click('text=Save recipe')
console.log('saved script:', await page.locator('.made p.meta').last().innerText())
await page.click('text=Variant A'); await page.click('text=Copy command')
console.log('variant A copied:', await page.locator('text=Copied').count())
console.log('console errors:', errors.length ? errors : 'none')
await browser.close()
