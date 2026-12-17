import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'

// The design-review mockup themes (doc/development.md) appear only with ?prototype=1.
const theme = (page: Page) => page.locator('html').evaluate((html) => html.dataset.eraTheme ?? null)
const switcher = (page: Page) => page.getByRole('complementary', { name: 'Mockup theme' })

test('without the prototype flag there is no theme switcher, hotkey, or mockup font', async ({ page }) => {
  const fonts: string[] = []
  page.on('request', (request) => {
    if (request.url().endsWith('.woff2')) fonts.push(request.url())
  })
  await page.goto('#/stories')
  await expect(page.getByRole('heading', { name: 'Starter stories' })).toBeVisible()
  await expect(switcher(page)).toHaveCount(0)
  await page.keyboard.press('t')
  expect(await theme(page)).toBeNull()
  await page.getByRole('link', { name: /My New Friend/ }).click()
  await expect(page.locator('.story-word').first()).toBeVisible()
  await page.locator('html').evaluate((html) => html.ownerDocument.fonts.ready.then(() => undefined))
  expect(fonts).toEqual([])
})

test('?prototype=1 in the hash route shows the switcher, T cycles themes, and it is remembered until ?prototype=0', async ({ page }) => {
  await page.goto('#/stories?prototype=1')
  await expect(page.getByRole('heading', { name: 'Starter stories' })).toBeVisible()
  await expect(switcher(page)).toBeVisible()
  expect(await theme(page)).toBe('meadow')

  await page.keyboard.press('t')
  expect(await theme(page)).toBe('clay')
  await page.keyboard.press('Shift+T')
  expect(await theme(page)).toBe('meadow')

  // Typing in a text field never switches the theme.
  await page.goto('#/settings')
  const field = page.getByRole('textbox').first()
  await field.click()
  await field.pressSequentially('tt')
  expect(await theme(page)).toBe('meadow')

  // Remembered without the flag, after a reload.
  await page.goto('#/vocabulary')
  await page.reload()
  await expect(switcher(page)).toBeVisible()

  await page.goto('#/stories?prototype=0')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Starter stories' })).toBeVisible()
  await expect(switcher(page)).toHaveCount(0)
  expect(await theme(page)).toBeNull()
})

test('?prototype=1 before the hash works too', async ({ page }) => {
  await page.goto('?prototype=1#/stories')
  await expect(page.getByRole('heading', { name: 'Starter stories' })).toBeVisible()
  await expect(switcher(page)).toBeVisible()
})
