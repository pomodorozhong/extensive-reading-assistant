import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { IDBDatabase, IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import { buildBackup, parseBackup, planImport } from '../src/lib/backup.ts'
import { LibraryUnavailableError, openIndexedDbStore } from '../src/lib/indexeddb-store.ts'
import { localStorageStore } from '../src/lib/library-store.ts'
import {
  DEFAULT_SETTINGS, loadLibrary, loadStories, loadVocabulary, mergeOldTabSaves, saveLibrary, setLibraryStore, subscribeSaveErrors,
  updateWordExplanation, updateWordMark, upsertStory,
} from '../src/lib/storage.ts'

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
  // Each test gets an empty database.
  globalThis.indexedDB = new IDBFactory()
  setLibraryStore(localStorageStore)
})

afterEach(() => setLibraryStore(localStorageStore))

function story(id, body, extra = {}) {
  return {
    id, title: `Title ${id}`, body, level: 'A2', createdAt: '2026-11-01T00:00:00.000Z', wordMarks: {}, explanations: {},
    ...extra,
  }
}

/** Open the IndexedDB library, as the app does at startup, and use it from now on. */
async function open() {
  const store = await openIndexedDbStore()
  assert.ok(store, 'IndexedDB opened')
  setLibraryStore(store)
  return store
}

/** A library saved by an earlier version: stories and Vocabulary in localStorage. */
async function seedLegacy() {
  await upsertStory(story('gone', 'The lantern glowed.', { wordMarks: { lantern: 'unknown' } }))
  await upsertStory(story('older', 'The harbor was quiet.', { wordMarks: { harbor: 'unknown' }, explanations: { harbor: 'a port' } }))
  await upsertStory(story('newer', 'A cat sat.', { wordMarks: { cat: 'unknown' } }))
  await saveLibrary({ ...loadLibrary(), stories: loadStories().filter((item) => item.id !== 'gone') })
  await updateWordMark('starter-a1', 'puppy', 'unknown')
  return { stories: loadStories(), vocabulary: loadVocabulary() }
}

test('moves an existing localStorage library into IndexedDB once, then removes the old entries', async () => {
  const before = await seedLegacy()
  assert.ok(before.vocabulary.some((word) => word.key === 'lantern'), 'a removed story’s word is in Vocabulary')
  values.set('era.v1.settings', '{"cefrLevel":"B1"}')

  await open()
  assert.deepEqual(loadStories(), before.stories)
  assert.deepEqual(loadVocabulary(), before.vocabulary)
  assert.equal(values.get('era.v1.stories'), undefined)
  assert.equal(values.get('era.v1.vocabulary'), undefined)
  assert.equal(values.get('era.v1.settings'), '{"cefrLevel":"B1"}', 'settings stay in localStorage')

  // A later start reads IndexedDB, not what reappears in localStorage, until it is merged in.
  values.set('era.v1.stories', JSON.stringify([story('stray', 'Stray.')]))
  await open()
  assert.deepEqual(loadStories(), before.stories)
})

test('saves from a tab still on the version before the move are merged in on the next start', async () => {
  await seedLegacy()
  await open()
  const before = loadStories()
  // What such a tab writes after the move: it finds no stories in localStorage, so each save starts
  // a new list there, with a generated story and a starter it marked a word in.
  const starter = before.find((item) => item.id === 'starter-a1')
  values.set('era.v1.stories', JSON.stringify([
    story('from-old-tab', 'A boat left the harbor.', { wordMarks: { boat: 'unknown' }, explanations: { boat: 'a small ship' } }),
    { ...starter, wordMarks: { ...starter.wordMarks, puppy: 'known', ball: 'unknown' } },
  ]))
  values.set('era.v1.vocabulary', '[]')

  await open()
  assert.equal(values.get('era.v1.stories') !== undefined, true, 'opening alone does not remove them')
  await mergeOldTabSaves()
  const after = loadStories()
  assert.deepEqual(after.map((item) => item.id), ['newer', 'older', 'from-old-tab', 'starter-a1'], 'new stories go after the reader’s stories, before saved starters, as an import adds them')
  assert.deepEqual(after.find((item) => item.id === 'starter-a1').wordMarks, { puppy: 'unknown', ball: 'unknown' }, 'a word saved on either side stays saved')
  assert.equal(after.find((item) => item.id === 'from-old-tab').explanations.boat, 'a small ship')
  assert.ok(loadVocabulary().some((word) => word.key === 'boat'))
  assert.equal(values.get('era.v1.stories'), undefined)
  assert.equal(values.get('era.v1.vocabulary'), undefined)

  await open()
  assert.deepEqual(loadStories(), after, 'and they are kept after a restart')
})

