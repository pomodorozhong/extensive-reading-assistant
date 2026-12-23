import type { Page } from '@playwright/test'
import { expect, test } from './fixtures.ts'

const WORDS = 'the harbor town woke slowly while fishermen mended their nets and children ran along the quiet stone pier'.split(' ')

/** A library as an earlier version saved it, with stories of about 500 words each. */
function legacyLibrary(count: number) {
  const stories = Array.from({ length: count }, (_, i) => ({
    id: `legacy-${i}`,
    title: `Legacy story ${i}`,
    body: Array.from({ length: 25 }, (_, s) => `${WORDS.join(' ')} lantern${s}.`).join(' '),
    level: 'B1',
    createdAt: new Date(Date.UTC(2026, 0, 1) + (count - i) * 60_000).toISOString(),
    wordMarks: { harbor: 'unknown' },
    explanations: { harbor: 'a place where boats shelter' },
  }))
  return { stories, vocabulary: [] }
}

test('moves a large localStorage library to IndexedDB, and word taps stay fast', async ({ page }) => {
  const { stories } = legacyLibrary(400)
  // Seed only once, so a reload shows what the app saved rather than the seed again.
  await page.addInitScript((json) => {
    if (sessionStorage.getItem('seeded')) return
    sessionStorage.setItem('seeded', 'yes')
    localStorage.setItem('era.v1.stories', json)
  }, JSON.stringify(stories))

  await page.goto('#/stories')
  await expect(page.getByRole('link', { name: /Legacy story 0\b/ })).toBeVisible()
  await expect(page.getByRole('link', { name: /Legacy story/ })).toHaveCount(400)
  expect(await page.evaluate(() => localStorage.getItem('era.v1.stories'))).toBeNull()

  await page.getByRole('link', { name: /Legacy story 7\b/ }).click()
  const word = page.locator('.story-word').getByText('fishermen', { exact: true }).first()
  await expect(word).toBeVisible()
  // What a tap writes, recorded in the page: the IndexedDB records it puts and the localStorage keys
  // it sets. A string, because the end-to-end tests are type-checked without the browser's types.
  await page.evaluate(`(() => {
    const writes = window.__writes = { records: [], localStorage: [] }
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value, key) {
      writes.records.push(this.name + ':' + (key ?? value.id ?? value.key))
      return put.apply(this, arguments)
    }
    const setItem = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      writes.localStorage.push(key)
      return setItem.apply(this, arguments)
    }
  })()`)
  // Timed inside the page, from the tap until the word shows as saved, so Playwright's own round
  // trips and a busy CI machine's scheduling between them are not counted.
  const elapsed = (await page.evaluate(`new Promise((resolve) => {
    const button = [...document.querySelectorAll('.story-word')].find((element) => element.textContent === 'fishermen')
    const observer = new MutationObserver(() => {
      if (button.getAttribute('aria-pressed') !== 'true') return
      observer.disconnect()
      resolve(performance.now() - started)
    })
    observer.observe(button, { attributes: true, attributeFilter: ['aria-pressed'] })
    const started = performance.now()
    button.click()
  })`)) as number
  console.log(`word tap on a 400-story library: ${Math.round(elapsed)} ms in the page`)
  await expect(word).toHaveAttribute('aria-pressed', 'true')
  // The tap's meaning is saved with it once its lookup finishes; wait for that write too.
  await expect.poll(() => page.evaluate('window.__writes.records.filter((r) => r.startsWith("stories:")).length')).toBe(2)
  const writes = (await page.evaluate('window.__writes')) as { records: string[]; localStorage: string[] }
  // The check that matters, and it does not depend on the machine's speed: a tap writes only the
  // story it is in (its mark, then its meaning) and the saved word, never the other 399 stories or
  // the library in localStorage.
  expect(writes.records.filter((record) => record.startsWith('stories:'))).toEqual(['stories:legacy-7', 'stories:legacy-7'])
  expect(writes.records.filter((record) => !record.startsWith('stories:') && !record.startsWith('vocabulary:'))).toEqual([])
  expect(writes.localStorage.filter((key) => key === 'era.v1.stories' || key === 'era.v1.vocabulary')).toEqual([])
  // A loose limit as well, for a tap that is slow for another reason, such as rendering the whole
  // library again; typical times are well under a tenth of it.
  expect(elapsed).toBeLessThan(2000)

  await page.reload()
  await expect(page.locator('.story-word').getByText('fishermen', { exact: true }).first()).toHaveAttribute('aria-pressed', 'true')
  await page.goto('#/vocabulary')
  await expect(page.getByRole('heading', { level: 3, name: 'fishermen' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 3, name: 'harbor' })).toBeVisible()
})

