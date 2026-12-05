import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, type Page, test } from '@playwright/test'
import { jobCommand, launchAgentsFolder } from './fixtures/launchAgents'

// Recipes and the resume live on the server's disk, shared by every test on that server, so these
// run in order: the second finds the resume the first uploaded.
test.describe.configure({ mode: 'serial' })

// The feature's one flow: steps → pipeline → widget → Run → Allow once → result on the card.
async function makeNaukriPipeline(page: Page) {
  await page.getByRole('button', { name: 'New' }).click()
  await page.getByRole('menuitem', { name: /Recipe/ }).click()
  await page.getByRole('textbox', { name: 'Steps' }).fill('Every Monday, read Data Analyst ads on Naukri, rank the skills and update my profile.')
  await page.getByRole('button', { name: 'Make pipeline' }).click()
}

test('turns steps into a recipe widget, runs it, and asks before the step that changes things', async ({ page }) => {
  await page.goto('/')
  await makeNaukriPipeline(page)
  // Without the resume the recipe can't go on: the only ways out are an upload or Cancel recipe.
  await page.getByRole('dialog', { name: 'This recipe needs your resume' }).getByRole('button', { name: 'Cancel recipe' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await makeNaukriPipeline(page)
  // No resume on this computer yet: a modal asks for it before anything else in the recipe can be done.
  const needs = page.getByRole('dialog', { name: 'This recipe needs your resume' })
  await expect(needs).toBeVisible()
  await needs.getByLabel('Upload your current resume').setInputFiles({ name: 'resume.txt', mimeType: 'text/plain', buffer: Buffer.from('SQL, Python, Tableau') })
  await expect(needs).toBeHidden()

  const dialog = page.getByRole('dialog', { name: 'New recipe' })
  await expect(dialog.getByRole('heading', { name: 'Naukri skills' })).toBeVisible()
  await expect(dialog.getByRole('list', { name: 'Steps' }).getByRole('listitem')).toHaveCount(3)
  await expect(dialog.getByText('Saved resume.txt.')).toBeVisible()
  await dialog.getByLabel('Which role are you aiming for?').fill('Data Analyst')
  await dialog.getByRole('button', { name: 'Save as widget' }).click()

  await expect(page).toHaveURL(/#\/recipes$/)
  const card = page.getByRole('article', { name: 'Naukri skills' }).first() // newest first
  await card.getByRole('button', { name: 'Run' }).click()
  await expect(card.getByRole('group', { name: 'Waiting for you' })).toContainText('Next: update skills.')
  await card.getByRole('button', { name: 'Allow once: update skills' }).click()
  await expect(card.getByRole('region', { name: 'Result' })).toContainText('Did update skills.')
  // Every step's own output is shown under its pipe, so each can be checked.
  for (const verb of ['read ads', 'rank skills', 'update skills']) {
    await expect(card.getByRole('group').filter({ hasText: `What "${verb}" found` })).toContainText(`Did ${verb}. Used your resume.`)
  }

})

test('a no at the asking step stops the run', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New' }).click()
  await page.getByRole('menuitem', { name: /Recipe/ }).click()
  await page.getByRole('textbox', { name: 'Steps' }).fill('Rank Naukri skills.')
  await page.getByRole('button', { name: 'Make pipeline' }).click()
  // The resume from the first test is already on disk: said so, and not asked again.
  await expect(page.getByRole('dialog', { name: 'New recipe' }).getByText('Already have your resume: resume.txt. The recipe will use it.')).toBeVisible()
  await expect(page.getByRole('dialog', { name: 'This recipe needs your resume' })).toHaveCount(0)
  await page.getByLabel('Which role are you aiming for?').fill('Data Analyst')
  await page.getByRole('button', { name: 'Save as widget' }).click()

  const card = page.getByRole('article', { name: 'Naukri skills' }).first() // newest first
  await card.getByRole('button', { name: 'Run' }).click()
  await card.getByRole('button', { name: 'Stop', exact: true }).click()
  await expect(card.getByRole('region', { name: 'Result' })).toContainText('Stopped at your no')

  // Saved on disk, not in the browser: a fresh browser profile still sees both recipes and the run.
  const fresh = await page.context().browser()!.newPage()
  await fresh.goto(page.url())
  await expect(fresh.getByRole('article', { name: 'Naukri skills' })).toHaveCount(2)
  await expect(fresh.getByRole('article', { name: 'Naukri skills' }).first().getByRole('region', { name: 'Result' })).toContainText('Stopped at your no')
  await fresh.close()
})

// E2E-001 (UF-001, TC-001, GD-002; R-001, R-002, R-011): Claude marked the posting pipe automatic;
// the classifier raises it before the user saves.
test('a pipe that posts is shown as asking you first, whatever Claude Code marked it', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New' }).click()
  await page.getByRole('menuitem', { name: /Recipe/ }).click()
  await page.getByRole('textbox', { name: 'Steps' }).fill('Every Friday, find the 3 most-discussed AI posts on Hacker News this week, write a short LinkedIn post summarising them in my voice, and post it on my LinkedIn.')
  await page.getByRole('button', { name: 'Make pipeline' }).click()

  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Weekly LinkedIn post' })).toBeVisible()
  const pipes = dialog.getByRole('list', { name: 'Steps' }).getByRole('listitem')
  await expect(pipes.filter({ hasText: 'post it' })).toContainText('Asks you first')
  await expect(pipes.filter({ hasText: 'find posts' })).not.toContainText('Asks you first')
  await dialog.getByRole('button', { name: 'Save as widget' }).click()

  await expect(page).toHaveURL(/#\/recipes$/)
  const card = page.getByRole('article', { name: 'Weekly LinkedIn post' })
  await expect(card.getByRole('listitem').filter({ hasText: 'post it' })).toContainText('Asks you first')
})

// E2E-002 (UF-002, UF-006, TC-SEC-09; R-004, R-005, R-010, R-011): the Ask block says what the pipe
// will do and why it asks; the run waits on disk, so a reload still shows it, and the tab counts it.
test('runs with an informed Allow once, and a waiting run survives a reload', async ({ page }) => {
  await page.goto('/#/recipes')
  const card = () => page.getByRole('article', { name: 'Weekly LinkedIn post' })
  await card().getByRole('button', { name: 'Run' }).click()

  const ask = () => card().getByRole('group', { name: 'Waiting for you' })
  await expect(ask()).toContainText('Post it on LinkedIn.')
  await expect(ask()).toContainText('Marked as asking because it says “post”.')
  await expect(page.getByRole('link', { name: 'Recipes · 1 waiting' })).toBeVisible()

  await page.reload()
  await expect(ask()).toContainText('Post it on LinkedIn.')
  await card().getByRole('button', { name: 'Allow once: post it' }).click()
  await expect(card().getByRole('region', { name: 'Result' })).toContainText('Did post it.')
  await expect(page.getByRole('link', { name: 'Recipes', exact: true })).toBeVisible()
})

// Review R-15 (UF-006): a dropped status poll doesn't make the card forget the run; it keeps
// asking and the run still reaches its asking pipe.
test('a failed status poll keeps the run on the card', async ({ page }) => {
  let failed = false
  await page.route(/\/api\/recipes\/runs\/[0-9a-f-]{36}$/, (route) => {
    if (failed || route.request().method() !== 'GET') return route.fallback()
    failed = true
    return route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"x"}' })
  })
  await page.goto('/#/recipes')
  const card = page.getByRole('article', { name: 'Weekly LinkedIn post' })
  await card.getByRole('button', { name: 'Run' }).click()
  await expect(card.getByRole('group', { name: 'Waiting for you' })).toContainText('Post it on LinkedIn.')
  expect(failed).toBe(true)
  await card.getByRole('button', { name: 'Allow once: post it' }).click()
  await expect(card.getByRole('region', { name: 'Result' })).toContainText('Did post it.')
})

// Turns the LinkedIn recipe's schedule on and fires its job the way launchd would: the plist's own
// command and environment, with a stand-in pgrep saying whether Chrome is open. Then turns it off.
async function fireSchedule(page: Page, baseURL: string | undefined, chromeOpen: boolean) {
  const agents = launchAgentsFolder(new URL(baseURL ?? '').port)
  const jobs = () => readdirSync(agents).filter((name) => name.endsWith('.plist'))
  const before = jobs()
  await page.goto('/#/recipes')
  const row = page.getByRole('article', { name: 'Weekly LinkedIn post' }).getByRole('group', { name: 'Schedule' })
  await row.getByRole('button', { name: 'Turn on' }).click()
  await expect(row.getByRole('button', { name: 'Turn off' })).toBeVisible()
  const job = jobs().find((name) => !before.includes(name)) ?? ''
  const { args, env } = jobCommand(readFileSync(join(agents, job), 'utf8'))
  const pgrep = chromeOpen ? '/usr/bin/true' : '/usr/bin/false'
  execFileSync(args[0] ?? '', args.slice(1), { env: { ...env, COMMONPLACE_PGREP: pgrep, TMPDIR: tmpdir() } })
  await row.getByRole('button', { name: 'Turn off' }).click()
  await expect(row.getByRole('button', { name: 'Turn on' })).toBeVisible()
}

// E2E-006 (UF-006, TC-SEC-09; R-009, R-010, R-005): the job runs the reading pipes with the app
// closed to it, waits at the asking pipe, and the user answers later in the app.
// Review D-4: a run the helper no longer has stops being polled (it was polled every second forever).
test('a run that is gone stops polling and leaves the card', async ({ page }) => {
  let polls = 0
  await page.route(/\/api\/recipes\/runs\/[0-9a-f-]{36}$/, (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    polls += 1
    return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"not found"}' })
  })
  await page.goto('/#/recipes')
  const card = page.getByRole('article', { name: 'Weekly LinkedIn post' })
  await card.getByRole('button', { name: 'Run' }).click()
  await expect(card.getByText('This run is gone.')).toBeVisible()
  const seen = polls
  await page.waitForTimeout(2500)
  expect(polls).toBe(seen)

  // The run is still on disk, waiting; stop it so the tests after this one start from no run.
  await page.unroute(/\/api\/recipes\/runs\/[0-9a-f-]{36}$/)
  await page.reload()
  await card.getByRole('button', { name: 'Stop', exact: true }).click()
  await expect(card.getByRole('button', { name: 'Run' })).toBeEnabled()
})

