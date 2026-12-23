import type { Locator, Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'

async function openStarter(page: Page, title: string) {
  await page.goto('#/stories')
  await page.getByRole('link', { name: new RegExp(title) }).click()
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
}

// The first button for a word in the story text (Story View renders each word as a button).
function storyWord(page: Page, word: string) {
  return page.locator('.story-word').getByText(word, { exact: true }).first()
}

function fontSize(locator: Locator): Promise<string> {
  return locator.evaluate((element) => element.ownerDocument.defaultView!.getComputedStyle(element).fontSize)
}

test('opens a starter story without a Gemini key', async ({ page }) => {
  await page.goto('')
  await expect(page).toHaveURL(/#\/new$/)
  await page.getByRole('link', { name: 'My Stories' }).first().click()
  await expect(page.getByRole('heading', { name: 'Starter stories' })).toBeVisible()
  for (const title of ['My New Friend', 'My New Pen Pal']) {
    await expect(page.getByRole('link', { name: new RegExp(title) })).toBeVisible()
  }

  await page.getByRole('link', { name: /My New Friend/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'My New Friend' })).toBeVisible()
  await expect(page.locator('.story-word').first()).toBeVisible()
})

test('on a phone, punctuation stays on the line of the word it touches', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 })
  await openStarter(page, 'My New Friend')
  // A string, because the end-to-end tests are type-checked without the browser's types.
  const strays = await page.evaluate(`(() => {
    const strays = []
    for (const word of document.querySelectorAll('.story-word')) {
      const next = document.createTreeWalker(document.querySelector('.story-body'), NodeFilter.SHOW_TEXT)
      next.currentNode = word.lastChild
      const text = next.nextNode()
      if (!text || !/^[.,!?]/.test(text.data)) continue
      const range = document.createRange()
      range.setStart(text, 0)
      range.setEnd(text, 1)
      const mark = range.getBoundingClientRect()
      const box = word.getBoundingClientRect()
      if (mark.top > box.bottom || mark.left < box.left) strays.push(word.textContent + text.data[0])
    }
    return strays
  })()`)
  expect(strays).toEqual([])
})

test('saves a word, shows its meaning, and keeps it after a reload', async ({ page }) => {
  await openStarter(page, 'My New Friend')
  const vocabulary = page.getByRole('complementary', { name: 'Vocabulary' })
  await expect(vocabulary.getByText('Tap a word in the story to save it.')).toBeVisible()

  const puppy = storyWord(page, 'puppy')
  await puppy.click()
  await expect(puppy).toHaveAttribute('aria-pressed', 'true')
  await expect(vocabulary.getByText('1 word saved · meanings hidden')).toBeVisible()

  await vocabulary.getByRole('switch', { name: 'Show meanings' }).click()
  const row = vocabulary.getByRole('button', { name: 'Go to puppy in the story' })
  await expect(row).toContainText('a young dog')

  await page.reload()
  await expect(storyWord(page, 'puppy')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('complementary', { name: 'Vocabulary' }).getByText(/1 word saved/)).toBeVisible()
})

test('a saved word appears in Vocabulary with its meaning and source', async ({ page }) => {
  await openStarter(page, 'My New Friend')
  const vocabulary = page.getByRole('complementary', { name: 'Vocabulary' })
  await storyWord(page, 'puppy').click()
  await vocabulary.getByRole('switch', { name: 'Show meanings' }).click()
  // The meaning is saved with the word once its lookup finishes.
  await expect(vocabulary.getByRole('button', { name: 'Go to puppy in the story' })).toContainText('a young dog')

  await page.getByRole('link', { name: 'Vocabulary', exact: true }).first().click()
  await expect(page.getByRole('heading', { level: 1, name: 'Vocabulary' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 3, name: 'puppy' })).toBeVisible()
  await expect(page.getByText('a young dog')).toBeVisible()

  await page.getByRole('link', { name: 'Find puppy in My New Friend' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'My New Friend' })).toBeVisible()
  await expect(page.locator('.story-word:focus')).toHaveText('puppy')
})

test('takes the exam after a story and sees the score', async ({ page }) => {
  await openStarter(page, 'My New Friend')
  await page.getByRole('button', { name: 'Take an exam' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Words from this story' })).toBeVisible()

  const progress = page.getByText(/^Question 1 of \d+$/)
  await expect(progress).toBeVisible()
  const total = Number((await progress.textContent())!.match(/of (\d+)/)![1])
  expect(total).toBeGreaterThan(0)

  for (let question = 1; question <= total; question++) {
    await expect(page.getByText(`Question ${question} of ${total}`)).toBeVisible()
    await page.getByRole('radio').first().click()
    await page.getByRole('button', { name: question === total ? 'See results' : 'Next' }).click()
  }

  await expect(page.getByRole('heading', { level: 1, name: new RegExp(`^\\d+ of ${total} correct$`) })).toBeVisible()

  await page.getByRole('link', { name: 'My Stories' }).last().click()
  const card = page.getByRole('link', { name: /My New Friend/ })
  await expect(card.getByText('Finished', { exact: true })).toBeVisible()
  await expect(card.getByText(new RegExp(`^Exam \\d+/${total}$`))).toBeVisible()
})

test('settings persist across a reload', async ({ page }) => {
  await page.goto('#/settings')
  const level = page.getByRole('radiogroup', { name: 'Vocabulary level' })
  await level.getByRole('radio', { name: 'B2' }).click()
  const report = page.getByRole('switch', { name: 'Show approximate vocabulary difficulty' })
  await report.click()
  await expect(report).toBeChecked()

  await page.reload()
  await expect(page.getByRole('radiogroup', { name: 'Vocabulary level' }).getByRole('radio', { name: 'B2' })).toBeChecked()
  await expect(page.getByRole('switch', { name: 'Show approximate vocabulary difficulty' })).toBeChecked()

  // Story View's text size is kept in Settings too.
  await openStarter(page, 'My New Friend')
  const text = page.locator('.story-word').first()
  const before = await fontSize(text)
  await page.getByRole('button', { name: 'Larger text' }).click()
  await expect.poll(() => fontSize(text)).not.toBe(before)
  const after = await fontSize(text)
  await page.reload()
  await expect.poll(() => fontSize(page.locator('.story-word').first())).toBe(after)
})
