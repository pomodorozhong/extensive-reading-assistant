import type { Page } from '@playwright/test'
import { expect, geminiText, GEMINI_ORIGIN, stubGemini, test } from './fixtures.ts'

// Not a real key: Gemini is stubbed in every test here, so no request reaches Google.
const KEY = 'AIza-e2e-not-a-real-key'

const READ_STORY = {
  id: 'read-story',
  title: 'The Lost Umbrella',
  body: 'Mia walked home in the rain.\n\nShe had lost her blue umbrella on the train.',
  level: 'B1',
  topic: 'A rainy day',
  textType: 'fable',
  tone: 'funny',
  readingMinutes: 5,
  variedSentences: true,
  createdAt: '2026-12-01T00:00:00.000Z',
  wordMarks: {},
  explanations: {},
}

const NEXT_STORY = 'Title: The Dry Umbrella Shop\n\nA fox sold umbrellas, but nobody needed one.'

test.beforeEach(async ({ page }) => {
  await page.addInitScript((json) => {
    if (sessionStorage.getItem('seeded')) return
    sessionStorage.setItem('seeded', 'yes')
    localStorage.setItem('era.v1.stories', json)
  }, JSON.stringify([READ_STORY]))
})

async function saveKey(page: Page) {
  await page.goto('#/settings')
  await page.getByRole('textbox', { name: /Gemini API key/i }).fill(KEY)
}

async function openStory(page: Page) {
  await page.goto(`#/stories/${READ_STORY.id}`)
  const bar = page.getByRole('region', { name: 'Next story' })
  await expect(bar).toBeVisible()
  return bar
}

test('one click makes a different story with the same topic and settings', async ({ page }) => {
  const calls = await stubGemini(page, () => ({ body: geminiText(NEXT_STORY) }))
  await saveKey(page)
  const bar = await openStory(page)
  await expect(bar.getByRole('textbox', { name: 'Topic (optional)' })).toHaveValue('A rainy day')
  await bar.getByRole('button', { name: 'Generate New Story' }).click()

  await expect(page.getByRole('heading', { level: 1, name: 'The Dry Umbrella Shop' })).toBeVisible()
  expect(calls).toHaveLength(1)
  for (const part of ['CEFR B1', 'Topic: A rainy day', 'Write a complete fable', 'Tone: funny.', 'approximately 5 minutes']) {
    expect(calls[0].prompt).toContain(part)
  }
  expect(calls[0].prompt).toContain('Write a clearly different one')
  expect(calls[0].prompt).toContain('She had lost her blue umbrella on the train.')

  // The new story carries the same choices, ready for the one after it.
  await expect(bar.getByRole('textbox', { name: 'Topic (optional)' })).toHaveValue('A rainy day')
  await expect(bar.getByRole('button', { name: 'Text type: Fable' })).toBeVisible()
})

test('a chip changes one setting, a new topic drops the previous story, and New Story keeps its draft', async ({ page }) => {
  const calls = await stubGemini(page, () => ({ body: geminiText(NEXT_STORY) }))
  await saveKey(page)
  await page.goto('#/new')
  await page.getByRole('textbox', { name: 'Topic (optional)' }).fill('my own draft')
  const bar = await openStory(page)

  await bar.getByRole('button', { name: 'Vocabulary level: B1' }).click()
  await page.getByRole('menuitemradio', { name: 'A2' }).click()
  await bar.getByRole('button', { name: 'Tone: Funny. Remove' }).click()
  await bar.getByRole('button', { name: 'Clear the topic' }).click()
  const topic = bar.getByRole('textbox', { name: 'Topic (optional)' })
  await expect(topic).toBeFocused()
  await topic.fill('A sunny day')
  await topic.press('Enter')

  await expect(page.getByRole('heading', { level: 1, name: 'The Dry Umbrella Shop' })).toBeVisible()
  expect(calls[0].prompt).toContain('CEFR A2')
  expect(calls[0].prompt).toContain('Topic: A sunny day')
  expect(calls[0].prompt).not.toContain('Tone:')
  expect(calls[0].prompt).not.toContain('PREVIOUS TEXT')

  await page.goto('#/new')
  await expect(page.getByRole('textbox', { name: 'Topic (optional)' })).toHaveValue('my own draft')
})

test('Cancel stops the request, saves nothing, and leaves the bar ready to try again', async ({ page }) => {
  await saveKey(page)
  let requests = 0
  // Never answered, as with a slow reply.
  await page.route(`${GEMINI_ORIGIN}/**`, () => { requests += 1 })
  const bar = await openStory(page)
  const generate = bar.getByRole('button', { name: 'Generate New Story' })
  await generate.click()
  await expect(bar.getByText('Writing your story… This can take up to a minute.')).toBeVisible()
  await expect(bar.getByRole('textbox', { name: 'Topic (optional)' })).toBeDisabled()
  await expect.poll(() => requests).toBeGreaterThan(0)

  await bar.getByRole('button', { name: 'Cancel' }).click()
  await expect(bar.getByText('Writing your story…')).toHaveCount(0)
  await expect(generate).toBeFocused()
  await expect(bar.getByRole('textbox', { name: 'Topic (optional)' })).toBeEnabled()
  await expect(page.getByRole('heading', { level: 1, name: READ_STORY.title })).toBeVisible()
})

