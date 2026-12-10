import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { lookupDefinition } from '../src/lib/dictionary.ts'
import { definitionLevel, glossLevel, parseDefinitionLevels, UNLISTED } from '../src/lib/definition-level.ts'
import { GRAMMAR_WORDS } from '../src/lib/grammar-words.ts'
import { CEFR_LEVELS } from '../src/types.ts'

// The npm script rebuilds these shards from the bundled WordNet data before the tests run.
const shards = new Map()
async function loadBundled(name) {
  if (!shards.has(name)) {
    shards.set(name, JSON.parse(readFileSync(new URL(`../public/dictionary/${name}.json`, import.meta.url), 'utf8')))
  }
  return shards.get(name)
}

const level = (name) => CEFR_LEVELS.indexOf(name)

test('a definition is as hard as the hardest word it uses', () => {
  assert.equal(glossLevel('a big dog'), level('A1'))
  assert.equal(glossLevel('a device that produces electricity'), level('B1'))
  // Grammar words, names after the first word, and WordNet's usage notes in parentheses are left out.
  assert.equal(glossLevel('(of persons) the day after Friday'), level('A1'))
  assert.equal(glossLevel('massive plantigrade carnivorous mammal'), UNLISTED)
})

test('A1 readers get A2 definitions', () => {
  assert.equal(definitionLevel('A1'), level('A2'))
  assert.equal(definitionLevel('A2'), level('A2'))
  assert.equal(definitionLevel('C1'), level('C1'))
})

test('stored levels are read back with their simpler definition', () => {
  assert.deepEqual(parseDefinitionLevels('2'), { level: 2, simpler: undefined })
  assert.deepEqual(parseDefinitionLevels('6|0|n|dog'), { level: 6, simpler: { level: 0, text: 'A kind of dog.' } })
  assert.deepEqual(parseDefinitionLevels(undefined), { level: UNLISTED })
})

test('the learner definitions use A1 and A2 words', () => {
  const learner = JSON.parse(readFileSync(new URL('../data/dictionary/learner-senses.json', import.meta.url), 'utf8'))
  for (const [word, entries] of Object.entries(learner)) {
    for (const entry of entries) {
      if (entry.gloss) assert.ok(glossLevel(entry.gloss) <= level('A2'), `${word}: ${entry.gloss}`)
    }
  }
  for (const [word, gloss] of Object.entries(GRAMMAR_WORDS)) {
    assert.ok(glossLevel(gloss) <= level('A2'), `${word}: ${gloss}`)
  }
})

// "poodle" is "an intelligent dog with a heavy curly solid-colored coat that is usually clipped".
test('a harder definition gives way to a simpler one at the reader\'s level, then the exact one', async () => {
  const exact = await lookupDefinition('poodle', loadBundled)
  assert.ok(exact.ok && !exact.aboveLevel)
  const simple = await lookupDefinition('poodle', loadBundled, { level: 'A2' })
  assert.deepEqual(simple, { ok: true, text: `A kind of dog. More exactly: ${exact.text}` })
  assert.deepEqual(await lookupDefinition('poodle', loadBundled, { level: 'A1' }), simple)
  assert.deepEqual(await lookupDefinition('poodle', loadBundled, { level: 'C2' }), exact)
})

test('a definition with no simpler version at the reader\'s level says it is above it', async () => {
  // "relic": "an antiquity that has survived from the distant past".
  const result = await lookupDefinition('relic', loadBundled, { level: 'A2' })
  assert.equal(result.ok && result.aboveLevel, 'A2')
  const exact = await lookupDefinition('relic', loadBundled)
  assert.ok(result.ok && result.text.endsWith(exact.text))
})

test('a definition already at the reader\'s level is shown as it is', async () => {
  // "battery" is "a device that produces electricity", a B1 definition.
  const exact = await lookupDefinition('battery', loadBundled)
  assert.deepEqual(await lookupDefinition('battery', loadBundled, { level: 'B1' }), exact)
  assert.deepEqual(await lookupDefinition('his', loadBundled, { level: 'A1' }), { ok: true, text: GRAMMAR_WORDS.his })
})

test('a simpler definition never uses a word in a sense learners do not know', async () => {
  // WordNet's synonyms for these are "pen" (a noun for learners), "green" (its second sense, a
  // village green), and "yard" (slang).
  for (const word of ['write', 'park', 'thousand']) {
    const result = await lookupDefinition(word, loadBundled, { level: 'A2' })
    assert.ok(result.ok && !/“(pen|green|yard)”/.test(result.text), `${word}: ${result.text}`)
  }
})