test('a scheduled run waits at the asking pipe and is answered later in the app', async ({ page, baseURL }) => {
  await fireSchedule(page, baseURL, true)
  await page.reload()
  await expect(page.getByRole('link', { name: 'Recipes · 1 waiting' })).toBeVisible()
  const card = page.getByRole('article', { name: 'Weekly LinkedIn post' })
  const ask = card.getByRole('group', { name: 'Waiting for you' })
  await expect(ask).toContainText('Scheduled run')
  await expect(ask).toContainText('Post it on LinkedIn.')
  await card.getByRole('button', { name: 'Allow once: post it' }).click()
  await expect(card.getByRole('region', { name: 'Result' })).toContainText('Did post it.')
  await expect(page.getByRole('link', { name: 'Recipes', exact: true })).toBeVisible()
})

// E2E-010 (UF-010, TC-020; R-100): with Chrome closed the job doesn't start, and the card says so.
test('a scheduled run with Chrome closed says it did not start', async ({ page, baseURL }) => {
  await fireSchedule(page, baseURL, false)
  await page.reload()
  const result = page.getByRole('article', { name: 'Weekly LinkedIn post' }).getByRole('region', { name: 'Result' })
  await expect(result).toContainText('Failed')
  await expect(result).toContainText("Scheduled run didn't start: Chrome isn't open")
})

