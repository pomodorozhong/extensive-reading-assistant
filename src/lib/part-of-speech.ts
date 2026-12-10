import nlp from 'compromise'
import type { Token } from './tokenize.ts'

/** WordNet's parts of speech: noun, verb, adjective, adverb. */
export type PartOfSpeech = 'n' | 'v' | 'a' | 'r'

type Term = { tags: string[]; offset: { start: number; length: number } }

// compromise's tag for a word in its sentence, in the order checked: "had a break" is a noun,
// "the committee needs to" a verb. Grammar words get no part of speech, and nor do names.
function partOfSpeech(tags: string[]): PartOfSpeech | undefined {
  if (tags.includes('ProperNoun') || tags.includes('Pronoun')) return undefined
  if (tags.includes('Verb')) return 'v'
  if (tags.includes('Adjective')) return 'a'
  if (tags.includes('Adverb')) return 'r'
  if (tags.includes('Noun')) return 'n'
  return undefined
}

/**
 * Tag each word token of `text` (as split by `tokenize`) with its part of speech in its sentence,
 * keyed by token index, so a lookup can pick the noun or the verb of a word such as "project".
 * Words compromise leaves untagged, or tags as names, are left out.
 */
export function tagPartsOfSpeech(text: string, tokens: readonly Token[]): Map<number, PartOfSpeech> {
  const terms: Term[] = nlp(text)
    .json({ offset: true })
    .flatMap((sentence: { terms: Term[] }) => sentence.terms)
  const tags = new Map<number, PartOfSpeech>()
  let offset = 0
  let next = 0
  tokens.forEach((token, index) => {
    const start = offset
    offset += token.value.length
    if (token.type !== 'word') return
    while (next < terms.length && terms[next].offset.start + terms[next].offset.length <= start) next++
    const term = terms[next]
    if (term && term.offset.start <= start) {
      const pos = partOfSpeech(term.tags)
      if (pos) tags.set(index, pos)
    }
  })
  return tags
}
