import { expect, test } from '@playwright/test'

// Recipes and the resume live on the server's disk, shared by every test on that server, so these
// run in order: the second finds the resume the first uploaded.
test.describe.configure({ mode: 'serial' })

// The feature's one flow: steps → pipeline → widget → Run → Allow once → result on the card.
test('turns steps into a recipe widget, runs it, and asks before the step that changes things', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New' }).click()
  await page.getByRole('menuitem', { name: /Recipe/ }).click()
  await page.getByRole('textbox', { name: 'Steps' }).fill('Every Monday, read Data Analyst ads on Naukri, rank the skills and update my profile.')
  await page.getByRole('button', { name: 'Make pipeline' }).click()

  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Naukri skills' })).toBeVisible()
  await expect(dialog.getByRole('list', { name: 'Steps' }).getByRole('listitem')).toHaveCount(3)
  await dialog.getByLabel('Which role are you aiming for?').fill('Data Analyst')
  await expect(dialog.getByRole('button', { name: 'Save as widget' })).toBeDisabled() // the resume is still missing
  await dialog.getByLabel('Upload your current resume').setInputFiles({ name: 'resume.txt', mimeType: 'text/plain', buffer: Buffer.from('SQL, Python, Tableau') })
  await expect(dialog.getByText('Saved resume.txt.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Save as widget' }).click()

  await expect(page).toHaveURL(/#\/recipes$/)
  const card = page.getByRole('article', { name: 'Naukri skills' }).first() // newest first
  await card.getByRole('button', { name: 'Run' }).click()
  await expect(card.getByText('Next: update skills. Go ahead?')).toBeVisible()
  await card.getByRole('button', { name: 'Allow once' }).click()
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
  await expect(page.getByRole('dialog').getByText('Already have your resume: resume.txt. The recipe will use it.')).toBeVisible()
  await page.getByLabel('Which role are you aiming for?').fill('Data Analyst')
  await page.getByRole('button', { name: 'Save as widget' }).click()

  const card = page.getByRole('article', { name: 'Naukri skills' }).first() // newest first
  await card.getByRole('button', { name: 'Run' }).click()
  await card.getByRole('button', { name: 'Deny' }).click()
  await expect(card.getByRole('region', { name: 'Result' })).toContainText('Stopped at your no')

  // Saved on disk, not in the browser: a fresh browser profile still sees both recipes and the run.
  const fresh = await page.context().browser()!.newPage()
  await fresh.goto(page.url())
  await expect(fresh.getByRole('article', { name: 'Naukri skills' })).toHaveCount(2)
  await expect(fresh.getByRole('article', { name: 'Naukri skills' }).first().getByRole('region', { name: 'Result' })).toContainText('Stopped at your no')
  await fresh.close()
})

test('Delete all data removes the recipes on disk too', async ({ page }) => {
  await page.goto('/#/recipes')
  await expect(page.getByRole('article').first()).toBeVisible()
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Delete all data' }).click()
  await page.getByRole('button', { name: 'Yes, delete everything' }).click()
  await expect(page).toHaveURL(/#\/you$/) // Delete all reloads to the empty You screen when done
  await page.getByRole('navigation').getByRole('link', { name: 'Recipes' }).click()
  await expect(page.getByText('No recipes yet. Add one from + New › Recipe.')).toBeVisible()
})
