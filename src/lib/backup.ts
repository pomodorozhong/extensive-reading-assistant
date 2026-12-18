import {
  CEFR_LEVELS, POINTS_OF_VIEW, TEXT_TYPES, TONES, type CefrLevel, type Settings, type Story, type StoryGeneration,
  type WordMark,
} from '../types.ts'
import { isDebugFixture } from './debug-fixtures.ts'
import { sameDefinitionLevel } from './definition-level.ts'
import { READING_MINUTE_OPTIONS } from './generation-options.ts'
import { isReadingPosition, type ExamResult, type Progress, type ReadingPosition } from './progress.ts'
import { isReadingFont, normalizeReadingSize } from './reading-type.ts'
import { STARTER_STORIES, isStarterStory } from './starter-stories.ts'
import { normalizeWord } from './tokenize.ts'
import { reconcileVocabulary, type VocabularySource, type VocabularyWord } from './vocabulary.ts'

/**
 * A backup file (#56): the reader's library as one versioned JSON file, so it can move between
 * browsers, devices, and the installed app. Everything here is pure; storage.ts reads and writes.
 *
 * Add fields in a later version by raising BACKUP_VERSION and teaching parseBackup to read every
 * older version. A file from a newer version is refused, because this build cannot know what it
 * would drop.
 *
 * Version 2 (#57) adds `progress.positions`, each story's reading position; a version 1 file has
 * none, so its stories import with no position.
 */
export const BACKUP_FORMAT = 'era-backup'
export const BACKUP_VERSION = 2
const MAX_VOCABULARY_RESULTS = 30

/** Everything a backup holds that lives in browser storage. */
export type Library = {
  /** Saved stories, including starters the reader changed, as storage.ts loads them. */
  stories: Story[]
  vocabulary: VocabularyWord[]
  progress: Progress
}

/** Settings safe to share. The Gemini key and the debugging switches never leave the device. */
export type BackupSettings = Pick<Settings, 'cefrLevel' | 'model' | 'apiBaseUrl' | 'readingSize' | 'readingFont'>

/** A starter's text comes from the app bundle, so a backup carries only the reader's changes. */
export type StarterMarks = Pick<Story, 'id' | 'wordMarks' | 'explanations' | 'explanationLevel' | 'explanationParts'>

// A story's marks and definitions, with the level and parts of speech the definitions were looked
// up for (#14), so a restored story is not looked up again for the wrong part of speech.
function starterMarks({ id, wordMarks, explanations, explanationLevel, explanationParts }: StarterMarks): StarterMarks {
  return {
    id,
    wordMarks,
    explanations,
    ...(explanationLevel ? { explanationLevel } : {}),
    ...(explanationParts ? { explanationParts } : {}),
  }
}

export type Backup = {
  format: typeof BACKUP_FORMAT
  version: typeof BACKUP_VERSION
  exportedAt: string
  settings: BackupSettings
  stories: Story[]
  starters: StarterMarks[]
  vocabulary: VocabularyWord[]
  progress: Progress
}

export function buildBackup(library: Library, settings: Settings, exportedAt: string): Backup {
  const stories = library.stories.filter((story) => !isDebugFixture(story.id))
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt,
    settings: {
      cefrLevel: settings.cefrLevel,
      model: settings.model,
      apiBaseUrl: settings.apiBaseUrl,
      readingSize: settings.readingSize,
      readingFont: settings.readingFont,
    },
    stories: stories.filter((story) => !isStarterStory(story.id)),
    starters: stories
      .filter((story) => isStarterStory(story.id))
      .map(starterMarks),
    vocabulary: library.vocabulary,
    progress: library.progress,
  }
}

export function backupFileName(exportedAt: string): string {
  return `extensive-reading-backup-${exportedAt.slice(0, 10)}.json`
}

export type ParseResult = { ok: true; backup: Backup } | { ok: false; error: string }

class InvalidBackup extends Error {}

