// Throwaway click-through of prototype v2: every flow end to end, failing on any console error.
import { chromium } from '/Users/dakshinamurthybm/Commonplace/node_modules/playwright/index.mjs'

const url = new URL('./v2/index.html', import.meta.url).href
const browser = await chromium.launch()
const page = await browser.newPage()
const errors = []
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
page.on('pageerror', (e) => errors.push(String(e)))
page.on('requestfailed', (r) => errors.push('failed: ' + r.url()))
await page.goto(url)
const box = async (sel) => page.locator(sel).boundingBox()

// + sits at the top right, beside Settings.
const plus = await box('#plus'), h1 = await box('h1'), page_ = await box('.title-row')
console.log('plus right edge gap:', Math.round(page_.x + page_.width - (plus.x + plus.width)), 'px; h1 x', Math.round(h1.x))

// Image flow.
await page.click('#plus'); await page.click('text=Recipe')
await page.click('text=From an image'); await page.click('text=use the sample')
const img = await page.locator('.shot img').evaluate((i) => i.complete && i.naturalWidth)
console.log('sample image loaded, width:', img)
await page.waitForSelector('text=Check the recipe before saving')
console.log('title:', await page.locator('input[aria-label=Title]').inputValue())
console.log('summary:', (await page.locator('h3 + p').innerText()).replace(/\s+/g, ' '))
await page.click('text=Save recipe')
await page.click('text=Run now')
await page.click('text=Save and start'); console.log('missing msg:', await page.locator('[role=alert]').innerText())
await page.click('.ask >> text=Fill in an example'); await page.click('text=Save and start')
const seen = []
for (let n = 0; n < 20; n++) {
  const btn = page.locator('button:has-text("Allow once"), button:has-text("I\'ve done it"), button:has-text("Later: carry on"), button:has-text("Run again")').first()
  await btn.waitFor({ timeout: 6000 })
  const t = await btn.innerText()
  if (t.includes('Run again')) break
  // Defer the first you-do-this step, mark the second done.
  if (t.includes("I've done it") && !seen.includes('later')) { seen.push('later'); await page.click('text=Later: carry on'); continue }
  seen.push(t.trim()); await btn.click()
}
console.log('answers:', seen.join(' / '))
console.log('end:', (await page.locator('.log ~ p, .log ~ ul').allInnerTexts()).join(' | ').replace(/\s+/g, ' '))
await page.click('text=Run again'); await page.waitForSelector('text=Allow once'); await page.click('text=Deny and stop')
console.log('deny:', await page.locator('text=Stopped at step').innerText())

// Weekly run only runs the repeating step.
await page.click('text=Back to recipes'); await page.click('text=Get your Naukri profile to 100%')
await page.click('text=Try the next weekly run now'); await page.click('text=Allow once')
await page.waitForSelector('text=Weekly run'); console.log('weekly:', await page.locator('text=Weekly run').innerText())

// Typed flow: title not cut off.
await page.click('#plus'); await page.click('text=Recipe'); await page.click('text=Make recipe')
console.log('empty error:', await page.locator('[role=alert]').innerText())
await page.click('text=Fill in an example'); await page.click('text=Make recipe')
console.log('typed title:', await page.locator('input[aria-label=Title]').inputValue(), '| schedule:', await page.locator('select[aria-label="Whole recipe runs"]').inputValue())
await page.selectOption('select[aria-label="Kind of step 4"]', 'repeat')
console.log('step 4 chip:', await page.locator('ol.steps li').nth(3).locator('.kind').innerText())

// Variant A shows the recipe file with kinds and inputs.
await page.click('text=Save recipe'); await page.click('text=Variant A')
await page.click('text=What Claude Code gets')
console.log('recipe md ok:', (await page.locator('pre.code').nth(1).innerText()).includes('[Repeats, Weekly'))
await page.keyboard.press('Escape')
console.log('console errors:', errors.length ? errors : 'none')
await browser.close()
