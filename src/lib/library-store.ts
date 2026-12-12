import type { Story } from '../types.ts'
import type { VocabularyWord } from './vocabulary.ts'

export const STORIES_KEY = 'era.v1.stories'
export const VOCABULARY_KEY = 'era.v1.vocabulary'

export type LibraryWrite = { stories?: Story[]; vocabulary?: VocabularyWord[] }

/**
 * Where saved stories and the Vocabulary collection live. Reads return the stored values as they
 * are; storage.ts checks and cleans them. A write is all or nothing: it throws or rejects when the
 * browser refuses it, and then nothing in it was saved.
 */
export type LibraryStore = {
  readStories(): unknown
  readVocabulary(): unknown
  write(next: LibraryWrite): Promise<void>
}

function parse(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}

/**
 * The library in `localStorage`, as every version before #60 kept it: each write replaces the whole
 * list. Used where IndexedDB cannot open, and by the Node tests.
 */
export const localStorageStore: LibraryStore = {
  readStories: () => parse(STORIES_KEY),
  readVocabulary: () => parse(VOCABULARY_KEY),
  write(next) {
    const entries: Array<[string, string]> = []
    if (next.vocabulary) entries.push([VOCABULARY_KEY, JSON.stringify(next.vocabulary)])
    if (next.stories) entries.push([STORIES_KEY, JSON.stringify(next.stories)])
    const changed = entries.filter(([key, value]) => localStorage.getItem(key) !== value)
    const previous = changed.map(([key]) => [key, localStorage.getItem(key)] as const)
    try {
      for (const [key, value] of changed) localStorage.setItem(key, value)
    } catch (error) {
      for (const [key, value] of previous) {
        try {
          if (value === null) localStorage.removeItem(key)
          else localStorage.setItem(key, value)
        } catch {
          // Putting back an entry that was there before cannot need more room than it had.
        }
      }
      throw error
    }
    return Promise.resolve()
  },
}