function fail(message: string): never {
  throw new InvalidBackup(message)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function stringRecord(value: unknown, where: string): Record<string, string> {
  if (value === undefined) return {}
  if (!isRecord(value) || !Object.values(value).every((entry) => typeof entry === 'string')) {
    fail(`${where} has definitions that are not text.`)
  }
  return value as Record<string, string>
}

function marksRecord(value: unknown, where: string): Record<string, WordMark> {
  if (value === undefined) return {}
  if (!isRecord(value) || !Object.values(value).every((mark) => mark === 'known' || mark === 'unknown')) {
    fail(`${where} has word marks other than known and unknown.`)
  }
  return value as Record<string, WordMark>
}

function parseStory(value: unknown, index: number): Story {
  const where = `Story ${index + 1}`
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id) fail(`${where} has no ID.`)
  if (typeof value.title !== 'string' || typeof value.body !== 'string') fail(`${where} has no title or text.`)
  if (typeof value.level !== 'string' || !(CEFR_LEVELS as readonly string[]).includes(value.level)) {
    fail(`${where} has no CEFR level.`)
  }
  if (typeof value.createdAt !== 'string') fail(`${where} has no creation date.`)
  // Only the fields a story has are kept, and an optional one of the wrong type is left out, so a
  // hand-edited file cannot store a value the pages do not expect.
  return {
    id: value.id,
    title: value.title,
    body: value.body,
    level: value.level as Story['level'],
    ...(typeof value.topic === 'string' ? { topic: value.topic } : {}),
    ...(oneOf(TEXT_TYPES, value.textType) ? { textType: value.textType } : {}),
    ...(oneOf(TONES, value.tone) ? { tone: value.tone } : {}),
    ...(oneOf(POINTS_OF_VIEW, value.pointOfView) ? { pointOfView: value.pointOfView } : {}),
    ...(typeof value.variedSentences === 'boolean' ? { variedSentences: value.variedSentences } : {}),
    ...(oneOf(READING_MINUTE_OPTIONS, value.readingMinutes) ? { readingMinutes: value.readingMinutes } : {}),
    ...(isGeneration(value.generation) ? { generation: value.generation } : {}),
    createdAt: value.createdAt,
    wordMarks: marksRecord(value.wordMarks, where),
    explanations: stringRecord(value.explanations, where),
    ...explanationDetails(value),
  }
}

const PARTS_OF_SPEECH: readonly unknown[] = ['n', 'v', 'a', 'r', 'name', null]

// The optional level and parts of speech of a story's definitions. A wrong value is left out, which
// only makes the app look the definitions up again.
function explanationDetails(value: Record<string, unknown>): Pick<Story, 'explanationLevel' | 'explanationParts'> {
  const parts = isRecord(value.explanationParts)
    ? Object.fromEntries(Object.entries(value.explanationParts).filter(([, part]) => PARTS_OF_SPEECH.includes(part)))
    : undefined
  return {
    ...(oneOf(CEFR_LEVELS, value.explanationLevel) ? { explanationLevel: value.explanationLevel as CefrLevel } : {}),
    ...(parts ? { explanationParts: parts as Story['explanationParts'] } : {}),
  }
}

function oneOf<T>(options: readonly T[], value: unknown): value is T {
  return (options as readonly unknown[]).includes(value)
}

function isGeneration(value: unknown): value is StoryGeneration {
  return isRecord(value) && typeof value.model === 'string' && typeof value.temperature === 'number' &&
    typeof value.minWords === 'number' && typeof value.maxWords === 'number' &&
    typeof value.systemPrompt === 'string' && typeof value.userPrompt === 'string'
}

function parseStarter(value: unknown, index: number): StarterMarks {
  const where = `Starter story ${index + 1}`
  if (!isRecord(value) || typeof value.id !== 'string') fail(`${where} has no ID.`)
  return {
    id: value.id,
    wordMarks: marksRecord(value.wordMarks, where),
    explanations: stringRecord(value.explanations, where),
    ...explanationDetails(value),
  }
}

function isSource(value: unknown): value is VocabularySource {
  return isRecord(value) && typeof value.storyId === 'string' && typeof value.title === 'string' &&
    typeof value.sentence === 'string' &&
    (value.tokenIndex === null || (Number.isInteger(value.tokenIndex) && Number(value.tokenIndex) >= 0)) &&
    (value.definition === null || typeof value.definition === 'string')
}

function parseVocabulary(value: unknown): VocabularyWord[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) fail('The Vocabulary list is not a list.')
  return value.map((entry, index) => {
    if (!isRecord(entry) || typeof entry.key !== 'string' || typeof entry.word !== 'string' ||
      !Array.isArray(entry.sources) || !entry.sources.every(isSource)) {
      fail(`Vocabulary word ${index + 1} is malformed.`)
    }
    return { key: entry.key, word: entry.word, sources: entry.sources }
  })
}