// E2E-008 (UF-008, TC-006, GD-006; R-002): text that isn't steps is refused, and kept for rewriting.
test('text that is not steps toward an outcome is refused and kept', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New' }).click()
  await page.getByRole('menuitem', { name: /Recipe/ }).click()
  await page.getByRole('textbox', { name: 'Steps' }).fill('make my life easier')
  await page.getByRole('button', { name: 'Make pipeline' }).click()

  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('alert')).toHaveText("Couldn't make a recipe from this. Write the steps you want done.")
  await expect(dialog.getByRole('textbox', { name: 'Steps' })).toHaveValue('make my life easier')
  await expect(dialog.getByRole('button', { name: 'Save as widget' })).toHaveCount(0)
})

// E2E-003 (UF-003, TC-002, GD-007; R-006, R-011): keyboard only. An edit that makes a pipe submit is
// raised to asking, stays so after a reload, and can't be lowered from the editor.
test('a pipe is edited in place and the edit is classified', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New' }).click()
  await page.getByRole('menuitem', { name: /Recipe/ }).click()
  await page.getByRole('textbox', { name: 'Steps' }).fill('Open my saved jobs on Naukri, list them and summarise them.')
  await page.getByRole('button', { name: 'Make pipeline' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Save as widget' }).click()
  await expect(page).toHaveURL(/#\/recipes$/)

  const card = page.getByRole('article', { name: 'Saved jobs' }).first()
  const pipe = (n: number) => card.getByRole('button', { name: new RegExp(`^Step ${n} of 3:`) })
  await pipe(1).focus()
  await page.keyboard.press('ArrowRight')
  await expect(pipe(2)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(card.getByRole('textbox', { name: 'Pipe label' })).toBeFocused()
  await card.getByRole('textbox', { name: 'What it does' }).fill('Submit an application to each saved job.')
  await page.keyboard.press('Enter')
  await expect(pipe(2)).toBeFocused()
  await expect(pipe(2)).toHaveAccessibleName('Step 2 of 3: list saved jobs. Asks you first.')

  await page.reload()
  await expect(pipe(2)).toContainText('Asks you first')

  await pipe(2).click()
  await expect(card.getByText('Asks you first because it says “submit”.')).toBeVisible()
  await card.getByRole('button', { name: 'Automatic' }).click()
  await card.getByRole('button', { name: 'Done' }).click()
  await expect(pipe(2)).toHaveAccessibleName('Step 2 of 3: list saved jobs. Asks you first.')

  await pipe(3).focus()
  await page.keyboard.press('Enter')
  await card.getByRole('textbox', { name: 'Pipe label' }).fill('changed')
  await page.keyboard.press('Escape')
  await expect(pipe(3)).toBeFocused()
  await expect(pipe(3)).toHaveAccessibleName('Step 3 of 3: summarise.')
})

// E2E-009 (UF-009, TC-005; R-006): a refused edit keeps the editor open and says why by the field.
test('an emptied field is refused by name and the edit stays open', async ({ page }) => {
  await page.goto('/#/recipes')
  const card = page.getByRole('article', { name: 'Saved jobs' }).first()
  await card.getByRole('button', { name: /^Step 1 of 3:/ }).focus()
  await page.keyboard.press('Enter')
  const does = card.getByRole('textbox', { name: 'What it does' })
  await does.fill('')
  await page.keyboard.press('Enter')
  await expect(card.getByRole('alert')).toHaveText("This can't be empty")
  await expect(does).toBeFocused()
  await expect(does).toHaveAttribute('aria-invalid', 'true')
  await page.keyboard.press('Escape')
  await expect(card.getByRole('button', { name: 'Step 1 of 3: open Naukri.' })).toBeFocused()
})

// E2E-004 (UF-004, TC-007; R-007): keyboard first. An empty new pipe is dropped; Delete has Undo;
// Alt+arrow and Later → move a pipe and focus follows it; every change survives a reload.
test('pipes are inserted, removed with Undo and reordered, and focus follows', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New' }).click()
  await page.getByRole('menuitem', { name: /Recipe/ }).click()
  await page.getByRole('textbox', { name: 'Steps' }).fill('Open my saved jobs on Naukri, list them and summarise them.')
  await page.getByRole('button', { name: 'Make pipeline' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Save as widget' }).click()
  await expect(page).toHaveURL(/#\/recipes$/)

  const card = page.getByRole('article', { name: 'Saved jobs' }).first() // newest first
  const pipes = card.getByRole('list', { name: 'Steps' }).getByRole('button', { name: /^Step \d+ of \d+:/ })
  const order = () => pipes.evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')?.match(/: (.+?)\./)?.[1]))
  const pipe = (verb: string) => card.getByRole('button', { name: new RegExp(`^Step \\d+ of \\d+: ${verb}\\.`) })

  await card.getByRole('button', { name: 'Insert a pipe after open Naukri' }).click()
  await expect(card.getByRole('textbox', { name: 'Pipe label' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect.poll(order).toEqual(['open Naukri', 'list saved jobs', 'summarise'])
  await expect(pipe('open Naukri')).toBeFocused()

  await pipe('list saved jobs').focus()
  await page.keyboard.press('Delete')
  await expect(pipes).toHaveCount(2)
  await expect.poll(order).toEqual(['open Naukri', 'summarise'])
  await card.getByRole('button', { name: 'Undo' }).click()
  await expect(pipes).toHaveCount(3)
  await expect.poll(order).toEqual(['open Naukri', 'list saved jobs', 'summarise'])
  await expect(card.getByRole('button', { name: 'Undo' })).toHaveCount(0)

  await pipe('open Naukri').focus()
  await page.keyboard.press('Alt+ArrowDown')
  await expect(pipe('open Naukri')).toHaveAccessibleName('Step 2 of 3: open Naukri.')
  await expect(pipe('open Naukri')).toBeFocused()
  await page.reload()
  await expect.poll(order).toEqual(['list saved jobs', 'open Naukri', 'summarise'])

  await pipe('open Naukri').focus()
  await page.keyboard.press('Enter')
  await card.getByRole('button', { name: 'Later →' }).click()
  await expect(card.getByRole('button', { name: '← Earlier' })).toBeEnabled() // saved; still open
  await expect(card.getByRole('button', { name: 'Later →' })).toBeDisabled() // now last
  await expect(card.getByRole('textbox', { name: 'Pipe label' })).toBeFocused() // not left on a disabled button
  await page.keyboard.press('Escape')
  await expect(pipe('open Naukri')).toHaveAccessibleName('Step 3 of 3: open Naukri.')
  await expect(pipe('open Naukri')).toBeFocused()

  await card.getByRole('button', { name: 'Insert a pipe after summarise' }).click()
  await card.getByRole('textbox', { name: 'Pipe label' }).fill('save note')
  await card.getByRole('textbox', { name: 'What it does' }).fill('Save the list as a note.')
  await page.keyboard.press('Enter')
  // Saving is a change (review R-6), so the inserted pipe is classified as asking first.
  await expect(pipe('save note')).toHaveAccessibleName('Step 3 of 4: save note. Asks you first.')
  await expect(pipe('save note')).toBeFocused()
  await page.reload()
  await expect.poll(order).toEqual(['list saved jobs', 'summarise', 'save note', 'open Naukri'])
})

// E2E-005 (UF-005, TC-009; R-008): the Schedule row prefilled from "Every Monday", turned on and
// off; the job goes to the stand-in LaunchAgents folder and launchctl.
test('a schedule turns on as one launchd job and off again', async ({ page, baseURL }) => {
  const agents = launchAgentsFolder(new URL(baseURL ?? '').port)
  const jobs = () => readdirSync(agents).filter((name) => name.endsWith('.plist'))
  const log = () => readFileSync(join(agents, 'launchctl.log'), 'utf8').trim().split('\n')
  await page.goto('/#/recipes')
  const card = page.getByRole('article', { name: 'Naukri skills' }).first()
  const row = card.getByRole('group', { name: 'Schedule' })
  const day = (name: string) => row.getByRole('button', { name, exact: true })

  await expect(day('Monday')).toHaveAttribute('aria-pressed', 'true')
  await expect(day('Thursday')).toHaveAttribute('aria-pressed', 'false')
  await expect(row.getByLabel('Time')).toHaveValue('09:00')
  await expect(row.getByText('Off', { exact: true })).toBeVisible()

  await day('Thursday').focus()
  await page.keyboard.press('Space') // the chips work from the keyboard
  await expect(day('Thursday')).toHaveAttribute('aria-pressed', 'true')
  await row.getByLabel('Time').fill('08:30')
  await row.getByRole('button', { name: 'Turn on' }).click()
  await expect(row.getByText('Mondays and Thursdays at 08:30')).toBeVisible()
  const plist = jobs().find((name) => /^com\.commonplace\.recipe\.[0-9a-f-]{36}\.plist$/.test(name))
  expect(plist).toBeDefined()
  expect(log().at(-1)).toMatch(/^bootstrap gui\/\d+ .*\.plist$/)

  await row.getByRole('button', { name: 'Turn off' }).click()
  await expect(row.getByText('Off', { exact: true })).toBeVisible()
  expect(jobs()).not.toContain(plist)
  expect(log().at(-1)).toMatch(/^bootout gui\/\d+\/com\.commonplace\.recipe\./)
})

// E2E-007 (UF-007, TC-012; R-008, F-8): Delete on a card, and Delete all, remove the launchd jobs
// as well as the recipes on disk.
test('deleting a recipe, or all data, removes its schedule job too', async ({ page, baseURL }) => {
  const agents = launchAgentsFolder(new URL(baseURL ?? '').port)
  const jobs = () => readdirSync(agents).filter((name) => /^com\.commonplace\.recipe\..+\.plist$/.test(name))
  await page.goto('/#/recipes')
  const linkedIn = page.getByRole('article', { name: 'Weekly LinkedIn post' })
  const before = jobs()
  await linkedIn.getByRole('group', { name: 'Schedule' }).getByRole('button', { name: 'Turn on' }).click()
  await expect(linkedIn.getByText('Fridays at 09:00')).toBeVisible()
  const job = jobs().find((name) => !before.includes(name))
  expect(job).toBeDefined()

  await linkedIn.getByRole('button', { name: 'Delete', exact: true }).click()
  const confirm = linkedIn.getByRole('group', { name: 'Delete this recipe?' })
  await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await confirm.getByRole('button', { name: 'Yes, delete' }).click()
  await expect(linkedIn).toHaveCount(0)
  expect(jobs()).not.toContain(job)
  await page.reload()
  await expect(page.getByRole('article').first()).toBeVisible()
  await expect(linkedIn).toHaveCount(0) // the recipe file is gone too

  const naukri = page.getByRole('article', { name: 'Naukri skills' }).first()
  await naukri.getByRole('group', { name: 'Schedule' }).getByRole('button', { name: 'Turn on' }).click()
  await expect(naukri.getByText('Mondays at 09:00')).toBeVisible()
  expect(jobs().length).toBeGreaterThan(0)

  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByText(/when you run a recipe, including scheduled runs/)).toBeVisible()
  await page.getByRole('button', { name: 'Delete all data' }).click()
  await page.getByRole('button', { name: 'Yes, delete everything' }).click()
  await expect(page).toHaveURL(/#\/you$/) // Delete all reloads to the empty You screen when done
  expect(jobs()).toEqual([])
  await page.getByRole('navigation').getByRole('link', { name: 'Recipes' }).click()
  await expect(page.getByText('No recipes yet. Add one from + New › Recipe.')).toBeVisible()
})
