import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { lookupDefinition } from '../src/lib/dictionary.ts'
import { definitionLevel, glossLevel, parseDefinitionLevels, UNLISTED } from '../src/lib/definition-level.ts'
import { explanationsNeedRefresh, explanationText, refreshExplanations } from '../src/lib/explanations.ts'
import { GRAMMAR_WORDS } from '../src/lib/grammar-words.ts'
import { getStory, upsertStory, updateExplanations, updateWordExplanation, updateWordMark } from '../src/lib/storage.ts'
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
  // Grammar words, names inside a sentence, and WordNet's usage notes in parentheses are left out.
  assert.equal(glossLevel('(of persons) the day after Friday'), level('A1'))
  // A capital that starts a sentence or a quotation is not a name.
  assert.equal(glossLevel('Not many. Approximately ten.'), glossLevel('approximately'))
  assert.equal(glossLevel('as in “Approximately ten”'), glossLevel('approximately'))
  assert.equal(glossLevel('massive plantigrade carnivorous mammal'), UNLISTED)
})

test('A1 readers get A2 definitions', () => {
  assert.equal(definitionLevel('A1'), level('A2'))
  assert.equal(definitionLevel('A2'), level('A2'))
  assert.equal(definitionLevel('C1'), level('C1'))
})

test('switching between levels with the same definitions needs no refresh', () => {
  assert.equal(explanationsNeedRefresh(story({ poodle: 'old' }, 'A1'), 'A2'), false)
  assert.equal(explanationsNeedRefresh(story({ poodle: 'old' }, 'A2'), 'B1'), true)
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

test('a simpler definition is never the word\'s own base form', async () => {
  // "accompanied" shows the verb "accompany", whose synset has "accompany" as a word.
  const result = await lookupDefinition('accompanied', loadBundled, { level: 'A2' })
  assert.ok(result.ok && !/“accompany”/.test(result.text), result.text)
})

test('a simpler definition comes from the entry\'s own synset when its gloss is shared', async () => {
  // "a human limb" is the gloss of both "arm" and "leg".
  const result = await lookupDefinition('arm', loadBundled, { level: 'A2' })
  assert.ok(result.ok && !/“leg”/.test(result.text), result.text)
})

beforeEach(() => {
  const values = new Map()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, String(value)),
      removeItem: (key) => values.delete(key),
    },
  })
})

test('a definition above the reader\'s level says so when saved', () => {
  assert.equal(explanationText({ ok: true, text: 'a big dog' }), 'a big dog')
  assert.equal(explanationText({ ok: true, text: 'an antiquity', aboveLevel: 'A2' }), 'an antiquity (This uses words above A2.)')
})

function story(explanations, explanationLevel) {
  return {
    id: 'level-test', title: 'Test', body: 'The poodle found a relic. Zork smiled.', level: 'A2',
    createdAt: '2026-12-11T00:00:00.000Z', wordMarks: { poodle: 'unknown' }, explanations, explanationLevel,
  }
}

test('saved explanations are looked up again for a new level, and a word with no entry keeps its own', async () => {
  const saved = story({ poodle: 'old', relic: 'old', zork: 'made up' }, 'C2')
  assert.equal(explanationsNeedRefresh(saved, 'A2'), true)
  assert.equal(explanationsNeedRefresh(saved, 'C2'), false)
  assert.equal(explanationsNeedRefresh(story({}, undefined), 'A2'), false)
  const { explanations } = await refreshExplanations(saved, 'A2', loadBundled)
  assert.match(explanations.poodle, /^A kind of dog\. More exactly: /)
  assert.match(explanations.relic, /\(This uses words above A2\.\)$/)
  assert.equal(explanations.zork, 'made up')
})

test('a refresh keeps the part of speech each word was saved with', async () => {
  // "project" is a verb at its first use, but the reader tapped the noun.
  const saved = {
    ...story({ project: 'old' }, 'C2'),
    body: 'They project the film. The project was fun.',
    explanationParts: { project: 'n' },
  }
  let tagged = false
  const refreshed = await refreshExplanations(saved, 'C2', loadBundled, () => {
    tagged = true
    return new Map()
  })
  const noun = await lookupDefinition('project', loadBundled, { partOfSpeech: 'n', level: 'C2' })
  assert.equal(refreshed.explanations.project, explanationText(noun))
  const verb = await lookupDefinition('project', loadBundled, { partOfSpeech: 'v', level: 'C2' })
  assert.notEqual(noun.text, verb.text)
  assert.deepEqual(refreshed.parts, { project: 'n' })
  // With every part of speech saved, the story is not tagged at all.
  assert.equal(tagged, false)
})

test('saved explanations are kept when the dictionary cannot be loaded', async () => {
  const offline = () => Promise.reject(new Error('offline'))
  assert.equal(await refreshExplanations(story({ poodle: 'old' }, 'C2'), 'A2', offline), null)
})

test('a story keeps the level its explanations were looked up for, and its marks', () => {
  upsertStory(story({}, undefined))
  updateWordExplanation('level-test', 'poodle', 'A kind of dog.', 'A2', 'n')
  assert.equal(getStory('level-test').explanationLevel, 'A2')
  assert.deepEqual(getStory('level-test').explanationParts, { poodle: 'n' })
  updateWordMark('level-test', 'relic', 'unknown')
  updateExplanations('level-test', { explanations: { poodle: 'an intelligent dog' }, parts: { poodle: 'n' } }, 'C1')
  const next = getStory('level-test')
  assert.equal(next.explanationLevel, 'C1')
  assert.deepEqual(next.explanations, { poodle: 'an intelligent dog' })
  assert.deepEqual(next.wordMarks, { poodle: 'unknown', relic: 'unknown' })
})

test('one new lookup at another level leaves the story marked for a refresh', () => {
  upsertStory(story({ poodle: 'an A2 explanation' }, 'A2'))
  updateWordExplanation('level-test', 'relic', 'a C1 explanation', 'C1')
  assert.equal(getStory('level-test').explanationLevel, 'A2')
  assert.equal(explanationsNeedRefresh(getStory('level-test'), 'C1'), true)
  // At a level with the same definitions, the story's level stays current.
  updateWordExplanation('level-test', 'relic', 'an A1 explanation', 'A1')
  assert.equal(getStory('level-test').explanationLevel, 'A1')
  assert.deepEqual(getStory('level-test').explanationParts, { relic: null })
})