test('a new story and a saved word are kept in IndexedDB, not localStorage', async ({ page }) => {
  await page.goto('#/stories')
  await page.getByRole('link', { name: /My New Friend/ }).click()
  const puppy = page.locator('.story-word').getByText('puppy', { exact: true }).first()
  await puppy.click()
  await expect(puppy).toHaveAttribute('aria-pressed', 'true')
  // A string, because the end-to-end tests are type-checked without the browser's types.
  const stored = await page.evaluate(`(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('era')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    const ids = await new Promise((resolve, reject) => {
      const req = db.transaction('stories').objectStore('stories').getAllKeys()
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    db.close()
    return { ids, legacy: localStorage.getItem('era.v1.stories') }
  })()`)
  expect(stored).toEqual({ ids: ['starter-a1'], legacy: null })
})

test('once the library has moved, a broken IndexedDB shows a message instead of an empty library', async ({ page, consoleErrors }) => {
  await page.goto('#/stories')
  await expect(page.getByRole('link', { name: /My New Friend/ })).toBeVisible()
  // After the first start, make IndexedDB fail as Safari sometimes does.
  // A string, because the end-to-end tests are type-checked without the browser's types. On the
  // prototype, because WebKit can hand the page a different indexedDB object than this script saw.
  await page.addInitScript(`IDBFactory.prototype.open = () => {
    throw new DOMException('Connection to Indexed Database server lost.', 'UnknownError')
  }`)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Your library could not be opened' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'My Stories' })).toHaveCount(0)
  // The app logs why it stopped; that error is expected here.
  expect(consoleErrors.splice(0)).toEqual([expect.stringContaining('could not be opened')])
})

test('a story saved by a tab still on the version before the move appears after a reload', async ({ page }) => {
  await page.goto('#/stories')
  await expect(page.getByRole('link', { name: /My New Friend/ })).toBeVisible()
  // What the earlier version writes once the library has moved: a list of its own in localStorage.
  await page.evaluate(`localStorage.setItem('era.v1.stories', JSON.stringify([{
    id: 'from-old-tab', title: 'Written in an old tab', body: 'A boat left the harbor.', level: 'A2',
    createdAt: '2026-12-01T00:00:00.000Z', wordMarks: { boat: 'unknown' }, explanations: {},
  }]))`)
  await page.reload()
  await expect(page.getByRole('link', { name: /Written in an old tab/ })).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('era.v1.stories'))).toBeNull()
  await page.reload()
  await expect(page.getByRole('link', { name: /Written in an old tab/ })).toBeVisible()
})

/**
 * Makes `indexedDB.open` slow, as Safari's sometimes is: the open itself goes ahead
 * (so a first start still creates the database), but its success reaches the app `delayMs` later, or
 * never when `delayMs` is null. Loads are slowed until one open has been answered, or until the test
 * sets `slow-open-done` in sessionStorage; later ones open normally.
 * A string, because the end-to-end tests are type-checked without the browser's types.
 */
function slowIndexedDbOpen(delayMs: number | null) {
  return `(() => {
    if (sessionStorage.getItem('slow-open-done')) return
    // On the prototype: WebKit can hand the page a different indexedDB object than this script saw.
    const open = IDBFactory.prototype.open
    window.__lateOpen = 'pending'
    IDBFactory.prototype.open = function (...args) {
      const request = open.apply(this, args)
      const handlers = {}
      // The delay counts from this call, like the app's own time limit, not from the real answer: that one
      // takes real time, so it can come after the test has already moved its fake clock.
      let answer = null
      let due = false
      const deliver = () => {
        if (!answer || !due) return
        window.__lateOpen = 'delivered'
        sessionStorage.setItem('slow-open-done', 'yes')
        handlers.success?.(answer)
      }
      if (${delayMs} !== null) setTimeout(() => { due = true; deliver() }, ${delayMs})
      request.onsuccess = (event) => { answer = event; deliver() }
      request.onerror = (event) => handlers.error?.(event)
      return {
        get result() { return request.result },
        get error() { return request.error },
        // An upgrade must run inside the open's own transaction, so it is not delayed.
        set onupgradeneeded(handler) { request.onupgradeneeded = handler },
        set onsuccess(handler) { handlers.success = handler },
        set onerror(handler) { handlers.error = handler },
      }
    }
  })()`
}

