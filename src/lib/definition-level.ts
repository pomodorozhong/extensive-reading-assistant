import { CEFR_LEVELS, type CefrLevel } from '../types.ts'
import { classifyWord } from './cefr.ts'
import { GRAMMAR_WORDS } from './grammar-words.ts'
import { tokenize } from './tokenize.ts'

/** A word outside the bundled CEFR lists, counted as harder than C2. */
export const UNLISTED = CEFR_LEVELS.length

/**
 * How hard a definition is to read: the index in `CEFR_LEVELS` of the hardest word it uses, or
 * `UNLISTED`. Grammar words, single letters, names, and words in parentheses (WordNet's usage notes,
 * such as "(of persons)") are left out. The CEFR lists are approximate, so this is too.
 */
export function glossLevel(text: string): number {
  let hardest = 0
  let sentenceStart = true
  for (const token of tokenize(text.replace(/\([^)]*\)/gu, ' '))) {
    if (token.type !== 'word') {
      // A new sentence or a quotation starts with a capital that says nothing about the word.
      if (/[.!?"“]/u.test(token.value)) sentenceStart = true
      continue
    }
    // A capitalized word inside a sentence is a name ("Friday", "Britain"), not vocabulary.
    const name = !sentenceStart && /^\p{Lu}/u.test(token.value)
    sentenceStart = false
    if (name) continue
    const word = token.key.replace(/’/gu, "'")
    if (word.length < 2 || Object.hasOwn(GRAMMAR_WORDS, word)) continue
    const level = classifyWord(word)
    hardest = Math.max(hardest, level ? CEFR_LEVELS.indexOf(level) : UNLISTED)
    if (hardest === UNLISTED) break
  }
  return hardest
}

/**
 * The level definitions are chosen for: the reader's level, except that A1 readers get A2
 * definitions, since A1 words alone cannot explain most words ("a person", "a place", "something").
 */
export function definitionLevel(level: CefrLevel): number {
  return Math.max(CEFR_LEVELS.indexOf(level), CEFR_LEVELS.indexOf('A2'))
}

/** Whether two Settings levels get the same definitions, so a switch between them changes nothing. */
export function sameDefinitionLevel(a: CefrLevel | undefined, b: CefrLevel): boolean {
  return a !== undefined && definitionLevel(a) === definitionLevel(b)
}

/** A stored definition's level, and a simpler definition with its level when the build made one. */
export type DefinitionLevels = { level: number; simpler?: { level: number; text: string } }

// The sentence for each form of simpler definition the build stores, around an easier word.
const SIMPLER_FORMS: Record<string, (word: string) => string> = {
  s: (word) => `The same as “${word}”, or close to it.`,
  n: (word) => `A kind of ${word}.`,
  v: (word) => `To ${word} in a certain way.`,
}

/**
 * Read a shard's "word~" entry, written by scripts/build-dictionary.mjs: "level" or
 * "level|simplerLevel|form|word". No entry means the definition uses words outside the CEFR lists
 * and has no simpler version.
 */
export function parseDefinitionLevels(value: string | undefined): DefinitionLevels {
  if (!value) return { level: UNLISTED }
  const [level, simplerLevel, form, ...word] = value.split('|')
  const simpler = simplerLevel === undefined || !SIMPLER_FORMS[form]
    ? undefined
    : { level: Number(simplerLevel), text: SIMPLER_FORMS[form](word.join('|')) }
  return { level: Number(level), simpler }
}
