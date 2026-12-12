import { CEFR_LEVELS, type CefrLevel, type Settings, type Story, type WordMark } from '../types.ts'
import { buildBackup, isEmptyImport, planImport, type Library } from './backup.ts'
import { DEBUG_FIXTURES, EXAMPLE_VOCABULARY, isDebugFixture } from './debug-fixtures.ts'
import { sameDefinitionLevel } from './definition-level.ts'
import type { RefreshedExplanations } from './explanations.ts'
import { DEFAULT_GENERATION_LEVEL, DEFAULT_MODEL } from './generation-options.ts'
import { STORIES_KEY, VOCABULARY_KEY, localStorageStore, type LibraryStore, type LibraryWrite } from './library-store.ts'
import { PROGRESS_KEY, loadProgress } from './progress.ts'
import { STARTER_STORIES, isStarterStory } from './starter-stories.ts'
import { DEFAULT_READING_SIZE, isReadingFont, normalizeReadingSize } from './reading-type.ts'
import type { PartOfSpeech } from './part-of-speech.ts'
import { normalizeWord } from './tokenize.ts'
import { reconcileVocabulary, type VocabularyWord } from './vocabulary.ts'

const SETTINGS_KEY = 'era.v1.settings'
const FIXTURE_STATE_KEY = 'era.v1.debug-fixtures'
const API_KEY_KEY = 'era.v1.gemini-key'

let store: LibraryStore = localStorageStore

/** Keep stories and Vocabulary in another store, such as IndexedDB once it has opened (#60). */
export function setLibraryStore(next: LibraryStore): void {
  store = next
}

const saveErrorListeners = new Set<(error: unknown) => void>()

/** Hear about a word mark, definition, or Vocabulary change the browser refused to save. */
export function subscribeSaveErrors(listener: (error: unknown) => void): () => void {
  saveErrorListeners.add(listener)
  return () => saveErrorListeners.delete(listener)
}

function writeLibrary(next: LibraryWrite): Promise<void> {
  try {
    return store.write(next)
  } catch (error) {
    return Promise.reject(error)
  }
}

function reportSaveError(error: unknown): void {
  for (const listener of saveErrorListeners) listener(error)
}

/** Save a change made while reading; a refused save is reported to the reader instead of thrown. */
function writeReported(next: LibraryWrite): void {
  writeLibrary(next).catch(reportSaveError)
}

// A key the reader chose not to remember lives only here, so a reload or closed tab forgets it.
let sessionApiKey = ''

export const DEFAULT_SETTINGS: Settings = {
  cefrLevel: DEFAULT_GENERATION_LEVEL,
  apiKey: '',
  rememberApiKey: true,
  apiBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
  model: DEFAULT_MODEL,
  showDebugFixtures: false,
  addExampleVocabulary: false,
  showVocabularyReport: false,
  readingSize: DEFAULT_READING_SIZE,
  readingFont: 'serif',
}

function isCefrLevel(value: unknown): value is CefrLevel {
  return typeof value === 'string' && (CEFR_LEVELS as readonly string[]).includes(value)
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (!raw) {
      return { ...DEFAULT_SETTINGS }
    }
    const parsed = JSON.parse(raw) as Partial<Settings>
    const previousDefaultModel = parsed.model === 'gemini-2.5-flash'
    const legacyOpenAi =
      parsed.apiBaseUrl?.includes('api.openai.com') ||
      (typeof parsed.model === 'string' && parsed.model.startsWith('gpt-'))
    const useDefaultModel = legacyOpenAi || previousDefaultModel
    const rememberApiKey = parsed.rememberApiKey !== false

    const legacyKey = typeof parsed.apiKey === 'string' ? parsed.apiKey : null

    // Keys saved inside the settings object before the separate entry existed move there once.
    // A failed write keeps the legacy copy, which is still read below.
    if (legacyKey !== null) {
      try {
        if (legacyKey && localStorage.getItem(API_KEY_KEY) === null) localStorage.setItem(API_KEY_KEY, legacyKey)
        const { apiKey: _moved, ...rest } = parsed
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(rest))
      } catch {
        // Keep reading the legacy key until a later save succeeds.
      }
    }

    return {
      cefrLevel: isCefrLevel(parsed.cefrLevel) ? parsed.cefrLevel : DEFAULT_SETTINGS.cefrLevel,
      apiKey: rememberApiKey ? (localStorage.getItem(API_KEY_KEY) ?? legacyKey ?? '') : sessionApiKey,
      rememberApiKey,
      showDebugFixtures: parsed.showDebugFixtures === true,
      addExampleVocabulary: parsed.showDebugFixtures === true && parsed.addExampleVocabulary === true,
      showVocabularyReport: parsed.showVocabularyReport === true,
      readingSize: normalizeReadingSize(parsed.readingSize),
      readingFont: isReadingFont(parsed.readingFont) ? parsed.readingFont : DEFAULT_SETTINGS.readingFont,
      apiBaseUrl:
        !legacyOpenAi && typeof parsed.apiBaseUrl === 'string' && parsed.apiBaseUrl.trim()
          ? parsed.apiBaseUrl
          : DEFAULT_SETTINGS.apiBaseUrl,
      model:
        !useDefaultModel && typeof parsed.model === 'string' && parsed.model.trim()
          ? parsed.model
          : DEFAULT_SETTINGS.model,
    }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

