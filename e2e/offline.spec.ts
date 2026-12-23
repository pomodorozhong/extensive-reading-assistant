import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'

// The rest of the suite blocks the service worker; these tests need it to cache the app.
test.use({ serviceWorkers: 'allow' })
// Caching the app, its dictionary included, can take a while on a busy machine.
test.describe.configure({ timeout: 60_000 })

function storyWord(page: Page, word: string) {
  return page.locator('.story-word').getByText(word, { exact: true }).first()
}

/** Loads the app once online and waits until its service worker has cached it. */
async function installForOffline(page: Page) {
  await page.goto('#/settings')
  await expect(page.getByText('Offline reading is ready on this device.')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText(/^Offline reading is ready: this device can open the app/)).toBeVisible()
  // The first page is not controlled by the worker, so its requests, such as dictionary shards still
  // loading, go to the network and would fail when the test goes offline. A reader's next visit is
  // controlled from the start; reload to get one.
  await page.reload()
  await expect.poll(() => page.evaluate('navigator.serviceWorker.controller !== null')).toBe(true)
}

test('once cached, the app opens and reads saved stories without a connection', async ({ page, context }) => {
  await installForOffline(page)
  await page.goto('#/stories')
  await page.getByRole('link', { name: /My New Friend/ }).click()
  const vocabulary = page.getByRole('complementary', { name: 'Vocabulary' })
  await storyWord(page, 'puppy').click()
  await vocabulary.getByRole('switch', { name: 'Show meanings' }).click()
  await expect(vocabulary.getByRole('button', { name: 'Go to puppy in the story' })).toContainText('a young dog')

  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'My New Friend' })).toBeVisible()
  await expect(storyWord(page, 'puppy')).toHaveAttribute('aria-pressed', 'true')
  await vocabulary.getByRole('switch', { name: 'Show meanings' }).click()
  await expect(vocabulary.getByRole('button', { name: 'Go to puppy in the story' })).toContainText('a young dog')

  // A word saved offline is looked up in the cached dictionary, and the tap is kept.
  const socks = storyWord(page, 'socks')
  await socks.click()
  await expect(socks).toHaveAttribute('aria-pressed', 'true')
  // The reload emptied the page's memory, so this shard comes from the service worker's cache.
  await expect(vocabulary.getByRole('button', { name: 'Go to socks in the story' })).toContainText('a cloth covering for the foot')

  await page.getByRole('link', { name: 'Vocabulary', exact: true }).first().click()
  await expect(page.getByRole('heading', { level: 3, name: 'puppy' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 3, name: 'socks' })).toBeVisible()
  await page.getByRole('link', { name: 'New Story' }).first().click()
  await expect(page.getByText(/You’re offline\. Saved stories remain available/)).toBeVisible()
})

test('a new tab opened offline still starts the app', async ({ page, context, consoleErrors }) => {
  await installForOffline(page)
  await context.setOffline(true)
  // Check the network really is gone, so the test cannot pass by reaching the server.
  const probe = await page.evaluate(() =>
    fetch(`stories-probe-${Date.now()}.json`, { cache: 'no-store' }).then(() => 'reached', () => 'failed'))
  expect(probe).toBe('failed')
  // The browser logs the failed probe itself (Chromium and WebKit word it differently).
  expect(consoleErrors.splice(0)).toEqual([expect.stringMatching(/ERR_INTERNET_DISCONNECTED|WebKit encountered an internal error/)])
  const tab = await context.newPage()
  await tab.goto('#/stories')
  await expect(tab.getByRole('heading', { name: 'Starter stories' })).toBeVisible()
  await tab.getByRole('link', { name: /My New Pen Pal/ }).click()
  await expect(tab.getByRole('heading', { level: 1, name: 'My New Pen Pal' })).toBeVisible()
  await expect(tab.locator('.story-word').first()).toBeVisible()
})