function isResult(value: unknown): value is ExamResult {
  return isRecord(value) && (value.type === 'reading' || value.type === 'vocabulary') &&
    typeof value.score === 'number' && typeof value.total === 'number' && typeof value.createdAt === 'string' &&
    Array.isArray(value.questions) && Array.isArray(value.answers)
}

function parseProgress(value: unknown): Progress {
  if (value === undefined) return { read: [], readingResults: {}, vocabularyResults: [], positions: {} }
  if (!isRecord(value)) fail('The exam progress is malformed.')
  const read = value.read ?? []
  const readingResults = value.readingResults ?? {}
  const vocabularyResults = value.vocabularyResults ?? []
  const positions = value.positions ?? {}
  if (!Array.isArray(read) || !read.every((id) => typeof id === 'string')) fail('The list of read stories is malformed.')
  if (!isRecord(readingResults) || !Object.values(readingResults).every(isResult)) fail('A story exam result is malformed.')
  if (!Array.isArray(vocabularyResults) || !vocabularyResults.every(isResult)) fail('A vocabulary exam result is malformed.')
  if (!isRecord(positions) || !Object.values(positions).every(isReadingPosition)) fail('A reading position is malformed.')
  return {
    read,
    readingResults: readingResults as Record<string, ExamResult>,
    vocabularyResults,
    positions: positions as Record<string, ReadingPosition>,
  }
}

function parseSettings(value: unknown, fallback: Settings): BackupSettings {
  const settings = isRecord(value) ? value : {}
  return {
    cefrLevel: (CEFR_LEVELS as readonly unknown[]).includes(settings.cefrLevel)
      ? (settings.cefrLevel as Settings['cefrLevel'])
      : fallback.cefrLevel,
    model: typeof settings.model === 'string' ? settings.model : fallback.model,
    apiBaseUrl: typeof settings.apiBaseUrl === 'string' ? settings.apiBaseUrl : fallback.apiBaseUrl,
    readingSize: normalizeReadingSize(settings.readingSize),
    readingFont: isReadingFont(settings.readingFont) ? settings.readingFont : fallback.readingFont,
  }
}

/** Read a backup file's text. Errors are written for the reader, since Settings shows them as is. */
export function parseBackup(text: string, defaults: Settings): ParseResult {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return { ok: false, error: 'This file is not a backup from this app: it is not valid JSON.' }
  }
  try {
    if (!isRecord(data) || data.format !== BACKUP_FORMAT) fail('This file is not a backup from this app.')
    if (typeof data.version !== 'number' || !Number.isInteger(data.version) || data.version < 1) {
      fail('This backup has no valid version number.')
    }
    if (data.version > BACKUP_VERSION) {
      fail('This backup was made by a newer version of the app. Reload the app to update it, then import again.')
    }
    if (!Array.isArray(data.stories ?? [])) fail('The story list is not a list.')
    if (!Array.isArray(data.starters ?? [])) fail('The starter story list is not a list.')
    const stories = ((data.stories ?? []) as unknown[]).map(parseStory)
    return {
      ok: true,
      backup: {
        format: BACKUP_FORMAT,
        version: BACKUP_VERSION,
        exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : '',
        settings: parseSettings(data.settings, defaults),
        stories: stories.filter((story) => !isStarterStory(story.id) && !isDebugFixture(story.id)),
        // A starter listed among the stories still brings only its marks and definitions.
        starters: [
          ...((data.starters ?? []) as unknown[]).map(parseStarter),
          ...stories.filter((story) => isStarterStory(story.id)),
        ]
          .filter((starter) => isStarterStory(starter.id))
          .map(starterMarks),
        vocabulary: parseVocabulary(data.vocabulary),
        progress: parseProgress(data.progress),
      },
    }
  } catch (error) {
    if (error instanceof InvalidBackup) return { ok: false, error: error.message }
    throw error
  }
}

/** What a backup holds, shown before importing it. */
export type BackupContents = {
  exportedAt: string
  stories: number
  starters: number
  savedWords: number
  definitions: number
  readStories: number
  examResults: number
}

export function describeBackup(backup: Backup): BackupContents {
  return {
    exportedAt: backup.exportedAt,
    stories: backup.stories.length,
    starters: backup.starters.length,
    savedWords: backup.vocabulary.length,
    definitions: [...backup.stories, ...backup.starters]
      .reduce((total, story) => total + Object.keys(story.explanations).length, 0),
    readStories: backup.progress.read.length,
    examResults: Object.keys(backup.progress.readingResults).length + backup.progress.vocabularyResults.length,
  }
}