test('old-tab saves stay in localStorage when merging them cannot be saved', async () => {
  await open()
  values.set('era.v1.stories', JSON.stringify([story('from-old-tab', 'A boat left the harbor.')]))
  await open()
  const put = IDBObjectStore.prototype.put
  IDBObjectStore.prototype.put = function () {
    throw new DOMException('Quota exceeded', 'QuotaExceededError')
  }
  try {
    await assert.rejects(mergeOldTabSaves(), /Quota/)
  } finally {
    IDBObjectStore.prototype.put = put
  }
  assert.ok(values.get('era.v1.stories'), 'kept for the next start')
  await mergeOldTabSaves()
  assert.deepEqual(loadStories().map((item) => item.id), ['from-old-tab'])
  assert.equal(values.get('era.v1.stories'), undefined)
})

test('an old-tab save made while the merge is saved is kept for the next start', async () => {
  await open()
  values.set('era.v1.stories', JSON.stringify([story('from-old-tab', 'A boat left the harbor.')]))
  const store = await open()
  const later = JSON.stringify([story('from-old-tab', 'A boat left the harbor.', { wordMarks: { boat: 'unknown' } })])
  const write = store.write
  store.write = function (next) {
    // The old tab marks a word while the merge is being saved.
    values.set('era.v1.stories', later)
    return write.call(this, next)
  }
  try {
    await mergeOldTabSaves()
  } finally {
    store.write = write
  }
  assert.equal(values.get('era.v1.stories'), later, 'the newer save is not removed')
  await mergeOldTabSaves()
  assert.deepEqual(loadStories().find((item) => item.id === 'from-old-tab').wordMarks, { boat: 'unknown' })
  assert.equal(values.get('era.v1.stories'), undefined)
})

test('without the IndexedDB library, merging old-tab saves does nothing', async () => {
  await upsertStory(story('only', 'A quiet harbor.'))
  const stored = values.get('era.v1.stories')
  await mergeOldTabSaves()
  assert.equal(values.get('era.v1.stories'), stored)
})

test('a localStorage too full for the marker still finishes the move', async () => {
  const before = await seedLegacy()
  // Full: any write that would store more than is stored now is refused, as a browser at its quota does.
  const size = () => [...values].reduce((total, [key, value]) => total + key.length + value.length, 0)
  const full = size()
  const setItem = localStorage.setItem
  localStorage.setItem = (key, value) => {
    if (size() - (values.get(key)?.length ?? 0) + String(value).length + key.length > full) {
      throw new DOMException('Quota exceeded', 'QuotaExceededError')
    }
    setItem(key, value)
  }
  await open()
  assert.equal(values.get('era.v1.stories'), undefined)
  assert.equal(values.get('era.v1.vocabulary'), undefined)
  assert.equal(values.get('era.v1.library-in-indexeddb'), 'yes')
  assert.deepEqual(loadStories(), before.stories)
})

test('a library moved without its marker has the old entries cleared and the marker set on the next start', async () => {
  const before = await seedLegacy()
  const legacy = { stories: values.get('era.v1.stories'), vocabulary: values.get('era.v1.vocabulary') }
  await open()
  // As an earlier version left it when localStorage was too full for the marker.
  values.delete('era.v1.library-in-indexeddb')
  values.set('era.v1.stories', legacy.stories)
  values.set('era.v1.vocabulary', legacy.vocabulary)
  await updateWordMark('newer', 'sat', 'unknown')
  await open()
  assert.equal(values.get('era.v1.stories'), undefined)
  assert.equal(values.get('era.v1.vocabulary'), undefined)
  assert.equal(values.get('era.v1.library-in-indexeddb'), 'yes')
  assert.equal(loadStories().find((item) => item.id === 'newer').wordMarks.sat, 'unknown', 'the stale copy is not read')
  assert.equal(loadStories().length, before.stories.length)
})