/** Save settings; the key goes to its own storage entry only when the reader chose to remember it. */
export function saveSettings(settings: Settings): void {
  const { apiKey, ...rest } = settings
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(rest))
  if (settings.rememberApiKey && apiKey) {
    localStorage.setItem(API_KEY_KEY, apiKey)
  } else {
    localStorage.removeItem(API_KEY_KEY)
  }
  sessionApiKey = settings.rememberApiKey ? '' : apiKey
}

export function loadStories(): Story[] {
  try {
    return cleanStories(store.readStories())
  } catch {
    return []
  }
}

/** Stored stories, checked and brought up to date. */
function cleanStories(value: unknown): Story[] {
  try {
    // Stories saved before the rename hold the topic as `theme`.
    const parsed = value as Array<Story & { theme?: string }> | null
    if (!Array.isArray(parsed)) {
      return []
    }
    return parsed
      .filter((story) => story && typeof story.id === 'string' && typeof story.body === 'string')
      .map(({ theme, ...story }) => ({
        ...story,
        ...(typeof theme === 'string' && story.topic === undefined ? { topic: theme } : {}),
        // A saved starter keeps only the reader's marks and definitions; its text and details come
        // from the bundle, so later fixes to a starter reach readers who saved it.
        ...STARTER_STORIES.find((starter) => starter.id === story.id),
        wordMarks: story.wordMarks ?? {},
        explanations: story.explanations ?? {},
      }))
  } catch {
    return []
  }
}

/** The stories and Vocabulary to save for a new story list. */
function storiesWrite(stories: Story[]): Required<LibraryWrite> {
  // Capture old sources before removal/replacement, even before Vocabulary is opened.
  const previous = reconcileVocabulary(readVocabulary(), loadStories())
  return { stories, vocabulary: reconcileVocabulary(previous, stories) }
}

function readVocabulary(): VocabularyWord[] {
  try {
    return cleanVocabulary(store.readVocabulary())
  } catch {
    return []
  }
}

/** Stored Vocabulary words, leaving out malformed ones. */
function cleanVocabulary(parsed: unknown): VocabularyWord[] {
  try {
    if (!Array.isArray(parsed)) return []
    return parsed.filter((entry): entry is VocabularyWord =>
      entry && typeof entry.key === 'string' && typeof entry.word === 'string' &&
      Array.isArray(entry.sources) && entry.sources.every((source: Record<string, unknown>) =>
        source && typeof source.storyId === 'string' && typeof source.title === 'string' &&
        typeof source.sentence === 'string' &&
        (source.tokenIndex === null || (Number.isInteger(source.tokenIndex) && Number(source.tokenIndex) >= 0)) &&
        (source.definition === null || typeof source.definition === 'string'),
      ),
    )
  } catch {
    return []
  }
}

/** Seed legacy saved marks automatically and preserve removed-story snapshots. */
export function loadVocabulary(): VocabularyWord[] {
  const saved = loadStories()
  const words = reconcileVocabulary(readVocabulary(), saved)
  // Seeding is a convenience: if it cannot be saved, the words are seeded again next time.
  writeLibrary({ vocabulary: words }).catch(() => {})
  // Fixture state persists separately. Overlay enabled fixtures without archiving
  // their words as removed-story sources when the debugging option is turned off.
  const savedIds = new Set(saved.map((story) => story.id))
  const fixtures = loadVisibleStories().filter((story) => !savedIds.has(story.id))
  return reconcileVocabulary(words, fixtures)
}

