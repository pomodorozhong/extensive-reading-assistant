import lemmatize from 'wink-lemmatizer'
import { GRAMMAR_WORDS } from './grammar-words.ts'
import type { PartOfSpeech } from './part-of-speech.ts'
import { definitionLevel, parseDefinitionLevels, type DefinitionLevels } from './definition-level.ts'
import { CEFR_LEVELS, type CefrLevel } from '../types.ts'

const IRREGULAR: Record<string, string> = {
  am: 'be',
  are: 'be',
  been: 'be',
  being: 'be',
  is: 'be',
  was: 'be',
  were: 'be',
  ate: 'eat',
  bade: 'bid',
  became: 'become',
  came: 'come',
  did: 'do',
  does: 'do',
  done: 'do',
  drew: 'draw',
  fed: 'feed',
  felt: 'feel',
  found: 'find',
  gave: 'give',
  given: 'give',
  gone: 'go',
  got: 'get',
  had: 'have',
  has: 'have',
  knew: 'know',
  known: 'know',
  led: 'lead',
  left: 'leave',
  lent: 'lend',
  made: 'make',
  ran: 'run',
  said: 'say',
  sat: 'sit',
  saw: 'see',
  seen: 'see',
  sung: 'sing',
  took: 'take',
  taken: 'take',
  thought: 'think',
  told: 'tell',
  went: 'go',
}

// Past forms spelled like another word: used only when the sentence makes them a verb, since
// "the ground" and "a wound" are nouns, and not after a helper verb (part-of-speech.ts), where
// "will wound" is to injure and "will fell" to cut down a tree.
// "lay" (also the present of "lay") and "rose" (which the tagger takes for the flower even in
// "the sun rose") are left out: the sentence's tags cannot tell them apart.
export const PAST_OF: Record<string, string> = {
  fell: 'fall',
  ground: 'grind',
  wound: 'wind',
}

// Helper verbs that are also everyday nouns ("a can of soda", "his will", "a must") or a month
// ("in May"): as nouns in their sentence, the entry to show instead of the grammar meaning. The
// month is the capitalized entry, since WordNet's lowercase "may" is a shrub.
const HELPER_NOUNS: Record<string, string> = {
  can: 'can@n',
  may: 'May',
  might: 'might',
  must: 'must@n',
  will: 'will@n',
}

const shardCache = new Map<string, Record<string, string>>()
const shardPromises = new Map<string, Promise<Record<string, string>>>()

function shardName(word: string): string {
  const first = word.charAt(0)
  return /[a-z]/.test(first) ? first : '_'
}

// Matches nameKey in scripts/build-dictionary.mjs: a gloss for a name ("Banks", the
// botanist) is stored under the word with its first letter capitalized.
function nameKey(form: string): string {
  return form.replace(/\p{Ll}/u, (letter) => letter.toUpperCase())
}

function unique(values: string[]): string[] {
  return [...new Set(values)]
}

function normalize(word: string): string {
  return word.toLowerCase().replace(/’/g, "'")
}

// A grammar word is answered by its own spelling only, before any other form, so "his"
// never reaches "hi" and "its" never reaches "it".
function grammarGloss(word: string): string | undefined {
  return Object.hasOwn(GRAMMAR_WORDS, normalize(word)) ? GRAMMAR_WORDS[normalize(word)] : undefined
}

// A past or "-ing" form, such as "named", "barked", "running", or "slid".
function isVerbForm(normalized: string): boolean {
  return (
    Boolean(IRREGULAR[normalized]) ||
    (normalized.endsWith('ed') && normalized.length > 4) ||
    (normalized.endsWith('ing') && normalized.length > 5) ||
    (!normalized.endsWith('s') && lemmatize.verb(normalized) !== normalized)
  )
}

// The forms to try for a verb, with "hate" before "hat" for "hated": a verb ending in consonant,
// vowel, consonant doubles its last letter ("hatted"). Matches baseVerb in the build script.
function verbStems(normalized: string, forms: string[]): string[] {
  const stem = /^(.+?)(?:ed|ing)$/.exec(normalized)?.[1]
  if (!stem || !/[^aeiou][aeiou][^aeiouwxy]$/.test(stem)) {
    return forms
  }
  return unique([`${stem}e`, ...forms])
}