test('asks for a missing key, then generates', async ({ page }) => {
  const calls = await stubGemini(page, () => ({ body: geminiText(NEXT_STORY) }))
  const bar = await openStory(page)
  await bar.getByRole('button', { name: 'Generate New Story' }).click()
  const dialog = page.getByRole('dialog', { name: 'Add your Gemini key' })
  await dialog.getByLabel('Paste your key here').fill(KEY)
  await dialog.getByRole('button', { name: 'Save and create story' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'The Dry Umbrella Shop' })).toBeVisible()
  expect(calls).toHaveLength(1)
})

test('a failed request says why and stays on the story, and offline sends nothing', async ({ page, context, consoleErrors }) => {
  const calls = await stubGemini(page, () => ({ status: 403, body: { error: { message: 'API key not valid.' } } }))
  await saveKey(page)
  const bar = await openStory(page)
  const generate = bar.getByRole('button', { name: 'Generate New Story' })
  await generate.click()
  await expect(bar.getByText(/Gemini rejected the key\./)).toBeVisible()
  await expect(page).toHaveURL(/#\/stories\/read-story$/)
  expect(consoleErrors.splice(0)).toEqual([expect.stringContaining('403')])

  await context.setOffline(true)
  await expect(bar.getByText(/You’re offline\./)).toBeVisible()
  await generate.click({ force: true })
  expect(calls).toHaveLength(1)
  await context.setOffline(false)
  // Word definitions may still be loading in the background when the connection drops.
  const other = consoleErrors.splice(0).filter((error) => !error.includes('ERR_INTERNET_DISCONNECTED'))
  expect(other).toEqual([])
})

test('on a phone the bar shows its heading, and Options opens clear of the bottom bar', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 })
  const bar = await openStory(page)
  // On wider screens the heading is only for screen readers, clipped to one pixel.
  const heading = bar.getByRole('heading', { name: 'Next story' })
  expect((await heading.boundingBox())!.width).toBeGreaterThan(50)
  await bar.getByRole('button', { name: 'Options' }).click()
  const panel = page.getByRole('dialog', { name: 'Story options' })
  await expect(panel).toBeVisible()
  const box = (await panel.boundingBox())!
  const bottomBar = (await page.locator('.story-bottom').boundingBox())!
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.y + box.height).toBeLessThanOrEqual(bottomBar.y)
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
})

test('the key dialog leads to Settings and back to the story', async ({ page }) => {
  const bar = await openStory(page)
  await bar.getByRole('button', { name: 'Generate New Story' }).click()
  await page.getByRole('link', { name: 'More key options in Settings' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Back to New Story' })).toHaveCount(0)
  await page.getByRole('link', { name: 'Back to story' }).click()
  await expect(page.getByRole('heading', { level: 1, name: READ_STORY.title })).toBeVisible()
})

test('leaving while the new story is being saved does not open it', async ({ page }) => {
  await stubGemini(page, () => ({ body: geminiText(NEXT_STORY) }))
  await saveKey(page)
  const bar = await openStory(page)
  // Hold each finished save until the test releases it. A string, because the end-to-end tests are
  // type-checked without the browser's types.
  await page.evaluate(`(() => {
    const held = window.__held = []
    Object.defineProperty(IDBTransaction.prototype, 'oncomplete', {
      configurable: true,
      set(handler) { this.addEventListener('complete', (event) => held.push(() => handler.call(this, event))) },
    })
  })()`)
  await bar.getByRole('button', { name: 'Generate New Story' }).click()
  await expect.poll(() => page.evaluate('window.__held.length')).toBeGreaterThan(0)
  // Still busy until the save ends, so a second story cannot start.
  await expect(bar.getByText('Writing your story…')).toBeVisible()

  await page.evaluate("location.hash = '#/stories'")
  await expect(page.getByRole('heading', { level: 1, name: 'My Stories' })).toBeVisible()
  await page.evaluate('window.__held.splice(0).forEach((release) => release())')
  // The finished story is kept, but the reader stays where they went.
  await page.waitForTimeout(300)
  await expect(page).toHaveURL(/#\/stories$/)
})

test('focus on the topic shows a ring that stands out from the green edge', async ({ page }) => {
  const bar = await openStory(page)
  await bar.getByRole('textbox', { name: 'Topic (optional)' }).focus()
  const field = bar.locator('.new-story-topic')
  await expect(field).toHaveCSS('outline-style', 'solid')
  await expect(field).toHaveCSS('outline-color', 'rgb(255, 255, 255)')
})

test('on New Story, Options opens from the left edge of its button', async ({ page }) => {
  await page.goto('#/new')
  await page.getByRole('button', { name: 'Options' }).click()
  await expect(page.getByRole('dialog', { name: 'Story options' })).toHaveAttribute('data-align', 'start')
})
