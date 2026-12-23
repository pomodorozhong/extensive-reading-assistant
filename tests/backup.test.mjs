import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import {
  BACKUP_VERSION, applyImport, buildBackup, describeBackup, isEmptyImport, parseBackup, planImport,
} from '../src/lib/backup.ts'
import {
  loadProgress, markStoryRead, saveReadingPosition, saveReadingResult, saveVocabularyResult,
} from '../src/lib/progress.ts'
import { STARTER_STORIES } from '../src/lib/starter-stories.ts'
import {
  DEFAULT_SETTINGS, loadLibrary, loadStories, saveLibrary, saveSettings, updateWordExplanation, updateWordMark,
  upsertStory,
} from '../src/lib/storage.ts'

let values

function useStorage(map = new Map()) {
  values = map
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, String(value)),
      removeItem: (key) => values.delete(key),
    },
  })
}

beforeEach(() => useStorage())

function story(id, body, extra = {}) {
  return {
    id, title: `Title ${id}`, body, level: 'A2', createdAt: '2026-11-01T00:00:00.000Z', wordMarks: {}, explanations: {},
    ...extra,
  }
}

function result(extra) {
  return { type: 'vocabulary', source: 'vocabulary', storyId: null, score: 1, total: 2, questions: [], answers: [], ...extra }
}

const empty = { stories: [], vocabulary: [], progress: { read: [], readingResults: {}, vocabularyResults: [] } }
const settings = { ...DEFAULT_SETTINGS, apiKey: 'AIza-secret-key', cefrLevel: 'B1', readingSize: 20, readingFont: 'sans' }

function exported(exportedAt = '2026-12-11T09:00:00.000Z') {
  return JSON.stringify(buildBackup(loadLibrary(), settings, exportedAt))
}

function parsed(text) {
  const outcome = parseBackup(text, DEFAULT_SETTINGS)
  assert.equal(outcome.ok, true, outcome.error)
  return outcome.backup
}

/** A library with a story, a removed story's word, a changed starter, and exam progress. */
async function seedLibrary() {
  upsertStory(story('gone', 'The lantern glowed.', { wordMarks: { lantern: 'unknown' }, explanations: { lantern: 'a lamp' } }))
  // Replacing the story list without it leaves its word in Vocabulary as a removed-story source.
  upsertStory(story('kept', 'The harbor was quiet at dawn.', { wordMarks: { harbor: 'unknown', quiet: 'known' } }))
  const saved = loadStories().filter((item) => item.id !== 'gone')
  await saveLibrary({ ...loadLibrary(), stories: saved })
  updateWordExplanation('kept', 'harbor', 'a place for boats', 'B1', 'n')
  updateWordMark('starter-a1', 'puppy', 'unknown')
  updateWordExplanation('starter-a1', 'puppy', 'a young dog', 'B1', 'n')
  markStoryRead('kept')
  saveReadingResult(result({ type: 'reading', source: 'stories', storyId: 'kept', createdAt: '2026-11-02T00:00:00.000Z' }))
  saveVocabularyResult(result({ createdAt: '2026-11-03T00:00:00.000Z' }))
  saveReadingPosition('starter-a2', 12, '2026-11-04T00:00:00.000Z')
}

test('a backup round-trips stories, marks, definitions, Vocabulary sources, and progress', async () => {
  await seedLibrary()
  const before = loadLibrary()
  assert.ok(before.vocabulary.some((word) => word.key === 'lantern' && word.sources[0].storyId === 'gone'))
  const text = exported()

  useStorage()
  const plan = planImport(loadLibrary(), parsed(text))
  await saveLibrary(plan.library)
  assert.deepEqual(loadLibrary(), before)
  assert.deepEqual(plan.summary, {
    storiesAdded: 1, storiesUpdated: 1, storiesConflicting: 0, marksAdded: 1, marksChanged: 0, definitionsAdded: 1,
    removedSourcesAdded: 1, readAdded: 1, examResultsAdded: 2, examResultsUpdated: 0, positionsAdded: 1,
    positionsUpdated: 0,
  })

  // Importing the same file again changes nothing.
  assert.ok(isEmptyImport(planImport(loadLibrary(), parsed(text)).summary))
})