test('a new reader starts with an empty library in IndexedDB', async () => {
  await open()
  assert.deepEqual(loadStories(), [])
  await upsertStory(story('first', 'Hello there.'))
  await open()
  assert.deepEqual(loadStories().map((item) => item.id), ['first'])
})

test('keeps the localStorage library when IndexedDB cannot open', async () => {
  await seedLegacy()
  const stored = values.get('era.v1.stories')
  globalThis.indexedDB = { open: () => { throw new Error('blocked') } }
  const warn = console.warn
  console.warn = () => {}
  try {
    assert.equal(await openIndexedDbStore(), null)
  } finally {
    console.warn = warn
  }
  assert.equal(values.get('era.v1.stories'), stored)
})

test('two tabs starting together move the library once and lose no save', async () => {
  const before = await seedLegacy()
  const [first, second] = await Promise.all([openIndexedDbStore(), openIndexedDbStore()])
  assert.deepEqual(first.readStories(), second.readStories())
  setLibraryStore(first)
  assert.deepEqual(loadStories(), before.stories)
  await updateWordMark('newer', 'sat', 'unknown')
  // A third tab starting now must not copy the old localStorage library over the save.
  await open()
  assert.equal(loadStories().find((item) => item.id === 'newer').wordMarks.sat, 'unknown')
})

test('after the move, a failure to open IndexedDB stops the app instead of starting it empty', async () => {
  await seedLegacy()
  await open()
  globalThis.indexedDB = { open: () => { throw new Error('blocked') } }
  await assert.rejects(openIndexedDbStore(), LibraryUnavailableError)
  delete globalThis.indexedDB
  await assert.rejects(openIndexedDbStore(), LibraryUnavailableError)
})

test('an open that never finishes gives up after the timeout', async () => {
  await seedLegacy()
  const stored = values.get('era.v1.stories')
  const pending = {}
  globalThis.indexedDB = { open: () => pending }
  const warn = console.warn
  console.warn = () => {}
  try {
    assert.equal(await openIndexedDbStore({ timeoutMs: 20 }), null)
    // Finishing late closes the database and moves nothing.
    let closed = false
    pending.result = { close: () => { closed = true } }
    pending.onsuccess()
    assert.ok(closed)
  } finally {
    console.warn = warn
  }
  assert.equal(values.get('era.v1.stories'), stored)

  // After the move, the same hang stops the app.
  globalThis.indexedDB = new IDBFactory()
  await open()
  globalThis.indexedDB = { open: () => ({}) }
  await assert.rejects(openIndexedDbStore({ timeoutMs: 20 }), LibraryUnavailableError)
})

test('a word tap writes only the story and words it changed, and survives a restart', async () => {
  for (let i = 0; i < 300; i++) {
    await upsertStory(story(`s${i}`, `Story ${i} has a lighthouse, a harbor, and word${i}.`, { wordMarks: { harbor: 'unknown' } }))
  }
  await open()

  const puts = []
  const put = IDBObjectStore.prototype.put
  IDBObjectStore.prototype.put = function (value, key) {
    puts.push(`${this.name}:${value.id ?? value.key ?? key}`)
    return put.call(this, value, key)
  }
  try {
    const started = performance.now()
    await updateWordMark('s42', 'lighthouse', 'unknown')
    await updateWordExplanation('s42', 'lighthouse', 'a tower with a light')
    console.log(`two saves on a 300-story library took ${Math.round(performance.now() - started)} ms`)
  } finally {
    IDBObjectStore.prototype.put = put
  }
  // Each save puts the story and the one word whose sources changed; harbor's 300 sources stay as stored.
  assert.deepEqual(puts, ['stories:s42', 'vocabulary:lighthouse', 'stories:s42', 'vocabulary:lighthouse'])

  const expected = loadStories()
  await open()
  assert.deepEqual(loadStories(), expected)
  assert.equal(loadVocabulary().find((word) => word.key === 'lighthouse').sources[0].definition, 'a tower with a light')
  assert.equal(loadStories()[0].id, 's299', 'story order is kept')
})

