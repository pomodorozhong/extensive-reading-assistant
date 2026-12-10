import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '../src/lib/storage.ts'
import { DEFAULT_READING_SIZE, MAX_READING_SIZE, MIN_READING_SIZE, normalizeReadingSize } from '../src/lib/reading-type.ts'

beforeEach(() => {
  const values = new Map()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, String(value)),
      removeItem: (key) => values.delete(key),
    },
  })
})

test('new and older settings get the default text size and serif font', () => {
  assert.equal(loadSettings().readingSize, DEFAULT_READING_SIZE)
  assert.equal(loadSettings().readingFont, 'serif')
  localStorage.setItem('era.v1.settings', JSON.stringify({ cefrLevel: 'B1' }))
  assert.equal(loadSettings().readingSize, DEFAULT_READING_SIZE)
  assert.equal(loadSettings().readingFont, 'serif')
})

test('a chosen text size and font are kept', () => {
  saveSettings({ ...DEFAULT_SETTINGS, readingSize: 22, readingFont: 'mono' })
  assert.equal(loadSettings().readingSize, 22)
  assert.equal(loadSettings().readingFont, 'mono')
})

test('stored sizes outside the range are clamped, and unknown values fall back', () => {
  for (const [stored, expected] of [
    [99, MAX_READING_SIZE],
    [3, MIN_READING_SIZE],
    [19.6, 20],
    ['20', DEFAULT_READING_SIZE],
    [null, DEFAULT_READING_SIZE],
  ]) {
    localStorage.setItem('era.v1.settings', JSON.stringify({ readingSize: stored }))
    assert.equal(loadSettings().readingSize, expected, `stored ${JSON.stringify(stored)}`)
  }
  assert.equal(normalizeReadingSize(Number.NaN), DEFAULT_READING_SIZE)
  localStorage.setItem('era.v1.settings', JSON.stringify({ readingFont: 'comic' }))
  assert.equal(loadSettings().readingFont, 'serif')
})
