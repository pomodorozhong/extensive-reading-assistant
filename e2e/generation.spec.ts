import { expect, geminiText, stubGemini, test } from './fixtures.ts'

// Not a real key: Gemini is stubbed in every test here, so no request reaches Google.
const KEY = 'AIza-e2e-not-a-real-key'

const STORY = `Title: The Lantern Boat

Mia found a small boat near the river. It had a lantern on its front.

She pushed the boat into the water, and the lantern began to glow.`

test('generates a story after adding a key, opens it, and keeps it in My Stories', async ({ page }) => {
  const calls = await stubGemini(page, () => ({ body: geminiText(STORY) }))
  await page.goto('#/new')
  await page.getByRole('textbox', { name: 'Topic (optional)' }).fill('a boat with a lantern')
  await page.getByRole('button', { name: /Generate Story/ }).click()

  // A first-time reader has no key yet, so the button asks for one first.
  const dialog = page.getByRole('dialog', { name: 'Add your Gemini key' })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Paste your key here').fill(KEY)
  await dialog.getByRole('button', { name: 'Save and create story' }).click()

  await expect(page.getByRole('heading', { level: 1, name: 'The Lantern Boat' })).toBeVisible()
  await expect(page).toHaveURL(/#\/stories\/[^/]+$/)
  await expect(page.locator('.story-word').getByText('lantern', { exact: true }).first()).toBeVisible()

  expect(calls).toHaveLength(1)
  expect(calls[0].url).toMatch(/^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/[^/]+:generateContent$/)
  expect(calls[0].key).toBe(KEY)
  expect(calls[0].prompt).toContain('Topic: a boat with a lantern')
  expect(calls[0].prompt).toMatch(/CEFR (A1|A2|B1|B2|C1|C2)/)

  // A word saved in a generated story is kept like one in a starter story.
  const boat = page.locator('.story-word').getByText('boat', { exact: true }).first()
  await boat.click()
  await expect(boat).toHaveAttribute('aria-pressed', 'true')

  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'The Lantern Boat' })).toBeVisible()
  await expect(page.locator('.story-word').getByText('boat', { exact: true }).first()).toHaveAttribute('aria-pressed', 'true')
  await page.goto('#/stories')
  // The Continue reading card links to the story too, so match the story's own card.
  await expect(page.getByRole('link', { name: /^The Lantern Boat/ })).toBeVisible()
})

test('a rejected key shows why and saves no story', async ({ page, consoleErrors }) => {
  const calls = await stubGemini(page, () => ({ status: 403, body: { error: { message: 'API key not valid.' } } }))
  await page.goto('#/settings')
  await page.getByRole('textbox', { name: /Gemini API key/i }).fill(KEY)
  await page.goto('#/new')
  await page.getByRole('button', { name: /Generate Story/ }).click()

  await expect(page.getByText('Gemini rejected the key. Check the API key in Settings (Google AI Studio).')).toBeVisible()
  await expect(page).toHaveURL(/#\/new$/)
  expect(calls).toHaveLength(1)
  // The browser logs the 403 itself; that error is expected here.
  expect(consoleErrors.splice(0)).toEqual([expect.stringContaining('403')])
  await page.goto('#/stories')
  // Only the starter stories: the failed generation left nothing behind.
  await expect(page.getByRole('heading', { name: 'Starter stories' })).toBeVisible()
  await expect(page.getByRole('link', { name: /The Lantern Boat/ })).toHaveCount(0)
})

test('offline, New Story says so and sends no request', async ({ page, context }) => {
  const calls = await stubGemini(page, () => ({ body: geminiText(STORY) }))
  await page.goto('#/settings')
  await page.getByRole('textbox', { name: /Gemini API key/i }).fill(KEY)
  await page.goto('#/new')
  await context.setOffline(true)

  await expect(page.getByText(/You’re offline\. Saved stories remain available/)).toBeVisible()
  const generate = page.getByRole('button', { name: /Generate Story/ })
  await generate.click({ force: true })
  await expect(page).toHaveURL(/#\/new$/)
  expect(calls).toHaveLength(0)

  await context.setOffline(false)
  await expect(page.getByText(/You’re offline\./)).toHaveCount(0)
  await generate.click()
  await expect(page.getByRole('heading', { level: 1, name: 'The Lantern Boat' })).toBeVisible()
  expect(calls).toHaveLength(1)
})