test('a backup never contains the Gemini key, and importing does not change settings', async () => {
  await seedLibrary()
  const text = exported()
  assert.doesNotMatch(text, /AIza-secret-key/)
  assert.doesNotMatch(text, /apiKey/)
  const backup = parsed(text)
  assert.deepEqual(backup.settings, {
    cefrLevel: 'B1', model: DEFAULT_SETTINGS.model, apiBaseUrl: DEFAULT_SETTINGS.apiBaseUrl, readingSize: 20, readingFont: 'sans',
  })

  useStorage()
  saveSettings({ ...DEFAULT_SETTINGS, cefrLevel: 'C1' })
  const settingsBefore = values.get('era.v1.settings')
  await saveLibrary(applyImport(loadLibrary(), backup))
  assert.equal(values.get('era.v1.settings'), settingsBefore)
})

test('a starter travels as its marks and definitions only, and merges with the bundled text', async () => {
  await seedLibrary()
  const backup = JSON.parse(exported())
  assert.deepEqual(backup.starters, [{
    id: 'starter-a1', wordMarks: { puppy: 'unknown' }, explanations: { puppy: 'a young dog' },
    explanationLevel: 'B1', explanationParts: { puppy: 'n' },
  }])
  assert.ok(backup.stories.every((item) => !item.id.startsWith('starter-')))

  useStorage()
  await saveLibrary(applyImport(loadLibrary(), parsed(JSON.stringify(backup))))
  const starter = loadStories().find((item) => item.id === 'starter-a1')
  assert.equal(starter.body, STARTER_STORIES.find((item) => item.id === 'starter-a1').body)
  assert.equal(starter.wordMarks.puppy, 'unknown')
  // The level and part of speech of its definitions come along, so it is not looked up again (#14).
  assert.equal(starter.explanationLevel, 'B1')
  assert.deepEqual(starter.explanationParts, { puppy: 'n' })
})

test('merged definitions keep the story\'s level only when both sides were looked up for it', () => {
  const merged = (here, there) => {
    const current = { ...empty, stories: [story('s', 'The mill.', here)] }
    const backup = parsed(JSON.stringify(buildBackup({ ...empty, stories: [story('s', 'The mill.', there)] }, settings, '')))
    return planImport(current, backup).library.stories[0]
  }
  const here = { explanations: { the: 'x' }, explanationLevel: 'A2', explanationParts: { the: null } }
  const sameLevel = merged(here, { explanations: { mill: 'a building' }, explanationLevel: 'A1', explanationParts: { mill: 'n' } })
  assert.equal(sameLevel.explanationLevel, 'A2')
  assert.deepEqual(sameLevel.explanationParts, { the: null, mill: 'n' })
  // Definitions from another level leave the story without one, so all are looked up again.
  assert.equal(merged(here, { explanations: { mill: 'a building' }, explanationLevel: 'C1' }).explanationLevel, undefined)
  // A story with no definitions of its own takes the backup's level.
  assert.equal(merged({}, { explanations: { mill: 'a building' }, explanationLevel: 'C1' }).explanationLevel, 'C1')
  // A wrong value in a hand-edited file is left out.
  const odd = parsed(JSON.stringify({ ...JSON.parse(exported()), stories: [story('s', 'The mill.', {
    explanations: { mill: 'a building' }, explanationLevel: 'Z9', explanationParts: { mill: 'verb', the: null },
  })] }))
  assert.equal(odd.stories[0].explanationLevel, undefined)
  assert.deepEqual(odd.stories[0].explanationParts, { the: null })
})