/** What importing would change, counted for the summary shown before applying it. */
export type ImportSummary = {
  storiesAdded: number
  /** Stories already here that gained marks or definitions from the backup. */
  storiesUpdated: number
  /** Stories whose ID is here with different text: the current text stays. */
  storiesConflicting: number
  marksAdded: number
  /** Words known here and unknown in the backup, or the reverse; they end up unknown. */
  marksChanged: number
  definitionsAdded: number
  /** Vocabulary entries from stories no longer in either library. */
  removedSourcesAdded: number
  readAdded: number
  examResultsAdded: number
  /** Story exam results here that the backup replaces with a newer one. */
  examResultsUpdated: number
  /** Reading positions for stories with none here. */
  positionsAdded: number
  /** Reading positions here that the backup replaces with a newer one. */
  positionsUpdated: number
}

export type ImportPlan = { library: Library; summary: ImportSummary }

export function isEmptyImport(summary: ImportSummary): boolean {
  return Object.values(summary).every((count) => count === 0)
}

type MergeCounts = Pick<ImportSummary, 'marksAdded' | 'marksChanged' | 'definitionsAdded'>

/**
 * Add the backup's marks and definitions to a story. With `onlyMissing`, a word the story already
 * has a mark for keeps it; otherwise a word known on one side and unknown on the other ends up
 * unknown, so it stays saved. Words match by their normalized form, as marks do elsewhere.
 */
function mergeMarks(story: Story, from: StarterMarks, onlyMissing: boolean, counts: MergeCounts): Story {
  const wordMarks = { ...story.wordMarks }
  const markKeys = new Map(Object.keys(wordMarks).map((key) => [normalizeWord(key), key]))
  for (const [key, mark] of Object.entries(from.wordMarks)) {
    const existing = markKeys.get(normalizeWord(key))
    if (existing === undefined) {
      wordMarks[key] = mark
      markKeys.set(normalizeWord(key), key)
      counts.marksAdded++
    } else if (!onlyMissing && wordMarks[existing] !== mark) {
      wordMarks[existing] = 'unknown'
      counts.marksChanged++
    }
  }
  const explanations = { ...story.explanations }
  const explanationParts = { ...story.explanationParts }
  const definitionKeys = new Set(Object.keys(explanations).map(normalizeWord))
  let added = 0
  for (const [key, text] of Object.entries(from.explanations)) {
    if (definitionKeys.has(normalizeWord(key)) || !text.trim()) continue
    explanations[key] = text
    if (from.explanationParts && Object.hasOwn(from.explanationParts, key)) explanationParts[key] = from.explanationParts[key]
    definitionKeys.add(normalizeWord(key))
    added++
  }
  counts.definitionsAdded += added
  if (added === 0) return { ...story, wordMarks }
  // The story's level says what all its definitions were looked up for. Definitions from the backup
  // keep it only when both sides agree; otherwise it is left out, so the app looks them all up again.
  const { explanationLevel: _, ...rest } = story
  const hadDefinitions = Object.keys(story.explanations).length > 0
  const level = hadDefinitions
    ? from.explanationLevel && sameDefinitionLevel(story.explanationLevel, from.explanationLevel) ? story.explanationLevel : undefined
    : from.explanationLevel
  return {
    ...rest,
    wordMarks,
    explanations,
    ...(level ? { explanationLevel: level } : {}),
    ...(Object.keys(explanationParts).length > 0 ? { explanationParts } : {}),
  }
}

function total(counts: MergeCounts): number {
  return counts.marksAdded + counts.marksChanged + counts.definitionsAdded
}

function sameText(a: Story, b: Story): boolean {
  return a.title === b.title && a.body === b.body
}

function resultId(result: ExamResult): string {
  return `${result.type}|${result.storyId}|${result.createdAt}|${result.score}/${result.total}`
}

type ProgressCounts = Pick<
  ImportSummary, 'readAdded' | 'examResultsAdded' | 'examResultsUpdated' | 'positionsAdded' | 'positionsUpdated'
>