// The forms to try for a part of speech from the sentence: the word and its lemma as that part
// of speech, so the noun "leaves" is "leaf" and the noun "meeting" is not "meet".
function partForms(normalized: string, forms: string[], partOfSpeech: PartOfSpeech): string[] {
  const base = normalized.endsWith("'s") ? normalized.slice(0, -2) : normalized
  switch (partOfSpeech) {
    case 'v':
      return unique([IRREGULAR[normalized] ?? PAST_OF[normalized], normalized, lemmatize.verb(base), ...verbStems(normalized, forms)].filter(Boolean))
    case 'n':
      return unique([normalized, base, lemmatize.noun(base)])
    case 'a':
      return unique([normalized, lemmatize.adjective(base)])
    case 'r':
      return [normalized]
    case 'name':
      return []
  }
}

export function dictionaryForms(word: string): string[] {
  const normalized = normalize(word)
  const forms: string[] = []

  if (IRREGULAR[normalized]) {
    forms.push(IRREGULAR[normalized])
  }

  forms.push(normalized)

  if (normalized.endsWith("'s") && normalized.length > 3) {
    forms.push(normalized.slice(0, -2))
  }

  if (normalized.endsWith('ies') && normalized.length > 4) {
    forms.push(`${normalized.slice(0, -3)}y`)
  }

  const esStem = normalized.endsWith('es') && normalized.length > 3 ? normalized.slice(0, -2) : ''
  const sStem = normalized.endsWith('s') && !normalized.endsWith('ss') && normalized.length > 2
    ? normalized.slice(0, -1)
    : ''
  // "-es" is a plural ending only after s, x, z, ch, sh, or o, so "gates" tries "gate"
  // before "gat".
  if (/(s|x|z|ch|sh|o)$/.test(esStem)) {
    forms.push(esStem, sStem)
  } else {
    forms.push(sStem, esStem)
  }

  if (normalized.endsWith('ing') && normalized.length > 5) {
    const stem = normalized.slice(0, -3)
    forms.push(stem, `${stem}e`)
    if (stem.length > 1 && stem.at(-1) === stem.at(-2)) {
      forms.push(stem.slice(0, -1))
    }
  }

  if (normalized.endsWith('ed') && normalized.length > 4) {
    const stem = normalized.slice(0, -2)
    forms.push(stem, `${stem}e`, normalized.slice(0, -1))
    if (stem.length > 1 && stem.at(-1) === stem.at(-2)) {
      forms.push(stem.slice(0, -1))
    }
  }

  // Lemmatizer forms come last so every lookup that already succeeded keeps its definition.
  const base = normalized.endsWith("'s") ? normalized.slice(0, -2) : normalized
  forms.push(lemmatize.verb(base), lemmatize.noun(base), lemmatize.adjective(base))

  return unique(forms.filter(Boolean))
}

async function loadShard(name: string): Promise<Record<string, string>> {
  const cached = shardCache.get(name)
  if (cached) {
    return cached
  }

  const pending = shardPromises.get(name)
  if (pending) {
    return pending
  }

  const request = fetch(`${import.meta.env.BASE_URL}dictionary/${name}.json`)
    .then(async (response) => {
      if (!response.ok) {
        throw new Error(`Dictionary data could not be loaded (${response.status}).`)
      }
      const data = (await response.json()) as Record<string, string>
      shardCache.set(name, data)
      shardPromises.delete(name)
      return data
    })
    .catch((error: unknown) => {
      shardPromises.delete(name)
      throw error
    })

  shardPromises.set(name, request)
  return request
}

/** The message for a word the dictionary has no entry for, as opposed to a failure to load it. */
export const NO_ENTRY = 'No dictionary entry for this word.'

export type DictionaryResult =
  // `aboveLevel` is set when no definition at the reader's level was found, so the text uses
  // words above it and must say so rather than pass as level-appropriate.
  | { ok: true; text: string; aboveLevel?: CefrLevel }
  | { ok: false; message: string }

export type LookupOptions = {
  // False when the reader met the word in lowercase, so it is not a name: every form's
  // ordinary entry then comes before any name ("banks" finds "bank", not Banks).
  mayBeName?: boolean
  // The word's part of speech in its sentence, when known: each form's meaning as that part of
  // speech ("project@n") then comes first.
  partOfSpeech?: PartOfSpeech
  // The reader's CEFR level from Settings: a definition with harder words gives way to a simpler
  // one the build made, when there is one (#14). Without it, the ordinary definition is shown.
  level?: CefrLevel
}

