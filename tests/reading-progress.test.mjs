import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import {
  PROGRESS_KEY, finishStory, loadProgress, markStoryRead, readingStatus, saveReadingPosition, storyToContinue,
} from '../src/lib/progress.ts'

let values

beforeEach(() => {
  values = new Map()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, String(value)),
      removeItem: (key) => values.delete(key),
    },
  })
})

const day = (n) => `2026-12-${String(n).padStart(2, '0')}T00:00:00.000Z`

test('progress saved before #57 loads with no positions, so its stories are not started', () => {
  values.set(PROGRESS_KEY, JSON.stringify({ read: ['done'], readingResults: {}, vocabularyResults: [] }))
  const progress = loadProgress()
  assert.deepEqual(progress.positions, {})
  assert.equal(readingStatus(progress, 'other'), 'not-started')
  // A story read before #57, by taking its exam, counts as finished.
  assert.equal(readingStatus(progress, 'done'), 'finished')
  assert.equal(readingStatus(loadProgress(), 'anything'), 'not-started')
})

test('malformed positions are left out', () => {
  values.set(PROGRESS_KEY, JSON.stringify({
    positions: { good: { tokenIndex: 4, savedAt: day(1) }, negative: { tokenIndex: -2, savedAt: day(1) },
      fraction: { tokenIndex: 1.5, savedAt: day(1) }, noDate: { tokenIndex: 3 }, text: 'x' },
  }))
  assert.deepEqual(loadProgress().positions, { good: { tokenIndex: 4, savedAt: day(1) } })
  values.set(PROGRESS_KEY, JSON.stringify({ positions: [1, 2] }))
  assert.deepEqual(loadProgress().positions, {})
})

test('a saved position puts a story in progress, and finishing clears it', () => {
  saveReadingPosition('s', 120, day(2))
  assert.equal(readingStatus(loadProgress(), 's'), 'in-progress')
  assert.deepEqual(loadProgress().positions.s, { tokenIndex: 120, savedAt: day(2) })

  saveReadingPosition('t', 5, day(3))
  finishStory('s')
  const progress = loadProgress()
  assert.equal(readingStatus(progress, 's'), 'finished')
  assert.deepEqual(progress.read, ['s'])
  assert.deepEqual(Object.keys(progress.positions), ['t'])
  // Finishing twice keeps one entry.
  finishStory('s')
  assert.deepEqual(loadProgress().read, ['s'])
})

test('Continue reading picks the unfinished story read most recently among those shown', () => {
  const stories = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
  assert.equal(storyToContinue(loadProgress(), stories), undefined)
  saveReadingPosition('a', 1, day(1))
  saveReadingPosition('b', 1, day(4))
  saveReadingPosition('gone', 1, day(9))
  saveReadingPosition('c', 1, day(3))
  assert.equal(storyToContinue(loadProgress(), stories)?.id, 'b')
  // A story finished by taking its exam keeps its position but is not offered.
  markStoryRead('b')
  assert.equal(storyToContinue(loadProgress(), stories)?.id, 'c')
  finishStory('c')
  assert.equal(storyToContinue(loadProgress(), stories)?.id, 'a')
})