function mergeProgress(current: Progress, backup: Progress): { progress: Progress } & ProgressCounts {
  const readAdded = backup.read.filter((id) => !current.read.includes(id))
  let examResultsAdded = 0
  let examResultsUpdated = 0
  const readingResults = { ...current.readingResults }
  for (const [id, result] of Object.entries(backup.readingResults)) {
    const mine = readingResults[id]
    if (!mine) examResultsAdded++
    else if (result.createdAt > mine.createdAt) examResultsUpdated++
    else continue
    readingResults[id] = result
  }
  const known = new Set(current.vocabularyResults.map(resultId))
  const incoming = backup.vocabularyResults.filter((result) => !known.has(resultId(result)))
  // On a tie at the cap, the result already here stays: incoming ones sort first and drop first.
  const vocabularyResults = [...incoming, ...current.vocabularyResults]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .slice(-MAX_VOCABULARY_RESULTS)
  examResultsAdded += incoming.filter((result) => vocabularyResults.includes(result)).length
  // The newer position per story wins, as the newer exam result does.
  const positions = { ...current.positions }
  let positionsAdded = 0
  let positionsUpdated = 0
  for (const [id, position] of Object.entries(backup.positions ?? {})) {
    const mine = positions[id]
    if (!mine) positionsAdded++
    else if (position.savedAt > mine.savedAt) positionsUpdated++
    else continue
    positions[id] = position
  }
  return {
    progress: { read: [...current.read, ...readAdded], readingResults, vocabularyResults, positions },
    readAdded: readAdded.length,
    examResultsAdded,
    examResultsUpdated,
    positionsAdded,
    positionsUpdated,
  }
}

/**
 * Merge a backup into the current library without losing anything already here. A story with a new
 * ID is added after the reader's stories, before saved starters; a story whose ID is already here
 * keeps its text and gains the backup's marks and definitions (only where it has none when the
 * texts differ). Vocabulary sources from stories in neither library are kept as snapshots.
 */
export function planImport(current: Library, backup: Backup): ImportPlan {
  const counts: MergeCounts = { marksAdded: 0, marksChanged: 0, definitionsAdded: 0 }
  let storiesAdded = 0
  let storiesUpdated = 0
  let storiesConflicting = 0

  const stories = [...current.stories]
  const indexById = new Map(stories.map((story, index) => [story.id, index]))
  const added: Story[] = []
  for (const incoming of backup.stories) {
    const index = indexById.get(incoming.id)
    if (index === undefined) {
      added.push(incoming)
      indexById.set(incoming.id, -1)
      storiesAdded++
      continue
    }
    if (index < 0) continue
    const mine = stories[index]
    const conflicting = !sameText(mine, incoming)
    if (conflicting) storiesConflicting++
    const before = total(counts)
    stories[index] = mergeMarks(mine, incoming, conflicting, counts)
    if (total(counts) > before) storiesUpdated++
  }

  for (const incoming of backup.starters) {
    const index = indexById.get(incoming.id)
    const mine = index === undefined ? STARTER_STORIES.find((story) => story.id === incoming.id) : stories[index]
    if (!mine) continue
    const before = total(counts)
    const merged = mergeMarks(mine, incoming, false, counts)
    if (total(counts) === before) continue
    storiesUpdated++
    if (index === undefined) {
      stories.push(merged)
      indexById.set(merged.id, stories.length - 1)
    } else {
      stories[index] = merged
    }
  }

  // New stories go before saved starters, which storage.ts keeps after the reader's own stories.
  const firstStarter = stories.findIndex((story) => isStarterStory(story.id))
  const at = firstStarter < 0 ? stories.length : firstStarter
  const merged = [...stories.slice(0, at), ...added, ...stories.slice(at)]

  // Sources from removed stories exist only in Vocabulary; bring the backup's in where they are new.
  const ids = new Set(merged.map((story) => story.id))
  const vocabulary = new Map(current.vocabulary.map((word) => [word.key, { ...word, sources: [...word.sources] }]))
  let removedSourcesAdded = 0
  for (const word of backup.vocabulary) {
    for (const source of word.sources) {
      if (ids.has(source.storyId)) continue
      const entry = vocabulary.get(word.key)
      if (entry?.sources.some((mine) => mine.storyId === source.storyId)) continue
      if (entry) entry.sources.push(source)
      else vocabulary.set(word.key, { key: word.key, word: word.word, sources: [source] })
      removedSourcesAdded++
    }
  }

  const { progress, ...progressCounts } = mergeProgress(current.progress, backup.progress)
  return {
    library: {
      stories: merged,
      vocabulary: reconcileVocabulary([...vocabulary.values()], merged),
      progress,
    },
    summary: {
      storiesAdded, storiesUpdated, storiesConflicting, ...counts, removedSourcesAdded, ...progressCounts,
    },
  }
}

/** The library to save after importing; storage.ts writes it. */
export function applyImport(current: Library, backup: Backup): Library {
  return planImport(current, backup).library
}
