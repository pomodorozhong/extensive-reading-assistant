import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'

async function saveWord(page: Page, title: string, word: string) {
  await page.goto('#/stories')
  await page.getByRole('link', { name: new RegExp(title) }).click()
  const button = page.locator('.story-word').getByText(word, { exact: true }).first()
  await button.click()
  await expect(button).toHaveAttribute('aria-pressed', 'true')
}

test('a backup exported in one browser imports into another, and importing twice changes nothing', async ({
  page, browser, baseURL,
}) => {
  await saveWord(page, 'My New Friend', 'puppy')
  await page.goto('#/settings')
  await page.getByRole('textbox', { name: /Gemini API key/i }).fill('AIza-e2e-not-a-real-key')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export backup' }).click()
  const file = await (await download).path()
  expect(file).toBeTruthy()
  const text = await readFile(file, 'utf8')
  expect(text).toContain('"format": "era-backup"')
  expect(text).not.toContain('AIza-e2e-not-a-real-key')

  // A second, empty browser profile, stubbed like the first.
  const other = await browser.newContext({ baseURL, serviceWorkers: 'block' })
  const errors: string[] = []
  await other.route('**/*', (route) =>
    route.request().url().startsWith(new URL(baseURL!).origin) ? route.continue() : route.abort('blockedbyclient'))
  const fresh = await other.newPage()
  fresh.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
  await fresh.goto('#/settings')

  await fresh.getByLabel('Backup file').setInputFiles(file)
  const preview = fresh.getByRole('region', { name: 'Backup to import' })
  await expect(preview).toContainText('1 changed starter story')
  await expect(preview).toContainText('1 word mark added')
  await preview.getByRole('button', { name: 'Import', exact: true }).click()
  await expect(fresh.getByRole('status').getByText(/^Imported\./)).toBeVisible()

  await fresh.getByRole('link', { name: 'Vocabulary', exact: true }).first().click()
  await expect(fresh.getByRole('heading', { level: 3, name: 'puppy' })).toBeVisible()

  await fresh.goto('#/settings')
  await fresh.getByLabel('Backup file').setInputFiles(file)
  await expect(fresh.getByRole('region', { name: 'Backup to import' })).toContainText('would change nothing')
  await other.close()
  expect(errors).toEqual([])
})

test('a file that is not a backup is refused without changing anything', async ({ page }) => {
  await saveWord(page, 'My New Friend', 'puppy')
  await page.goto('#/settings')
  await page.getByLabel('Backup file').setInputFiles({
    name: 'future.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"era-backup","version":99}'),
  })
  await expect(page.getByText(/Nothing was imported\. This backup was made by a newer version/)).toBeVisible()
  await expect(page.getByRole('region', { name: 'Backup to import' })).toHaveCount(0)
})

test('Settings says whether offline reading is ready', async ({ page }) => {
  await page.goto('#/settings')
  // The suite blocks the service worker, so the app is never cached for offline use here.
  await expect(page.getByText('Offline reading is not ready yet.', { exact: false })).toBeVisible()
})
