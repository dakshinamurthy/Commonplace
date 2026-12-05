// Throwaway click-through of prototype v5: the pipeline end to end, failing on any console error.
import { chromium } from '/Users/dakshinamurthybm/Commonplace/node_modules/playwright/index.mjs'

const url = new URL('./v5/index.html', import.meta.url).href
const shots = new URL('./v5/', import.meta.url).pathname
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
const errors = []
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
page.on('pageerror', (e) => errors.push(String(e)))
page.on('requestfailed', (r) => errors.push('failed: ' + r.url()))
await page.goto(url)
const labels = async () => (await page.locator('.pipe > span:last-child').allInnerTexts()).join(' -> ')
const flows = async () => (await page.locator('.flow').allInnerTexts()).join(' | ')
const active = () => page.evaluate(() => document.activeElement?.dataset.key)

// Naukri sample through the real path: + → Recipe → From an image → sample.
await page.click('#plus'); await page.click('text=Recipe')
await page.click('text=From an image'); await page.click('text=use the sample')
await page.waitForSelector('.pipeline')
console.log('summary:', await page.locator('.summary').innerText())
console.log('pipes:', await labels())
console.log('joints:', await flows())
console.log('feed:', (await page.locator('.feed').innerText()).replace(/\s+/g, ' '))
console.log('tap:', (await page.locator('.tap').innerText()).replace(/\s+/g, ' '))
console.log('marks: valves', await page.locator('.pipe .valve').count(), '| loops', await page.locator('.pipe .loop').count(), '| gaps', await page.locator('.pipe .who').count())
console.log('question:', await page.locator('.question b').innerText())
await page.click('.question >> text=30 days notice')
const box = async (sel) => page.locator(sel).first().boundingBox()
const [a, b] = [await box('[data-key="seg:0"]'), await box('[data-key="seg:1"]')]
console.log('wide: horizontal', b.x > a.x + a.width && Math.abs(b.y - a.y) < 5)
await page.screenshot({ path: shots + 'wide.png', fullPage: true })

// Click a pipe: edits in place. Rename, change kind, Done.
await page.click('[data-key="seg:1"]')
console.log('editor open, focus on:', await active())
await page.screenshot({ path: shots + 'editing.png', fullPage: true })
await page.fill('[data-key="verb:1"]', 'rank top skills'); await page.fill('[data-key="out:1"]', 'top 8 skills')
await page.click('[data-key="kind:1:ask"]')
await page.click('[data-key="done:1"]')
console.log('after edit:', await labels(), '|', await flows(), '| focus', await active())

// Keyboard: arrows walk, Alt+arrow moves, Delete removes with Undo, Enter opens, Escape closes.
await page.focus('[data-key="seg:4"]'); await page.keyboard.press('ArrowRight')
console.log('arrow to:', await active())
await page.keyboard.press('Alt+ArrowLeft')
console.log('alt-left moved check:', await labels(), '| focus', await active())
await page.keyboard.press('Delete')
console.log('deleted:', await labels(), '| undo bar:', await page.locator('.undo').innerText())
await page.click('.undo button')
console.log('undone:', await labels())
await page.focus('[data-key="seg:0"]'); await page.keyboard.press('Enter')
console.log('Enter opened:', await page.locator('.seg.open').count()); await page.keyboard.press('Escape')
console.log('Escape closed:', await page.locator('.seg.open').count(), '| focus', await active())

// Insert on a joint; an empty inserted pipe disappears when closed; a named one stays.
await page.locator('.joint').nth(2).locator('.ins').click()
await page.keyboard.press('Escape')
console.log('empty insert dropped:', await page.locator('.pipe').count())
await page.locator('.joint').nth(2).locator('.ins').click()
await page.fill('#verb-2', 'save a note'); await page.click('[data-key="done:2"]')
console.log('inserted:', await labels())
await page.click('[data-key="seg:2"]'); await page.click('.seg.open >> text=Remove')
console.log('removed:', await labels())

// Drag "score" onto the joint after "read job ads".
const n = await page.locator('.pipe').count()
await page.locator(`.seg[data-i="${n - 1}"]`).dragTo(page.locator('.joint').nth(1))
console.log('dragged:', await labels())
await page.locator('.seg[data-i="1"]').dragTo(page.locator('.joint').nth(n))
console.log('dragged back:', await labels())

// Tap: the output choice at the end; the preview follows it.
await page.click('.tap .slot[data-key="fact:output"]'); await page.selectOption('#edit', 'script')
console.log('tap now:', (await page.locator('.tap').innerText()).replace(/\s+/g, ' '), '| preview:', await page.locator('.made h3').innerText())
console.log('rule in script:', (await page.locator('.made pre.code').first().innerText()).includes('Never read or type one-time codes'))
await page.click('.tap .slot[data-key="fact:output"]'); await page.selectOption('#edit', 'widget')

// Narrow: the pipe runs top to bottom.
await page.setViewportSize({ width: 420, height: 900 })
const [c, d] = [await box('[data-key="seg:0"]'), await box('[data-key="seg:1"]')]
console.log('narrow: vertical', d.y > c.y + c.height && Math.abs(d.x - c.x) < 5)
await page.screenshot({ path: shots + 'narrow.png', fullPage: true })
await page.setViewportSize({ width: 1440, height: 1000 })

// Save and run: the pipes light up as the run goes; valves wait for Allow, the gap waits for you.
await page.click('text=Save recipe'); await page.click('text=Run now')
await page.locator('button:has-text("Allow once")').first().waitFor({ timeout: 6000 })
console.log('during run, pipe states:', await page.locator('.seg').evaluateAll((els) => els.map((e) => e.className.replace('seg', '').trim()).join(',')))
await page.screenshot({ path: shots + 'running.png', fullPage: true })
for (let k = 0; k < 20; k++) {
  const btn = page.locator('button:has-text("Allow once"), button:has-text("Later: carry on"), button:has-text("Run again")').first()
  await btn.waitFor({ timeout: 6000 })
  if ((await btn.innerText()).includes('Run again')) break
  await btn.click()
}
console.log('finished:', (await page.locator('.log ~ p').first().innerText()).replace(/\s+/g, ' '))
console.log('errors:', errors.length ? errors : 'none')
await browser.close()
if (errors.length) process.exit(1)