test('a refused save is reported, and nothing from it is kept', async () => {
  await upsertStory(story('only', 'A quiet harbor.'))
  await open()
  const errors = []
  const unsubscribe = subscribeSaveErrors((error) => errors.push(error))
  const put = IDBObjectStore.prototype.put
  IDBObjectStore.prototype.put = function (value, key) {
    if (this.name === 'vocabulary') throw new DOMException('Quota exceeded', 'QuotaExceededError')
    return put.call(this, value, key)
  }
  try {
    updateWordMark('only', 'harbor', 'unknown')
    await new Promise((resolve) => setTimeout(resolve, 20))
  } finally {
    IDBObjectStore.prototype.put = put
    unsubscribe()
  }
  assert.equal(errors.length, 1)
  assert.match(String(errors[0]), /Quota/)
  assert.deepEqual(loadStories()[0].wordMarks, {})
  await open()
  assert.deepEqual(loadStories()[0].wordMarks, {}, 'the story put in the same save was not committed')
})

test('a backup made before the move imports into the IndexedDB library', async () => {
  const before = await seedLegacy()
  const backup = JSON.stringify(buildBackup(loadLibrary(), DEFAULT_SETTINGS, '2026-12-11T00:00:00.000Z'))

  values.clear()
  await open()
  const parsed = parseBackup(backup, DEFAULT_SETTINGS)
  assert.ok(parsed.ok)
  await saveLibrary(planImport(loadLibrary(), parsed.backup).library)
  await open()
  assert.deepEqual(loadStories(), before.stories)
  assert.deepEqual(loadVocabulary(), before.vocabulary)
})

test('another tab’s save reaches this one', async () => {
  await open()
  const other = await openIndexedDbStore()
  await upsertStory(story('shared', 'From the first tab.'))
  for (let tries = 0; tries < 50 && !other.readStories().length; tries++) {
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  assert.deepEqual(other.readStories().map((item) => item.id), ['shared'])
})

test('a save made while another tab’s save is being read again is kept', async () => {
  await upsertStory(story('mine', 'A quiet harbor.'))
  const store = await open()
  const other = await openIndexedDbStore()
  await other.write({ stories: [story('theirs', 'From the other tab.'), ...other.readStories()] })
  // The reload's read starts first, so it cannot see the word saved just after it.
  const reloading = store.reload()
  updateWordMark('mine', 'harbor', 'unknown')
  await reloading
  for (let tries = 0; tries < 50 && store.readStories().length < 2; tries++) {
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  assert.equal(loadStories().find((item) => item.id === 'mine').wordMarks.harbor, 'unknown', 'the save stays in memory')
  assert.deepEqual(loadStories().map((item) => item.id).sort(), ['mine', 'theirs'], 'the other tab’s story arrives')
  await updateWordExplanation('mine', 'harbor', 'a port')
  await open()
  assert.deepEqual(loadStories().find((item) => item.id === 'mine').wordMarks, { harbor: 'unknown' }, 'and in the database')
})

test('a save made while a refused save is being undone is kept', async () => {
  await upsertStory(story('mine', 'A quiet harbor.'))
  const store = await open()
  const errors = []
  const unsubscribe = subscribeSaveErrors((error) => errors.push(error))
  // The first save fails when it commits, as a full disk makes it; the reload that undoes it then
  // runs while the reader saves another word.
  const transaction = IDBDatabase.prototype.transaction
  let fail = true
  IDBDatabase.prototype.transaction = function (...args) {
    const tx = transaction.apply(this, args)
    if (fail && args[1] === 'readwrite') {
      fail = false
      queueMicrotask(() => tx.abort())
    }
    return tx
  }
  const reload = store.reload
  let tapped = false
  store.reload = function (...args) {
    const reading = reload.apply(this, args)
    if (!tapped) {
      tapped = true
      updateWordMark('mine', 'quiet', 'unknown')
    }
    return reading
  }
  try {
    updateWordMark('mine', 'harbor', 'unknown')
    for (let tries = 0; tries < 50 && !(errors.length && loadStories()[0].wordMarks.quiet); tries++) {
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
  } finally {
    IDBDatabase.prototype.transaction = transaction
    store.reload = reload
    unsubscribe()
  }
  assert.equal(errors.length, 1, 'the refused save is reported')
  // The later save was made from the copy in memory, so it also stores the refused word.
  const marks = loadStories()[0].wordMarks
  assert.equal(marks.quiet, 'unknown', 'the later save stays')
  await open()
  assert.deepEqual(loadStories()[0].wordMarks, marks, 'and what is in memory is what is stored')
})
