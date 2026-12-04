import { expect, test } from '@playwright/test'

// The feature's one flow: steps → pipeline → widget → Run → Allow once → result on the card.
test('turns steps into a recipe widget, runs it, and asks before the step that changes things', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New' }).click()
  await page.getByRole('menuitem', { name: /Recipe/ }).click()
  await page.getByLabel('Steps', { exact: true }).fill('Every Monday, read Data Analyst ads on Naukri, rank the skills and update my profile.')
  await page.getByRole('button', { name: 'Make pipeline' }).click()

  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Naukri skills' })).toBeVisible()
  await expect(dialog.getByRole('list', { name: 'Steps' }).getByRole('listitem')).toHaveCount(3)
  await dialog.getByLabel('Which role are you aiming for?').fill('Data Analyst')
  await dialog.getByRole('button', { name: 'Save as widget' }).click()

  await expect(page).toHaveURL(/#\/recipes$/)
  const card = page.getByRole('article', { name: 'Naukri skills' })
  await card.getByRole('button', { name: 'Run' }).click()
  await expect(card.getByText('Next: update skills. Go ahead?')).toBeVisible()
  await card.getByRole('button', { name: 'Allow once' }).click()
  await expect(card.getByRole('region', { name: 'Result' })).toContainText('Did update skills.')
  // Every step's own output is shown under its pipe, so each can be checked.
  for (const verb of ['read ads', 'rank skills', 'update skills']) {
    await expect(card.getByRole('group').filter({ hasText: `What "${verb}" found` })).toContainText(`Did ${verb}.`)
  }
})

test('a no at the asking step stops the run', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New' }).click()
  await page.getByRole('menuitem', { name: /Recipe/ }).click()
  await page.getByLabel('Steps', { exact: true }).fill('Rank Naukri skills.')
  await page.getByRole('button', { name: 'Make pipeline' }).click()
  await page.getByLabel('Which role are you aiming for?').fill('Data Analyst')
  await page.getByRole('button', { name: 'Save as widget' }).click()

  const card = page.getByRole('article', { name: 'Naukri skills' })
  await card.getByRole('button', { name: 'Run' }).click()
  await card.getByRole('button', { name: 'Deny' }).click()
  await expect(card.getByRole('region', { name: 'Result' })).toContainText('Stopped at your no')
})