test('importing into a library with some of the same stories keeps what is here and adds what is missing', async () => {
  upsertStory(story('same', 'The river ran past the mill.', {
    wordMarks: { river: 'known', mill: 'unknown' }, explanations: { mill: 'my own note' },
  }))
  upsertStory(story('edited', 'A different text here.', { wordMarks: { text: 'known' } }))
  const current = loadLibrary()

  const backup = parsed(JSON.stringify(buildBackup({
    stories: [
      story('same', 'The river ran past the mill.', {
        wordMarks: { River: 'unknown', ran: 'unknown' }, explanations: { mill: 'their note', river: 'a stream' },
      }),
      story('edited', 'The original text.', { wordMarks: { text: 'unknown', original: 'unknown' }, explanations: { original: 'first' } }),
      story('new', 'A brand new story.', { wordMarks: { brand: 'unknown' } }),
    ],
    vocabulary: [],
    progress: empty.progress,
  }, settings, '2026-12-11T09:00:00.000Z')))

  const { library, summary } = planImport(current, backup)
  assert.deepEqual(summary, {
    storiesAdded: 1, storiesUpdated: 2, storiesConflicting: 1, marksAdded: 2, marksChanged: 1, definitionsAdded: 2,
    removedSourcesAdded: 0, readAdded: 0, examResultsAdded: 0, examResultsUpdated: 0, positionsAdded: 0,
    positionsUpdated: 0,
  })
  const byId = Object.fromEntries(library.stories.map((item) => [item.id, item]))
  assert.deepEqual(library.stories.map((item) => item.id), ['edited', 'same', 'new'])
  // Known here and unknown there ends up unknown; this library's definition stays.
  assert.deepEqual(byId.same.wordMarks, { river: 'unknown', mill: 'unknown', ran: 'unknown' })
  assert.deepEqual(byId.same.explanations, { mill: 'my own note', river: 'a stream' })
  // Different text: the current story stays, gaining only marks and definitions it lacks.
  assert.equal(byId.edited.body, 'A different text here.')
  assert.deepEqual(byId.edited.wordMarks, { text: 'known', original: 'unknown' })
  assert.deepEqual(byId.edited.explanations, { original: 'first' })
  assert.deepEqual(library.vocabulary.map((word) => word.key), ['brand', 'mill', 'original', 'ran', 'river'])
})

test('exam progress merges read stories, the newer result per story, and the latest 30 vocabulary results', async () => {
  const day = (n) => `2026-11-${String(n).padStart(2, '0')}T00:00:00.000Z`
  const mine = {
    read: ['a', 'b'],
    readingResults: {
      a: result({ type: 'reading', storyId: 'a', score: 1, createdAt: day(5) }),
      b: result({ type: 'reading', storyId: 'b', score: 1, createdAt: day(1) }),
    },
    vocabularyResults: Array.from({ length: 20 }, (_, i) => result({ createdAt: day(i + 1) })),
  }
  const theirs = {
    read: ['b', 'c'],
    readingResults: {
      a: result({ type: 'reading', storyId: 'a', score: 2, createdAt: day(2) }),
      b: result({ type: 'reading', storyId: 'b', score: 2, createdAt: day(3) }),
      c: result({ type: 'reading', storyId: 'c', score: 2, createdAt: day(3) }),
    },
    // Days 11–20 repeat results already here; days 21–30 are new, plus an older run on the 1st.
    vocabularyResults: [result({ score: 0, createdAt: day(1) }), ...Array.from({ length: 20 }, (_, i) => result({ createdAt: day(i + 11) }))],
  }
  const backup = parsed(JSON.stringify({ format: 'era-backup', version: 1, progress: theirs }))
  const { library, summary } = planImport({ ...empty, progress: mine }, backup)
  assert.deepEqual(library.progress.read, ['a', 'b', 'c'])
  assert.deepEqual(Object.fromEntries(Object.entries(library.progress.readingResults).map(([id, r]) => [id, r.score])), { a: 1, b: 2, c: 2 })
  assert.equal(library.progress.vocabularyResults.length, 30)
  assert.equal(library.progress.vocabularyResults[0].createdAt, day(1))
  assert.equal(library.progress.vocabularyResults.at(-1).createdAt, day(30))
  assert.equal(summary.readAdded, 1)
  // c from story exams and ten new vocabulary results; the old run on the 1st falls past the cap.
  assert.equal(summary.examResultsAdded, 11)
  // b's newer result replaces the one here; a's older one does not.
  assert.equal(summary.examResultsUpdated, 1)
})

test('reading positions travel in a version 2 backup, and the newer one per story wins', () => {
  const day = (n) => `2026-11-${String(n).padStart(2, '0')}T00:00:00.000Z`
  saveReadingPosition('a', 10, day(5))
  const backup = JSON.parse(exported())
  assert.equal(backup.version, 2)
  assert.deepEqual(backup.progress.positions, { a: { tokenIndex: 10, savedAt: day(5) } })

  const mine = { ...empty.progress, positions: { a: { tokenIndex: 4, savedAt: day(2) }, b: { tokenIndex: 8, savedAt: day(9) } } }
  const theirs = { positions: { a: { tokenIndex: 40, savedAt: day(6) }, b: { tokenIndex: 1, savedAt: day(1) }, c: { tokenIndex: 3, savedAt: day(3) } } }
  const { library, summary } = planImport(
    { ...empty, progress: mine }, parsed(JSON.stringify({ format: 'era-backup', version: 2, progress: theirs })),
  )
  assert.deepEqual(library.progress.positions, {
    a: { tokenIndex: 40, savedAt: day(6) }, b: { tokenIndex: 8, savedAt: day(9) }, c: { tokenIndex: 3, savedAt: day(3) },
  })
  assert.equal(summary.positionsAdded, 1)
  assert.equal(summary.positionsUpdated, 1)
})