function markStoryWordKnown(story: Story, normalized: string): Story {
  const wordMarks = { ...story.wordMarks }
  for (const [word, mark] of Object.entries(wordMarks)) {
    if (normalizeWord(word) === normalized && mark === 'unknown') wordMarks[word] = 'known'
  }
  return { ...story, wordMarks }
}

export function markVocabularyKnown(key: string): void {
  const normalized = normalizeWord(key)
  const saved = loadStories()
  const savedIds = new Set(saved.map((story) => story.id))
  // Unsaved starters have no marks to change, so only fixtures need their separate state updated.
  const fixtures = loadVisibleStories().filter((story) => isDebugFixture(story.id) && !savedIds.has(story.id))
  const { stories, vocabulary } = storiesWrite(saved.map((story) => markStoryWordKnown(story, normalized)))
  writeReported({ stories, vocabulary: vocabulary.filter((word) => word.key !== normalized) })
  for (const fixture of fixtures) saveStoryChanges(markStoryWordKnown(fixture, normalized))
}

type FixtureState = Pick<Story, 'wordMarks' | 'explanations' | 'explanationLevel' | 'explanationParts'>

function loadFixtureState(): Record<string, FixtureState> {
  try {
    const parsed = JSON.parse(localStorage.getItem(FIXTURE_STATE_KEY) ?? '{}')
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

/**
 * Saved stories, then the starter stories not yet saved, then the debug fixtures when they are on.
 * Starters and fixtures are a view overlay: a starter is saved only once the reader changes it, and
 * fixtures never become saved stories.
 */
export function loadVisibleStories(): Story[] {
  const saved = loadStories()
  const settings = loadSettings()
  const savedIds = new Set(saved.map((story) => story.id))
  const stories = [...saved, ...STARTER_STORIES.filter((story) => !savedIds.has(story.id))]
  if (!settings.showDebugFixtures) return stories
  const state = loadFixtureState()
  return [...stories, ...DEBUG_FIXTURES.filter((story) => !savedIds.has(story.id)).map((story) => ({
    ...story,
    // The reader's own marks win, so an example word marked known stays known.
    wordMarks: { ...(settings.addExampleVocabulary ? exampleMarks(story.id) : {}), ...state[story.id]?.wordMarks },
    explanations: state[story.id]?.explanations ?? {},
    explanationLevel: state[story.id]?.explanationLevel,
    explanationParts: state[story.id]?.explanationParts,
  }))]
}

function exampleMarks(id: string): Record<string, WordMark> {
  return Object.fromEntries((EXAMPLE_VOCABULARY[id] ?? []).map((key) => [key, 'unknown' as const]))
}

export function getStory(id: string): Story | undefined {
  return loadVisibleStories().find((story) => story.id === id)
}

function saveStoryChanges(story: Story): void {
  const saved = loadStories()
  const index = saved.findIndex((item) => item.id === story.id)
  if (index >= 0) {
    saved[index] = story
    writeReported(storiesWrite(saved))
  } else if (isStarterStory(story.id)) {
    // The first change to a starter saves a full copy under its own id, after the reader's stories.
    writeReported(storiesWrite([...saved, story]))
  } else if (isDebugFixture(story.id) && loadSettings().showDebugFixtures) {
    const state = loadFixtureState()
    // Example words are an overlay too: store only marks that differ from it, so turning
    // the example words off removes them.
    const examples = loadSettings().addExampleVocabulary ? exampleMarks(story.id) : {}
    const wordMarks = Object.fromEntries(
      Object.entries(story.wordMarks).filter(([key, mark]) => examples[key] !== mark),
    )
    state[story.id] = {
      wordMarks,
      explanations: story.explanations,
      explanationLevel: story.explanationLevel,
      explanationParts: story.explanationParts,
    }
    try {
      localStorage.setItem(FIXTURE_STATE_KEY, JSON.stringify(state))
    } catch (error) {
      reportSaveError(error)
    }
  }
}

export function upsertStory(story: Story): Promise<void> {
  const stories = loadStories().filter((item) => item.id !== story.id)
  stories.unshift(story)
  return writeLibrary(storiesWrite(stories))
}

/** Save a newly generated story, reporting a failed browser-storage write instead of throwing. */
export async function trySaveNewStory(story: Story): Promise<boolean> {
  try {
    await upsertStory(story)
    return true
  } catch {
    return false
  }
}

export function updateWordMark(id: string, key: string, mark: WordMark | undefined): Story | undefined {
  const current = getStory(id)
  if (!current) {
    return undefined
  }

  const wordMarks = { ...current.wordMarks }
  if (mark) {
    wordMarks[key] = mark
  } else {
    delete wordMarks[key]
  }

  const next = { ...current, wordMarks, explanations: current.explanations ?? {} }
  saveStoryChanges(next)
  return next
}

export function updateWordExplanation(
  id: string,
  key: string,
  explanation: string,
  level: CefrLevel,
  partOfSpeech?: PartOfSpeech,
): Story | undefined {
  const current = getStory(id)
  if (!current) {
    return undefined
  }

  // The story's level says what all its explanations were looked up for, so one new word sets it
  // only when the others were looked up for the same level too, or there are none.
  const others = Object.keys(current.explanations).some((other) => other !== key)
  const next = {
    ...current,
    explanations: { ...current.explanations, [key]: explanation },
    explanationLevel: !others || sameDefinitionLevel(current.explanationLevel, level) ? level : current.explanationLevel,
    explanationParts: { ...current.explanationParts, [key]: partOfSpeech ?? null },
  }
  saveStoryChanges(next)
  return next
}

/** Replace a story's saved explanations with ones looked up again for `level`, keeping its marks. */
export function updateExplanations(
  id: string,
  { explanations, parts }: RefreshedExplanations,
  level: CefrLevel,
): Story | undefined {
  const current = getStory(id)
  if (!current) {
    return undefined
  }

  const next = {
    ...current,
    explanations: { ...current.explanations, ...explanations },
    explanationLevel: level,
    explanationParts: { ...current.explanationParts, ...parts },
  }
  saveStoryChanges(next)
  return next
}

/** The reader's library for a backup: saved stories, Vocabulary with removed-story sources, and exam progress. */
export function loadLibrary(): Library {
  const stories = loadStories()
  return { stories, vocabulary: reconcileVocabulary(readVocabulary(), stories), progress: loadProgress() }
}

/**
 * After the library has moved to IndexedDB, a tab still running a version from before the move
 * keeps saving to the old `localStorage` entries, which the app no longer reads: a word marked there
 * is lost and a story generated there hidden. Merge those saves in as a backup import would, so
 * nothing already in the library is lost, and remove the entries once the merge is saved, unless the
 * old tab changed them meanwhile. A failed save keeps them for the next start.
 */
export async function mergeOldTabSaves(): Promise<void> {
  if (store === localStorageStore) return
  // What is merged, to remove only that: an old tab may save again while the merge is saved.
  const read = [STORIES_KEY, VOCABULARY_KEY].map((key) => [key, localStorage.getItem(key)] as const)
  const stories = localStorageStore.readStories()
  const vocabulary = localStorageStore.readVocabulary()
  if (stories === null && vocabulary === null) return
  const old = { stories: cleanStories(stories), vocabulary: cleanVocabulary(vocabulary), progress: loadProgress() }
  const plan = planImport(loadLibrary(), buildBackup(old, loadSettings(), ''))
  if (!isEmptyImport(plan.summary)) {
    await writeLibrary({ stories: plan.library.stories, vocabulary: plan.library.vocabulary })
  }
  try {
    for (const [key, value] of read) {
      if (localStorage.getItem(key) === value) localStorage.removeItem(key)
    }
  } catch {
    // Merging the same saves again on the next start changes nothing.
  }
}

/**
 * Replace the library with an imported one. If any write fails, such as when storage is full, the
 * earlier entries are put back, so a failed import changes nothing.
 */
export async function saveLibrary(library: Library): Promise<void> {
  const previousProgress = localStorage.getItem(PROGRESS_KEY)
  localStorage.setItem(PROGRESS_KEY, JSON.stringify(library.progress))
  try {
    await writeLibrary({ stories: library.stories, vocabulary: library.vocabulary })
  } catch (error) {
    try {
      if (previousProgress === null) localStorage.removeItem(PROGRESS_KEY)
      else localStorage.setItem(PROGRESS_KEY, previousProgress)
    } catch {
      // Putting back an entry that was there before cannot need more room than it had.
    }
    throw error
  }
}
