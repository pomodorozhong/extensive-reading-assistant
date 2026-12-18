import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'

const STEPS = [
  'Read a lot, and enjoy it',
  'Pick a topic, get a story',
  'Read for the story',
  'Tap a word you don’t know',
  'Review words in Vocabulary',
  'A few things to know',
]

function onboardingOutcome(page: Page) {
  return page.evaluate(() => localStorage.getItem('era.v1.onboarding'))
}

test('a first-time reader steps through the guide from New Story and starts a story', async ({ page }) => {
  await page.goto('')
  await expect(page).toHaveURL(/#\/new$/)
  // The guide never opens by itself.
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await onboardingOutcome(page)).toBeNull()

  const howItWorks = page.getByRole('button', { name: 'How it works' })
  await howItWorks.click()
  const guide = page.getByRole('dialog', { name: STEPS[0] })
  await expect(guide).toBeVisible()
  // Focus starts on Next, so a keyboard reader can go straight on.
  await expect(page.getByRole('button', { name: 'Next' })).toBeFocused()

  for (let step = 0; step < STEPS.length; step++) {
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('heading', { name: STEPS[step] })).toBeVisible()
    await expect(dialog.getByText(`Step ${step + 1} of ${STEPS.length}`, { exact: true })).toBeVisible()
    if (step < STEPS.length - 1) await dialog.getByRole('button', { name: 'Next' }).click()
  }

  // Back goes one step at a time and stops at the first.
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Back' }).click()
  await expect(dialog.getByRole('heading', { name: STEPS[4] })).toBeVisible()
  await dialog.getByRole('button', { name: 'Next' }).click()

  await expect(dialog.getByText('Add your Gemini API key in Settings to create stories.', { exact: false })).toBeVisible()
  await dialog.getByRole('button', { name: 'Start a story' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page).toHaveURL(/#\/new$/)
  expect(await onboardingOutcome(page)).toBe('completed')

  // Finishing it does not change what a reload shows: the guide stays closed.
  await page.reload()
  await expect(page.getByRole('button', { name: 'How it works' })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('the arrow keys move through the guide, and Back does nothing on the first step', async ({ page }) => {
  await page.goto('#/new')
  await page.getByRole('button', { name: 'How it works' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: STEPS[0] })).toBeVisible()

  // Back is aria-disabled rather than disabled on the first step, so it keeps focus; it does nothing.
  const back = dialog.getByRole('button', { name: 'Back' })
  await expect(back).toHaveAttribute('aria-disabled', 'true')
  await back.click({ force: true })
  await page.keyboard.press('ArrowLeft')
  await expect(dialog.getByRole('heading', { name: STEPS[0] })).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(dialog.getByRole('heading', { name: STEPS[2] })).toBeVisible()
  await page.keyboard.press('ArrowLeft')
  await expect(dialog.getByRole('heading', { name: STEPS[1] })).toBeVisible()
})

test('skipping the guide, or closing it with Escape, records it as skipped and returns focus', async ({ page }) => {
  await page.goto('#/new')
  const howItWorks = page.getByRole('button', { name: 'How it works' })
  // Opened from the keyboard: Safari does not focus a button on a click, so there would be no focus
  // to return to.
  await howItWorks.focus()
  await page.keyboard.press('Enter')
  await page.getByRole('dialog').getByRole('button', { name: 'Skip' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await onboardingOutcome(page)).toBe('skipped')
  await expect(howItWorks).toBeFocused()

  // Reopened, it starts again from the first step.
  await howItWorks.click()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('dialog').getByRole('heading', { name: STEPS[1] })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await howItWorks.click()
  await expect(page.getByRole('dialog').getByRole('heading', { name: STEPS[0] })).toBeVisible()
})

test('the guide opens from Settings and its last step can lead to the level check', async ({ page }) => {
  await page.goto('#/settings')
  await page.getByRole('button', { name: 'Show the guide' }).click()
  const dialog = page.getByRole('dialog')
  for (let step = 1; step < STEPS.length; step++) await dialog.getByRole('button', { name: 'Next' }).click()
  await dialog.getByRole('button', { name: 'Check my level' }).click()
  await expect(page).toHaveURL(/#\/level-check$/)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  expect(await onboardingOutcome(page)).toBe('completed')
})