// The definition for the reader's level. A gloss with harder words gives way to the simpler one the
// build stored, at the reader's level or at least easier, followed by the exact gloss, since a
// broader word alone ("a kind of period" for "week") can lose the meaning.
function atLevel(gloss: string, levels: DefinitionLevels, level: CefrLevel): DictionaryResult {
  const target = definitionLevel(level)
  if (levels.level <= target) return { ok: true, text: gloss }
  const simpler = levels.simpler
  if (simpler && simpler.level <= target) return { ok: true, text: `${simpler.text} More exactly: ${gloss}` }
  if (simpler) return { ok: true, text: `${simpler.text} More exactly: ${gloss}`, aboveLevel: CEFR_LEVELS[target] }
  return { ok: true, text: gloss, aboveLevel: CEFR_LEVELS[target] }
}

export async function lookupDefinition(
  word: string,
  load: (name: string) => Promise<Record<string, string>> = loadShard,
  { mayBeName = true, partOfSpeech, level }: LookupOptions = {},
): Promise<DictionaryResult> {
  const helperNoun = partOfSpeech === 'n' && Object.hasOwn(HELPER_NOUNS, normalize(word)) ? HELPER_NOUNS[normalize(word)] : undefined
  const grammar = helperNoun ? undefined : grammarGloss(word)
  if (grammar) {
    return { ok: true, text: grammar }
  }

  // WordNet's entry for a character's name is someone else's: Max was "street names for gamma
  // hydroxybutyrate" and Leo an astrology sign. A name the story only capitalizes is shown as one.
  if (partOfSpeech === 'name' && mayBeName) {
    return { ok: true, text: 'A name in this story.' }
  }

  const forms = dictionaryForms(word)

  // Start every shard the forms need at once, then read them in form order so the
  // first form with an entry still wins.
  const shards = new Map<string, Promise<Record<string, string>>>()
  for (const form of forms) {
    const name = shardName(form)
    if (!shards.has(name)) {
      const request = load(name)
      // A shard after the winning form may fail without ever being awaited.
      request.catch(() => {})
      shards.set(name, request)
    }
  }

  // A past or "-ing" form with no entry of its own tries each form's verb meaning ("name@v")
  // before the form's ordinary entry, which may be a noun: "named" is the verb, not "a language
  // unit". The build stores "word@v" only for words whose ordinary entry is not a verb.
  const normalized = normalize(word)
  const afterSurface = forms.indexOf(normalized) + 1
  const verbKeys = isVerbForm(normalized) ? verbStems(normalized, forms).map((form) => `${form}@v`) : []
  const ordinary = [...forms.slice(0, afterSurface), ...verbKeys, ...forms.slice(afterSurface)]
  const partKeys = [
    ...(helperNoun ? [helperNoun] : []),
    ...(partOfSpeech ? partForms(normalized, forms, partOfSpeech).map((form) => `${form}@${partOfSpeech}`) : []),
  ]

  // A name is tried right after its form, or only once no form has an ordinary entry.
  const keys = mayBeName
    ? [...partKeys, ...ordinary.flatMap((form) => (form.includes('@') ? [form] : [nameKey(form), form]))]
    : [...partKeys, ...ordinary, ...forms.map(nameKey)]

  try {
    for (const [index, key] of keys.entries()) {
      const shard = await shards.get(shardName(key.toLowerCase()))!
      const gloss = shard[key]
      // A word in the learner list takes a part of speech from the sentence only when the list
      // gives it one ("break@" is "vn"), so a tagger mistake cannot undo a learner meaning.
      const [form] = key.split('@')
      const learnerParts = shard[`${form}@`]
      if (gloss && !(index < partKeys.length && learnerParts && !learnerParts.includes(partOfSpeech!))) {
        return level ? atLevel(gloss, parseDefinitionLevels(shard[`${key}~`]), level) : { ok: true, text: gloss }
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Dictionary data could not be loaded.'
    return { ok: false, message }
  }

  return { ok: false, message: NO_ENTRY }
}

/** Resolves when the browser is idle, or after a short wait where it cannot say. */
export function whenIdle(): Promise<void> {
  return new Promise((resolve) => {
    if ('requestIdleCallback' in window) {
      requestIdleCallback(() => resolve(), { timeout: 2000 })
    } else {
      setTimeout(resolve, 200)
    }
  })
}

// Loads the shards a story's words may need during idle time, one at a time, so the
// first lookup does not wait on the network. Returns a function that stops it.
export function preloadShards(words: Iterable<string>): () => void {
  const names = new Set<string>()
  for (const word of words) {
    if (!grammarGloss(word)) {
      dictionaryForms(word).forEach((form) => names.add(shardName(form)))
    }
  }

  let stopped = false
  void (async () => {
    for (const name of names) {
      await whenIdle()
      if (stopped) return
      try {
        await loadShard(name)
      } catch {
        // A failed preload is retried by the lookup that needs the shard.
      }
    }
  })()

  return () => {
    stopped = true
  }
}