const MOVED_KEY = 'era.v1.library-in-indexeddb'

/** Fakes the page's timers and stops them, so a test moves time on itself and a slow machine does not. */
async function stopTime(page: Page) {
  const now = Date.now()
  await page.clock.install({ time: now })
  await page.clock.pauseAt(now + 1_000)
}

test('a slow IndexedDB open, under the time limit, still opens the library', async ({ page }) => {
  await page.goto('#/stories')
  await page.getByRole('link', { name: /My New Friend/ }).click()
  const puppy = page.locator('.story-word').getByText('puppy', { exact: true }).first()
  await puppy.click()
  await expect(puppy).toHaveAttribute('aria-pressed', 'true')

  await stopTime(page)
  await page.addInitScript(slowIndexedDbOpen(4_000))
  await page.reload()
  // Nothing renders while the library is opening, neither an empty library nor the error.
  await expect(page.locator('#root')).toBeEmpty()
  await page.clock.runFor(3_000)
  await expect(page.locator('#root')).toBeEmpty()
  await page.clock.runFor(1_100)
  await expect(page.getByRole('heading', { level: 1, name: 'My New Friend' })).toBeVisible()
  await expect(puppy).toHaveAttribute('aria-pressed', 'true')
  expect(await page.evaluate('window.__lateOpen')).toBe('delivered')
})

test('once the library has moved, an IndexedDB open that never finishes shows a message after 5 seconds', async ({ page, consoleErrors }) => {
  await page.goto('#/stories')
  await expect(page.getByRole('link', { name: /My New Friend/ })).toBeVisible()
  expect(await page.evaluate((key) => localStorage.getItem(key), MOVED_KEY)).not.toBeNull()

  await stopTime(page)
  await page.addInitScript(slowIndexedDbOpen(null))
  await page.reload()
  await page.clock.runFor(4_000)
  await expect(page.locator('#root')).toBeEmpty()
  await page.clock.runFor(1_100)
  await expect(page.getByRole('heading', { level: 1, name: 'Your library could not be opened' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'My Stories' })).toHaveCount(0)
  expect(consoleErrors.splice(0)).toEqual([expect.stringContaining('could not be opened')])

  // Reload, the page's own button, opens the library once IndexedDB answers again.
  await page.evaluate(() => sessionStorage.setItem('slow-open-done', 'yes'))
  await page.getByRole('button', { name: 'Reload' }).click()
  await expect(page.getByRole('link', { name: /My New Friend/ })).toBeVisible()
})

test('on a first start, an IndexedDB open that answers too late leaves the library in localStorage', async ({ page }) => {
  await stopTime(page)
  await page.addInitScript(slowIndexedDbOpen(6_000))
  await page.goto('#/stories')
  await page.clock.runFor(4_000)
  await expect(page.locator('#root')).toBeEmpty()
  // Past 5 seconds the app gives up on IndexedDB and starts on localStorage, as before #60.
  await page.clock.runFor(1_100)
  await page.getByRole('link', { name: /My New Friend/ }).click()
  const puppy = page.locator('.story-word').getByText('puppy', { exact: true }).first()
  await puppy.click()
  await expect(puppy).toHaveAttribute('aria-pressed', 'true')
  expect(await page.evaluate(() => localStorage.getItem('era.v1.stories'))).toContain('puppy')

  // The open that answers afterwards is closed: the library is not moved under the running app.
  await page.clock.runFor(1_000)
  await expect.poll(() => page.evaluate('window.__lateOpen')).toBe('delivered')
  const after = await page.evaluate((key) => ({ stories: localStorage.getItem('era.v1.stories'), moved: localStorage.getItem(key) }), MOVED_KEY)
  expect(after.stories).toContain('puppy')
  expect(after.moved).toBeNull()

  // The next start opens IndexedDB normally and moves the library, word mark and all.
  await page.reload()
  await expect(puppy).toHaveAttribute('aria-pressed', 'true')
  expect(await page.evaluate(() => localStorage.getItem('era.v1.stories'))).toBeNull()
  expect(await page.evaluate((key) => localStorage.getItem(key), MOVED_KEY)).not.toBeNull()
})
