export type ExamQuestion = {
  question: string
  options: string[]
  correct: number
  explanation: string
  /** Vocabulary exams only: the word asked about, so missed words can be practiced again. */
  word?: string
  definition?: string
  sentence?: string
  story?: string
}

export type ExamResult = {
  type: 'reading' | 'vocabulary'
  source: 'stories' | 'vocabulary' | null
  storyId: string | null
  score: number
  total: number
  questions: ExamQuestion[]
  answers: number[]
  createdAt: string
}

/**
 * Where the reader stopped in a story (#57): the index in `tokenize(story.body)` of the first word
 * at the top of the screen, which points at the same text after a resize, a zoom, or a new text size.
 */
export type ReadingPosition = {
  tokenIndex: number
  /** When the position was saved, so Continue reading picks the most recent story. */
  savedAt: string
}

export type Progress = {
  /** Stories the reader finished, with Finished reading or by taking the story's exam. */
  read: string[]
  readingResults: Record<string, ExamResult>
  vocabularyResults: ExamResult[]
  /** Reading positions by story ID; absent in progress saved before #57. */
  positions: Record<string, ReadingPosition>
}

export type ReadingStatus = 'not-started' | 'in-progress' | 'finished'

export const PROGRESS_KEY = 'era.v1.progress'
const MAX_VOCABULARY_RESULTS = 30

function empty(): Progress {
  return { read: [], readingResults: {}, vocabularyResults: [], positions: {} }
}

export function isReadingPosition(value: unknown): value is ReadingPosition {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const { tokenIndex, savedAt } = value as Record<string, unknown>
  return Number.isInteger(tokenIndex) && Number(tokenIndex) >= 0 && typeof savedAt === 'string'
}

/** Saved positions, leaving out malformed ones; progress from before #57 has none. */
function cleanPositions(value: unknown): Record<string, ReadingPosition> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return Object.fromEntries(Object.entries(value).filter(([, position]) => isReadingPosition(position)))
}

export function loadProgress(): Progress {
  try {
    const parsed = JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? 'null') as Partial<Progress> | null
    if (!parsed || typeof parsed !== 'object') return empty()
    return {
      read: Array.isArray(parsed.read) ? parsed.read.filter((id) => typeof id === 'string') : [],
      readingResults:
        parsed.readingResults && typeof parsed.readingResults === 'object' && !Array.isArray(parsed.readingResults)
          ? parsed.readingResults
          : {},
      vocabularyResults: Array.isArray(parsed.vocabularyResults) ? parsed.vocabularyResults : [],
      positions: cleanPositions(parsed.positions),
    }
  } catch {
    return empty()
  }
}

function save(progress: Progress): void {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress))
  } catch {
    // Progress is a convenience; a full or blocked store only loses it.
  }
}

export function markStoryRead(id: string): void {
  const progress = loadProgress()
  if (progress.read.includes(id)) return
  save({ ...progress, read: [...progress.read, id] })
}

/** A story is finished once it is in `read`, in progress once it has a position, and otherwise not started. */
export function readingStatus(progress: Progress, id: string): ReadingStatus {
  if (progress.read.includes(id)) return 'finished'
  return progress.positions[id] ? 'in-progress' : 'not-started'
}

export function saveReadingPosition(id: string, tokenIndex: number, savedAt = new Date().toISOString()): void {
  const progress = loadProgress()
  save({ ...progress, positions: { ...progress.positions, [id]: { tokenIndex, savedAt } } })
}

/** Finished reading: the story counts as read, and its position is cleared so it opens at the top. */
export function finishStory(id: string): void {
  const progress = loadProgress()
  const { [id]: _, ...positions } = progress.positions
  save({ ...progress, read: progress.read.includes(id) ? progress.read : [...progress.read, id], positions })
}

/** The unfinished story read most recently, among `stories`, for Continue reading. */
export function storyToContinue<T extends { id: string }>(progress: Progress, stories: T[]): T | undefined {
  let latest: { story: T; savedAt: string } | undefined
  for (const story of stories) {
    const position = progress.positions[story.id]
    if (!position || progress.read.includes(story.id)) continue
    if (!latest || position.savedAt > latest.savedAt) latest = { story, savedAt: position.savedAt }
  }
  return latest?.story
}

export function saveReadingResult(result: ExamResult): void {
  if (!result.storyId) return
  const progress = loadProgress()
  save({ ...progress, readingResults: { ...progress.readingResults, [result.storyId]: result } })
}

export function saveVocabularyResult(result: ExamResult): void {
  const progress = loadProgress()
  save({ ...progress, vocabularyResults: [...progress.vocabularyResults, result].slice(-MAX_VOCABULARY_RESULTS) })
}

export function scoreAnswers(questions: ExamQuestion[], answers: number[]): number {
  return questions.reduce((total, question, index) => total + (question.correct === answers[index] ? 1 : 0), 0)
}
