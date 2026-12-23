import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'

const SENTENCE = 'the harbor town woke slowly while fishermen mended their nets and children ran along the quiet stone pier'

/** A story long enough to scroll, with one marker word per paragraph: marka, markb, and so on. */
const LONG_STORY = {
  id: 'long-story',
  title: 'The Long Harbor Day',
  body: Array.from({ length: 26 }, (_, i) => `Mark${String.fromCharCode(97 + i)}. ${SENTENCE}. ${SENTENCE}.`).join('\n\n'),
  level: 'B1',
  createdAt: '2026-12-01T00:00:00.000Z',
  wordMarks: { fishermen: 'unknown' },
  explanations: {},
}

function marker(page: Page, letter: string) {
  return page.locator('.story-word').getByText(`Mark${letter}`, { exact: true })
}

/** The marker's top, measured from the bottom of the sticky header. */
async function belowHeader(page: Page, letter: string): Promise<number> {
  const word = await marker(page, letter).boundingBox()
  const header = await page.locator('.app-header').boundingBox()
  return word!.y - (header!.y + header!.height)
}

async function expectNearTop(page: Page, letter: string) {
  await expect.poll(() => belowHeader(page, letter)).toBeGreaterThanOrEqual(0)
  expect(await belowHeader(page, letter)).toBeLessThan(80)
}

function savedPosition(page: Page): Promise<{ tokenIndex: number; savedAt: string } | null> {
  return page.evaluate(`JSON.parse(localStorage.getItem('era.v1.progress') ?? '{}').positions?.['${LONG_STORY.id}'] ?? null`)
}

test.beforeEach(async ({ page }) => {
  // Seed once, as an earlier version saved it, so a reload shows what the app saved since.
  await page.addInitScript((json) => {
    if (sessionStorage.getItem('seeded')) return
    sessionStorage.setItem('seeded', 'yes')
    localStorage.setItem('era.v1.stories', json)
  }, JSON.stringify([LONG_STORY]))
})

test('resumes a story where the reader stopped, after a reload, a resize, and from Continue reading', async ({ page }) => {
  await page.goto('#/stories')
  const card = page.getByRole('link', { name: /The Long Harbor Day/ })
  await expect(card.getByText('Not started', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: /Continue reading/ })).toHaveCount(0)
  await card.click()
  // The card's title is a level-1 heading too, so wait for the story's own words, not the heading,
  // before measuring: the hash changes a moment before Story View renders.
  await expect(marker(page, 'm')).toBeAttached()
  await expect(page.getByRole('heading', { level: 1, name: LONG_STORY.title })).toBeVisible()

  // Scroll so the 13th paragraph starts the screen, then wait for the position to be saved.
  // A string, because the end-to-end tests are type-checked without the browser's types.
  await page.evaluate(`(() => {
    const word = [...document.querySelectorAll('.story-word')].find((element) => element.textContent === 'Markm')
    const header = document.querySelector('.app-header').getBoundingClientRect().bottom
    window.scrollTo(0, window.scrollY + word.getBoundingClientRect().top - header)
  })()`)
  await expect.poll(async () => (await savedPosition(page))?.tokenIndex ?? 0).toBeGreaterThan(0)

  await page.reload()
  await expectNearTop(page, 'm')

  // A narrower window rewraps the lines; the same text stays at the top.
  await page.setViewportSize({ width: 700, height: 800 })
  await expectNearTop(page, 'm')

  await page.goto('#/new')
  await page.getByRole('link', { name: /Continue reading.*The Long Harbor Day/ }).click()
  await expectNearTop(page, 'm')

  await page.goto('#/stories')
  await expect(page.getByRole('link', { name: /The Long Harbor Day/ }).getByText('In progress', { exact: true })).toBeVisible()
})

test('resumes at the right place when the story font arrives late', async ({ page }) => {
  // At this width the lines break in other places in the fallback font, so a late swap would move the text.
  await page.setViewportSize({ width: 600, height: 800 })
  await page.goto(`#/stories/${LONG_STORY.id}`)
  await expect(marker(page, 'm')).toBeAttached()
  await page.evaluate(`(() => {
    const word = [...document.querySelectorAll('.story-word')].find((element) => element.textContent === 'Markv')
    const header = document.querySelector('.app-header').getBoundingClientRect().bottom
    window.scrollTo(0, window.scrollY + word.getBoundingClientRect().top - header)
  })()`)
  await expect.poll(async () => (await savedPosition(page))?.tokenIndex ?? 0).toBeGreaterThan(0)

  // The fonts take a moment, as on a slow connection; the text must not move once the story shows.
  await page.route('**/*.woff2', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 400))
    await route.continue()
  })
  await page.reload()
  await expect(marker(page, 'v')).toBeAttached()
  await page.evaluate('document.fonts.ready.then(() => new Promise((done) => setTimeout(done, 300)))')
  expect(await page.evaluate(`document.fonts.check('18px Literata')`)).toBe(true)
  await expectNearTop(page, 'v')
})

test('Finished reading marks the story finished and offers the next steps', async ({ page }) => {
  await page.goto(`#/stories/${LONG_STORY.id}`)
  await page.getByRole('button', { name: 'Finished reading' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'You finished this story' })).toBeFocused()
  await expect(page.getByRole('link', { name: 'Review in Vocabulary' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Finished reading' })).toHaveCount(0)
  expect(await savedPosition(page)).toBeNull()

  await page.goto('#/stories')
  await expect(page.getByRole('link', { name: /The Long Harbor Day/ }).getByText('Finished', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: /Continue reading/ })).toHaveCount(0)

  await page.goto(`#/stories/${LONG_STORY.id}`)
  await page.getByRole('link', { name: 'Start a new story' }).click()
  await expect(page).toHaveURL(/#\/new$/)
})

test('a Vocabulary link wins over the saved position, keeps it, and leads back to Vocabulary', async ({ page }) => {
  await page.goto(`#/stories/${LONG_STORY.id}`)
  await marker(page, 'x').scrollIntoViewIfNeeded()
  await expect.poll(async () => (await savedPosition(page))?.tokenIndex ?? 0).toBeGreaterThan(0)

  // Closing the story saves a position still waiting to be saved, as after a late layout shift on a
  // slow machine, so the saved position is read only once Vocabulary has replaced the story.
  await page.goto('#/vocabulary')
  await expect(page.getByRole('heading', { level: 1, name: 'Vocabulary' })).toBeVisible()
  const saved = await savedPosition(page)
  await page.getByRole('link', { name: 'Find fishermen in The Long Harbor Day' }).first().click()
  // The link goes to the first fishermen, in the first paragraph, not to the saved place.
  await expect(page.locator('.story-word:focus')).toHaveText('fishermen')
  await expect(page.locator('.story-word:focus')).toBeInViewport()
  await expect(marker(page, 'x')).not.toBeInViewport()
  const scrolledFrom = await page.evaluate('window.scrollY')
  await page.mouse.wheel(0, 300)
  await expect.poll(() => page.evaluate('window.scrollY')).toBeGreaterThan(scrolledFrom as number)

  // Leaving would save a waiting position, so once back in Vocabulary the saved one must be unchanged.
  await page.getByRole('link', { name: 'Back to Vocabulary' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Vocabulary' })).toBeVisible()
  expect(await savedPosition(page)).toEqual(saved)
})
