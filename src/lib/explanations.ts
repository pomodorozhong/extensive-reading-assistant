import type { CefrLevel, Story } from '../types.ts'
import { sameDefinitionLevel } from './definition-level.ts'
import { lookupDefinition, NO_ENTRY, type DictionaryResult } from './dictionary.ts'
import { tagPartsOfSpeech, type PartOfSpeech } from './part-of-speech.ts'
import { tokenize } from './tokenize.ts'

/**
 * The text saved and shown for a found definition. When none was found at the reader's level, it
 * says so, so a harder definition never passes as a level-appropriate one (#14).
 */
export function explanationText(result: Extract<DictionaryResult, { ok: true }>): string {
  return result.aboveLevel ? `${result.text} (This uses words above ${result.aboveLevel}.)` : result.text
}

/** A story's explanations looked up again, with the part of speech each was looked up as. */
export type RefreshedExplanations = {
  explanations: Record<string, string>
  parts: Record<string, PartOfSpeech | null>
}

/**
 * Look up a story's saved explanations again for `level`, as Story View would. Each word keeps the
 * part of speech it was saved with, where the reader tapped it; a word saved before those were kept
 * uses its first use in the story. Only then is the story tagged, through `tags` when the caller
 * keeps its own tags. A word the dictionary no longer has keeps its explanation. Returns null if the
 * dictionary cannot be loaded, such as offline before it is cached, so the saved explanations are
 * kept as they are.
 */
export async function refreshExplanations(
  story: Story,
  level: CefrLevel,
  load?: (name: string) => Promise<Record<string, string>>,
  tags: () => Map<number, PartOfSpeech> = () => tagPartsOfSpeech(story.body, tokenize(story.body)),
): Promise<RefreshedExplanations | null> {
  const keys = Object.keys(story.explanations)
  if (keys.length === 0) return { explanations: {}, parts: {} }
  const saved = story.explanationParts ?? {}
  const tokens = tokenize(story.body)
  const firstUse = new Map<string, number>()
  const lowercaseKeys = new Set<string>()
  tokens.forEach((token, index) => {
    if (token.type !== 'word') return
    if (!firstUse.has(token.key)) firstUse.set(token.key, index)
    if (token.value === token.value.toLowerCase()) lowercaseKeys.add(token.key)
  })
  let tagged: Map<number, PartOfSpeech> | undefined
  const parts: Record<string, PartOfSpeech | null> = {}
  for (const key of keys) {
    if (Object.hasOwn(saved, key)) {
      parts[key] = saved[key]
      continue
    }
    // A saved word the story no longer has (edited text) has no sentence to tag.
    const index = firstUse.get(key)
    if (index === undefined) continue
    tagged ??= tags()
    parts[key] = tagged.get(index) ?? null
  }
  const results = await Promise.all(keys.map((key) => lookupDefinition(key, load, {
    mayBeName: !lowercaseKeys.has(key),
    partOfSpeech: parts[key] ?? undefined,
    level,
  })))
  const explanations: Record<string, string> = {}
  for (const [i, result] of results.entries()) {
    const key = keys[i]
    if (result.ok) explanations[key] = explanationText(result)
    else if (result.message === NO_ENTRY) explanations[key] = story.explanations[key]
    else return null
  }
  return { explanations, parts }
}

/** Whether a story's saved explanations were made for another level and should be looked up again. */
export function explanationsNeedRefresh(story: Story, level: CefrLevel): boolean {
  return Object.keys(story.explanations).length > 0 && !sameDefinitionLevel(story.explanationLevel, level)
}
