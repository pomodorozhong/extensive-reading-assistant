import nlp from 'compromise'
import { classifyWord } from './cefr.ts'
import { PAST_OF } from './dictionary.ts'
import type { Token } from './tokenize.ts'

/**
 * WordNet's parts of speech: noun, verb, adjective, adverb; or `name` for a name in the story,
 * such as a character's.
 */
export type PartOfSpeech = 'n' | 'v' | 'a' | 'r' | 'name'

type Term = { normal: string; tags: string[]; offset: { start: number; length: number } }

// What the tagger says about one word token, and about the words around it. `afterHelper`: a
// helper verb or "to" comes just before it, perhaps with "not" between ("will not wound").
// `beforeFiniteVerb`: a verb other than a base form comes just after it ("May is").
type TermInfo = {
  tags: string[]
  first: boolean
  afterDeterminer: boolean
  beforeVerb: boolean
  afterHelper: boolean
  beforeFiniteVerb: boolean
}

function isHelper(term: Term | undefined): boolean {
  return Boolean(term && (term.tags.includes('Modal') || ['to', 'do', 'does', 'did'].includes(term.normal)))
}

// compromise's tag for a word in its sentence, in the order checked: "had a break" is a noun,
// "the committee needs to" a verb. Grammar words get no part of speech, and nor do other names.
function partOfSpeech(tags: string[]): PartOfSpeech | undefined {
  // A title such as "Mrs." or "Dr." is tagged as part of a person's name but has its own meaning.
  if (tags.includes('Person') && !tags.includes('Honorific')) return 'name'
  // A month is a noun, which keeps "in May" from the helper verb "may".
  if (tags.includes('Month')) return 'n'
  if (tags.includes('ProperNoun') || tags.includes('Pronoun')) return undefined
  // The small word of a phrasal verb ("sat down", "looked back") is also tagged a verb, but its
  // meaning is the ordinary one ("being or moving lower"), not the verb's ("drink down entirely").
  if (tags.includes('Particle')) return undefined
  if (tags.includes('Verb')) return 'v'
  if (tags.includes('Adjective')) return 'a'
  if (tags.includes('Adverb')) return 'r'
  if (tags.includes('Noun')) return 'n'
  return undefined
}

