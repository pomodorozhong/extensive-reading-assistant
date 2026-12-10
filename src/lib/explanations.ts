import type { CefrLevel, Story } from '../types.ts'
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

/**
 * Look up a story's saved explanations again for `level`, as Story View would: each word at its
 * first use in the story, which picks its part of speech. A word the dictionary no longer has keeps
 * its explanation. Returns null if the dictionary cannot be loaded, such as offline before it is
 * cached, so the saved explanations are kept as they are.
 */
export async function refreshExplanations(
  story: Story,
  level: CefrLevel,
  load?: (name: string) => Promise<Record<string, string>>,
): Promise<Record<string, string> | null> {
  const keys = Object.keys(story.explanations)
  if (keys.length === 0) return {}
  const tokens = tokenize(story.body)
  const firstUse = new Map<string, number>()
  const lowercaseKeys = new Set<string>()
  tokens.forEach((token, index) => {
    if (token.type !== 'word') return
    if (!firstUse.has(token.key)) firstUse.set(token.key, index)
    if (token.value === token.value.toLowerCase()) lowercaseKeys.add(token.key)
  })
  let partsOfSpeech: Map<number, PartOfSpeech> | undefined
  const explanations: Record<string, string> = {}
  for (const key of keys) {
    const index = firstUse.get(key)
    // A saved word the story no longer has (edited text) has no sentence to tag.
    if (index !== undefined) partsOfSpeech ??= tagPartsOfSpeech(story.body, tokens)
    const result = await lookupDefinition(key, load, {
      mayBeName: !lowercaseKeys.has(key),
      partOfSpeech: index === undefined ? undefined : partsOfSpeech?.get(index),
      level,
    })
    if (result.ok) explanations[key] = explanationText(result)
    else if (result.message === NO_ENTRY) explanations[key] = story.explanations[key]
    else return null
  }
  return explanations
}

/** Whether a story's saved explanations were made for another level and should be looked up again. */
export function explanationsNeedRefresh(story: Story, level: CefrLevel): boolean {
  return Object.keys(story.explanations).length > 0 && story.explanationLevel !== level
}
