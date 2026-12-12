import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'

function storyWord(page: Page, word: string) {
  return page.locator('.story-word').getByText(word, { exact: true }).first()
}

async function setLevel(page: Page, level: string) {
  await page.evaluate((cefrLevel) => {
    const settings = JSON.parse(localStorage.getItem('era.v1.settings') ?? '{}')
    localStorage.setItem('era.v1.settings', JSON.stringify({ ...settings, cefrLevel }))
  }, level)
}

test('definitions follow the Settings level, and saved ones change with it', async ({ page }) => {
  await page.goto('#/stories')
  await setLevel(page, 'A2')
  await page.getByRole('link', { name: /My New Friend/ }).click()
  const vocabulary = page.getByRole('complementary', { name: 'Vocabulary' })
  await storyWord(page, 'boy').click()
  await storyWord(page, 'ears').click()
  await vocabulary.getByRole('switch', { name: 'Show meanings' }).click()
  const boy = vocabulary.getByRole('button', { name: 'Go to boy in the story' })
  await expect(boy).toContainText('A kind of male. More exactly: a youthful male person')
  await expect(vocabulary.getByRole('button', { name: 'Go to ears in the story' })).toContainText('(This uses words above A2.)')

  await setLevel(page, 'C1')
  await page.reload()
  await page.getByRole('complementary', { name: 'Vocabulary' }).getByRole('switch', { name: 'Show meanings' }).click()
  const refreshed = page.getByRole('complementary', { name: 'Vocabulary' }).getByRole('button', { name: 'Go to boy in the story' })
  await expect(refreshed).toContainText('a youthful male person')
  await expect(refreshed).not.toContainText('A kind of male')
  await expect(storyWord(page, 'boy')).toHaveAttribute('aria-pressed', 'true')

  await setLevel(page, 'A2')
  await page.getByRole('link', { name: 'Vocabulary', exact: true }).first().click()
  await expect(page.getByText('A kind of male. More exactly: a youthful male person')).toBeVisible()
})