// The word without a possessive ending, so "Leo’s" counts as "Leo".
function nameKey(key: string): string {
  return key.replace(/['’]s$/u, '')
}

// Languages and nationalities, which a story writes with a capital in the middle of a sentence
// and before a verb as it does a name ("I think English is hard"). The tagger marks some of them
// (Demonym), but not English, and not the others every time.
const LANGUAGES = new Set([
  'african', 'afrikaans', 'american', 'amharic', 'arabic', 'asian', 'australian', 'bengali',
  'brazilian', 'british', 'bulgarian', 'burmese', 'canadian', 'cantonese', 'catalan', 'chinese',
  'croatian', 'czech', 'danish', 'dutch', 'egyptian', 'english', 'esperanto', 'estonian',
  'european', 'filipino', 'finnish', 'french', 'german', 'greek', 'gujarati', 'hausa', 'hawaiian',
  'hebrew', 'hindi', 'hungarian', 'icelandic', 'igbo', 'indian', 'indonesian', 'irish', 'italian',
  'japanese', 'javanese', 'kannada', 'khmer', 'korean', 'kurdish', 'lao', 'latin', 'latvian',
  'lithuanian', 'malay', 'malayalam', 'mandarin', 'maori', 'marathi', 'mexican', 'mongolian',
  'nepali', 'norwegian', 'pashto', 'persian', 'polish', 'portuguese', 'punjabi', 'romanian',
  'russian', 'sanskrit', 'scottish', 'serbian', 'sinhala', 'slovak', 'somali', 'spanish',
  'swahili', 'swedish', 'swiss', 'tagalog', 'tamil', 'telugu', 'thai', 'tibetan', 'turkish',
  'ukrainian', 'urdu', 'vietnamese', 'welsh', 'xhosa', 'yoruba', 'zulu',
])

// A sentence start that may be a name: a singular noun, which seldom starts a sentence without
// "the" or "a". Plurals ("Elephants eat grass"), uncountable words ("Water flows"), and "-ing"
// words ("Gardening takes time", which the tagger calls singular) often do; a word the tagger
// does not call a noun at all ("Volunteers", a verb to it) does not count either.
function countsAsNameStart(key: string, tags: string[]): boolean {
  return tags.includes('Noun') && !tags.some((tag) => ['Plural', 'Uncountable', 'Gerund'].includes(tag)) &&
    !(key.length > 4 && key.endsWith('ing'))
}

// compromise knows common first names (Sam, Elena) but not all (Max, Leo). A word is also taken
// as a name when the story only writes it with a capital, never after "the" or "a", and just
// before a verb ("Max jumps", "Leo sat"), unless the tagger calls it a place, an organization, a
// date, or a nationality, or it is a language. It must also be in the middle of a sentence at
// least once, or else start two sentences before a verb ("Max is a dog. Max likes the park."):
// a singular noun seldom starts a sentence without "the" or "a", but an everyday one can ("Rain
// fell"), so neither A1 words nor the starts countsAsNameStart turns away count that way.
function storyNames(tokens: readonly Token[], terms: Map<number, TermInfo>): Set<string> {
  const lowercase = new Set<string>()
  const evidence = new Map<string, { middle: boolean; beforeVerb: boolean; starts: number; excluded: boolean }>()
  terms.forEach((term, index) => {
    const token = tokens[index]
    if (token.type !== 'word') return
    const key = nameKey(token.key)
    if (token.value === token.value.toLowerCase()) {
      lowercase.add(key)
      return
    }
    const seen = evidence.get(key) ?? { middle: false, beforeVerb: false, starts: 0, excluded: LANGUAGES.has(key) }
    seen.middle ||= !term.first
    seen.beforeVerb ||= term.beforeVerb
    if (term.first && term.beforeVerb && countsAsNameStart(key, term.tags)) seen.starts++
    seen.excluded ||= term.afterDeterminer ||
      term.tags.some((tag) => ['Place', 'Organization', 'Date', 'Demonym'].includes(tag))
    evidence.set(key, seen)
  })
  const names = new Set<string>()
  evidence.forEach((seen, key) => {
    if (lowercase.has(key) || !seen.beforeVerb || seen.excluded) return
    if (seen.middle || (seen.starts >= 2 && classifyWord(key) !== 'A1')) names.add(key)
  })
  return names
}

/**
 * Tag each word token of `text` (as split by `tokenize`) with its part of speech in its sentence,
 * keyed by token index, so a lookup can pick the noun or the verb of a word such as "project",
 * and show a character's name as a name. Words compromise leaves untagged are left out.
 */
export function tagPartsOfSpeech(text: string, tokens: readonly Token[]): Map<number, PartOfSpeech> {
  const sentences: Term[][] = nlp(text)
    .json({ offset: true })
    .map((sentence: { terms: Term[] }) => sentence.terms)
  const flat = sentences.flatMap((terms) =>
    terms.map((term, position) => ({
      ...term,
      first: position === 0,
      afterDeterminer: terms[position - 1]?.tags.includes('Determiner') ?? false,
      beforeVerb: terms[position + 1]?.tags.includes('Verb') ?? false,
      afterHelper: isHelper(terms[position - 1]) ||
        (Boolean(terms[position - 1]?.tags.includes('Negative')) && isHelper(terms[position - 2])),
      beforeFiniteVerb: Boolean(terms[position + 1]?.tags.includes('Verb') && !terms[position + 1]?.tags.includes('Infinitive')),
    })),
  )

  const terms = new Map<number, TermInfo>()
  let offset = 0
  let next = 0
  tokens.forEach((token, index) => {
    const start = offset
    offset += token.value.length
    if (token.type !== 'word') return
    while (next < flat.length && flat[next].offset.start + flat[next].offset.length <= start) next++
    const term = flat[next]
    if (term && term.offset.start <= start) terms.set(index, term)
  })

  const names = storyNames(tokens, terms)
  const tags = new Map<number, PartOfSpeech>()
  terms.forEach((term, index) => {
    const token = tokens[index]
    let pos = token.type === 'word' && names.has(nameKey(token.key)) ? 'name' : partOfSpeech(term.tags)
    if (token.type !== 'word') return
    // After a helper verb, "wound" and "fell" are base forms (injure, cut down), not the past of
    // "wind" and "fall", which the dictionary would give a verb: their own entry is shown instead.
    if (pos === 'v' && term.afterHelper && Object.hasOwn(PAST_OF, token.key)) pos = undefined
    // The tagger often misses the month: "in early May" is only a proper noun, and "May is my
    // favourite month" a helper verb, though a helper verb is followed by a base form ("May I").
    if (token.value === 'May' && pos !== 'name' && (!term.tags.includes('Modal') || term.beforeFiniteVerb)) pos = 'n'
    if (pos) tags.set(index, pos)
  })
  return tags
}