test('a version 1 backup, from before reading positions, imports with none', async () => {
  const v1 = {
    format: 'era-backup', version: 1, exportedAt: '2026-12-11T09:00:00.000Z',
    stories: [story('old', 'An old story.')], progress: { read: ['old'], readingResults: {}, vocabularyResults: [] },
  }
  const backup = parsed(JSON.stringify(v1))
  assert.deepEqual(backup.progress.positions, {})
  await saveLibrary(applyImport(loadLibrary(), backup))
  assert.deepEqual(loadProgress(), { read: ['old'], readingResults: {}, vocabularyResults: [], positions: {} })
})

test('an imported story keeps only the fields a story has, leaving out ones of the wrong type', () => {
  const generation = { model: 'm', temperature: 1, minWords: 100, maxWords: 200, systemPrompt: 's', userPrompt: 'u' }
  const text = JSON.stringify({
    format: 'era-backup', version: 1,
    stories: [
      story('good', 'A story.', { topic: 'cats', textType: 'fable', tone: 'cozy', pointOfView: 'first', variedSentences: true, readingMinutes: 5, generation }),
      story('bad', 'Another.', { topic: 3, textType: 123, tone: 'grim', pointOfView: 'second', variedSentences: 'yes', readingMinutes: 7, generation: 'x', extra: '<b>' }),
    ],
  })
  const [good, bad] = parsed(text).stories
  assert.deepEqual(good, story('good', 'A story.', { topic: 'cats', textType: 'fable', tone: 'cozy', pointOfView: 'first', variedSentences: true, readingMinutes: 5, generation }))
  assert.deepEqual(bad, story('bad', 'Another.'))
})

test('rejects malformed and future-version files with a clear message', async () => {
  const cases = [
    ['not json', /not valid JSON/],
    [JSON.stringify({ hello: 'world' }), /not a backup from this app/],
    [JSON.stringify({ format: 'era-backup' }), /no valid version/],
    [JSON.stringify({ format: 'era-backup', version: BACKUP_VERSION + 1 }), /newer version of the app/],
    [JSON.stringify({ format: 'era-backup', version: 1, stories: [{ id: 'x' }] }), /Story 1 has no title/],
    [JSON.stringify({ format: 'era-backup', version: 1, stories: [story('x', 'Hi', { wordMarks: { hi: 'maybe' } })] }), /word marks/],
    [JSON.stringify({ format: 'era-backup', version: 1, vocabulary: [{ key: 'a' }] }), /Vocabulary word 1/],
    [JSON.stringify({ format: 'era-backup', version: 1, progress: { read: [1] } }), /read stories/],
    [JSON.stringify({ format: 'era-backup', version: 2, progress: { positions: { a: { tokenIndex: -1, savedAt: 'x' } } } }), /reading position/],
    [JSON.stringify({ format: 'era-backup', version: 2, progress: { positions: [] } }), /reading position/],
  ]
  for (const [text, message] of cases) {
    const outcome = parseBackup(text, DEFAULT_SETTINGS)
    assert.equal(outcome.ok, false, text)
    assert.match(outcome.error, message)
  }
})

test('a failed write during import leaves the library as it was', async () => {
  await seedLibrary()
  const before = new Map(values)
  const backup = parsed(JSON.stringify(buildBackup({ ...empty, stories: [story('new', 'A new story.')] }, settings, '')))
  const next = applyImport(loadLibrary(), backup)
  const setItem = localStorage.setItem
  localStorage.setItem = (key, value) => {
    if (key === 'era.v1.stories') throw new Error('QuotaExceededError')
    setItem(key, value)
  }
  await assert.rejects(saveLibrary(next), /Quota/)
  assert.deepEqual(values, before)
  assert.deepEqual(loadProgress(), loadLibrary().progress)
})

test('describes what a backup holds', async () => {
  await seedLibrary()
  assert.deepEqual(describeBackup(parsed(exported())), {
    exportedAt: '2026-12-11T09:00:00.000Z', stories: 1, starters: 1, savedWords: 3, definitions: 2, readStories: 1, examResults: 2,
  })
})
