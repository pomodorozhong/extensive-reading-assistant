import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { dictionaryForms, lookupDefinition } from '../src/lib/dictionary.ts'
import { GRAMMAR_WORDS } from '../src/lib/grammar-words.ts'
import { tagPartsOfSpeech } from '../src/lib/part-of-speech.ts'
import { tokenize } from '../src/lib/tokenize.ts'

// The npm script rebuilds these shards from the bundled WordNet data before the tests run.
const shards = new Map()
async function loadBundled(name) {
  if (!shards.has(name)) {
    shards.set(name, JSON.parse(readFileSync(new URL(`../public/dictionary/${name}.json`, import.meta.url), 'utf8')))
  }
  return shards.get(name)
}

async function gloss(key) {
  const first = key.charAt(0).toLowerCase()
  return (await loadBundled(/[a-z]/.test(first) ? first : '_'))[key]
}

// Checks that looking up `word` shows the bundled entry stored under `key`.
async function assertResolves(word, key, options) {
  const expected = await gloss(key)
  assert.ok(expected, `no bundled entry for ${key}`)
  assert.deepEqual(await lookupDefinition(word, loadBundled, options), { ok: true, text: expected }, word)
}

test('irregular verbs, plural nouns, and comparative adjectives resolve to their base entries', async () => {
  for (const [word, base] of [
    ['met', 'meet'],
    ['drank', 'drink'],
    ['children', 'child'],
    ['knives', 'knife'],
    ['happier', 'happy'],
    ['Children', 'child'],
    ["children's", 'child'],
  ]) {
    await assertResolves(word, base)
  }
})

// These surface forms have only a proper-noun or acronym entry (Ate the goddess, LED,
// the Sung dynasty), so the base verb must come first.
test('irregular past forms prefer the base verb over a proper-noun entry', async () => {
  for (const [word, base] of [
    ['ate', 'eat'],
    ['bade', 'bid'],
    ['drew', 'draw'],
    ['fed', 'feed'],
    ['led', 'lead'],
    ['lent', 'lend'],
    ['sung', 'sing'],
  ]) {
    await assertResolves(word, base)
  }
})

test('lookups that already succeeded keep the same entry', async () => {
  for (const [word, form] of [
    ['saw', 'see'],
    ['went', 'go'],
    ['cats', 'cat'],
    ['stories', 'story'],
    ['running', 'running'],
    ['garden', 'garden'],
    ['dog’s', 'dog'],
  ]) {
    await assertResolves(word, form)
  }
})

// These plurals have only a name entry (Banks the botanist, W. C. Fields), and the
// lemmatizer would map a real name to an unrelated word (James to jam).
test('a word met in lowercase prefers the base word over a name', async () => {
  for (const [word, base] of [
    ['banks', 'bank'],
    ['fields', 'field'],
    ['laws', 'law'],
    ['gates', 'gate'],
    ['windows', 'window'],
  ]) {
    await assertResolves(word, base, { mayBeName: false })
  }
})

// The old order tried "-es" first, so "notes" showed "not" and "bites" showed "bit".
test('plurals of words ending in e drop only the s', async () => {
  for (const [word, base] of [
    ['bites', 'bite'],
    ['notes', 'note'],
    ['games', 'game'],
    ['cones', 'cone'],
    ['boxes', 'box'],
    ['wishes', 'wish'],
  ]) {
    await assertResolves(word, base)
  }
})

test('a word that may be a name keeps its name entry', async () => {
  for (const [word, name] of [
    ['james', 'James'],
    ['mars', 'Mars'],
    ['kent', 'Kent'],
    ['banks', 'Banks'],
  ]) {
    await assertResolves(word, name)
  }
})

test('a name is still found for a lowercase word with no other entry', async () => {
  const load = async () => ({ Zork: 'a made-up name' })
  assert.deepEqual(await lookupDefinition('zork', load, { mayBeName: false }), { ok: true, text: 'a made-up name' })
})

test('a word whose best sense is a name keeps its ordinary sense too', async () => {
  await assertResolves('august', 'August')
  await assertResolves('august', 'august', { mayBeName: false })
  assert.notEqual(await gloss('august'), await gloss('August'))
})

// WordNet's fallbacks sent these to unrelated entries: "his" to "hi", "me" to Maine, "can" to
// preserving food in a can, "its" to "it".
test('grammar words show their learner gloss before any other form', async () => {
  for (const word of ['his', 'its', 'me', 'us', 'can', 'could', 'will', 'may', 'who', 'is', 'been']) {
    assert.deepEqual(await lookupDefinition(word, loadBundled), { ok: true, text: GRAMMAR_WORDS[word] }, word)
  }
})

test('grammar words with no WordNet entry are found, whatever their case or apostrophe', async () => {
  const noShards = () => Promise.reject(new Error('no shard should be loaded'))
  for (const [word, key] of [['my', 'my'], ['That', 'that'], ['for', 'for'], ['Who’s', "who's"], ['isn’t', "isn't"], ["Don't", "don't"]]) {
    assert.deepEqual(await lookupDefinition(word, noShards), { ok: true, text: GRAMMAR_WORDS[key] }, word)
  }
})

test('grammar glosses are keyed by the lowercase spelling with a straight apostrophe', () => {
  for (const [key, gloss] of Object.entries(GRAMMAR_WORDS)) {
    assert.match(key, /^[a-z]+(?:'[a-z]+)?$/, key)
    assert.match(gloss, /^[A-Z"].*[.!?]\)?$/, key)
  }
})

// WordNet's first sense for these is rare for a learner: "new" was "not of long duration" and
// "battery" a group of guns. data/dictionary/learner-senses.json picks the everyday one.
test('everyday words show their learner meaning, and inflected forms find it too', async () => {
  for (const [word, meaning] of [
    ['new', /not there before/],
    ['battery', /produces electricity/],
    ['bank', /financial institution/],
    ['took', /carry it or bring it/],
    ['plants', /grows in the ground/],
    ['station', /trains or buses/],
  ]) {
    const result = await lookupDefinition(word, loadBundled, { mayBeName: false })
    assert.ok(result.ok && meaning.test(result.text), `${word}: ${result.text ?? result.message}`)
  }
})

test('a learner meaning leaves a name entry as it is', async () => {
  await assertResolves('Banks', 'Banks')
  assert.notEqual(await gloss('Banks'), await gloss('bank'))
})

// The base word's ordinary entry is a noun for these (a walk, hate, a name), so a past or
// "-ing" form showed the noun.
test('past and -ing forms with no entry of their own show the verb', async () => {
  for (const [word, verb] of [
    ['walked', 'walk@v'],
    ['hated', 'hate@v'],
    ['named', 'name@v'],
    ['questioned', 'question@v'],
    ['slid', 'slide@v'],
  ]) {
    await assertResolves(word, verb)
  }
})

// Their own WordNet entry was an adjective or noun a reader rarely means: "justified" was about
// page margins, "sounding" "appearing to be as specified".
test('-ed words and -ing adjectives show their verb unless the CEFR lists give them as adjectives or nouns', async () => {
  for (const [word, verb] of [['justified', 'justify@v'], ['sounding', 'sound@v'], ['maimed', 'maim@v']]) {
    const expected = (await gloss(verb)) ?? (await gloss(verb.replace('@v', '')))
    assert.deepEqual(await lookupDefinition(word, loadBundled), { ok: true, text: expected }, word)
  }
  for (const word of ['tired', 'interesting', 'building', 'funding', 'watching', 'rose', 'wound']) {
    await assertResolves(word, word)
  }
})

// The part of speech of each tapped word in its sentence, keyed by token index.
function tagged(text) {
  const tokens = tokenize(text)
  const tags = tagPartsOfSpeech(text, tokens)
  return Object.fromEntries(tokens.flatMap((token, index) => (tags.has(index) ? [[token.value, tags.get(index)]] : [])))
}

test('words are tagged with their part of speech in the sentence', () => {
  assert.deepEqual(tagged('We worked for an hour and then had a break.'), { worked: 'v', hour: 'n', then: 'r', had: 'v', break: 'n' })
  assert.equal(tagged('Leo sat alone, finishing his history project.').project, 'n')
  assert.equal(tagged('The committee therefore needs to examine it.').needs, 'v')
  assert.equal(tagged('I am tired.').tired, 'a')
})

// Without the sentence, "project" is "communicate vividly" and "break" "become separated into
// pieces", and "needs" reached an adverb.
test('a part of speech from the sentence picks the meaning', async () => {
  for (const [word, partOfSpeech, key] of [
    ['project', 'n', 'project@n'],
    ['break', 'n', 'break@n'],
    ['needs', 'v', 'need@v'],
    ['leaves', 'n', 'leaf@n'],
    ['hides', 'v', 'hide@v'],
  ]) {
    await assertResolves(word, key, { mayBeName: false, partOfSpeech })
  }
  // The noun "meeting" is not "meet", and "tired" keeps its adjective.
  await assertResolves('meeting', 'meeting', { partOfSpeech: 'n' })
  await assertResolves('tired', 'tired', { partOfSpeech: 'a' })
})

// The tagger reads "your email address" as a verb and "seventeen years old" as a noun.
test('a part of speech the learner list does not give a word leaves its learner meaning', async () => {
  await assertResolves('address', 'address', { partOfSpeech: 'v' })
  await assertResolves('old', 'old', { partOfSpeech: 'n' })
  await assertResolves('addressed', 'address@v', { partOfSpeech: 'v' })
})

// Looks `word` up at its first use in `text`, as Story View does when the reader taps it.
async function lookUpIn(text, word) {
  const tokens = tokenize(text)
  const index = tokens.findIndex((token) => token.value === word)
  assert.ok(index >= 0, `"${word}" is in "${text}"`)
  const lowercase = tokens.some((token) => token.type === 'word' && token.key === tokens[index].key && token.value === token.value.toLowerCase())
  return lookupDefinition(tokens[index].key, loadBundled, { mayBeName: !lowercase, partOfSpeech: tagPartsOfSpeech(text, tokens).get(index) })
}

async function assertResolvesIn(text, word, key) {
  const expected = await gloss(key)
  assert.ok(expected, `no bundled entry for ${key}`)
  assert.deepEqual(await lookUpIn(text, word), { ok: true, text: expected }, `${word} in "${text}"`)
}

// The tagger calls the small word of a phrasal verb a verb too, which gave "sat down" the verb
// "drink down entirely", "looked back" "be behind", and "stood up" and "gave up" "raise".
test('the small word of a phrasal verb keeps its ordinary meaning', async () => {
  for (const [text, word] of [
    ['We sat down.', 'down'],
    ['She looked back at the house.', 'back'],
    ['He stood up.', 'up'],
    ['She gave up.', 'up'],
    ['He turned off the light.', 'off'],
  ]) {
    assert.equal(tagged(text)[word], undefined, `${word} in "${text}" is not tagged a verb`)
    await assertResolvesIn(text, word, word)
  }
})

// "can", "will", "must", and "may" were always the helper verb, even in "a can of soda" and "in May".
test('a helper verb used as a noun or a month shows the noun', async () => {
  await assertResolvesIn('She opened a can of soda.', 'can', 'can@n')
  await assertResolvesIn('He wrote his will before he died.', 'will', 'will@n')
  await assertResolvesIn('It is a must.', 'must', 'must@n')
  await assertResolvesIn('The flowers bloom in May.', 'May', 'May')
  // Also in a story that writes "may" in lowercase too, where WordNet's "may" is a shrub.
  await assertResolvesIn('You may go. The flowers bloom in May.', 'May', 'May')
  // Where the tagger misses the month: a proper noun only, or a helper verb before "is".
  await assertResolvesIn('We met in early May.', 'May', 'May')
  await assertResolvesIn('It was a cold May morning.', 'May', 'May')
  await assertResolvesIn('May is my favourite month.', 'May', 'May')
  // As verbs they keep the learner meaning.
  for (const [text, word] of [['May I come in?', 'May'], ['May you be happy.', 'May'], ['You can swim.', 'can'], ['I will go.', 'will'], ['You must come.', 'must']]) {
    assert.deepEqual(await lookUpIn(text, word), { ok: true, text: GRAMMAR_WORDS[word.toLowerCase()] }, `${word} in "${text}"`)
  }
})

// "fell", "ground", and "wound" are also words of their own, which won over the verb they are the
// past of: "the leaves fell" was "cause to fall by delivering a blow".
test('past forms spelled like another word show their verb when the sentence makes them one', async () => {
  await assertResolvesIn('The leaves fell.', 'fell', 'fall@v')
  await assertResolvesIn('He ground the coffee.', 'ground', 'grind@v')
  await assertResolvesIn('The road wound up the hill.', 'wound', 'wind@v')
  // As nouns they keep their own meaning.
  await assertResolvesIn('He sat on the ground.', 'ground', 'ground')
  await assertResolvesIn('He has a wound.', 'wound', 'wound')
  // After a helper verb they are base forms: to cut down a tree, and to injure (its own entry, the
  // noun, as the tags cannot be saved with the definition), not "descend" or "wind".
  await assertResolvesIn('They will fell the old oak.', 'fell', 'fell')
  await assertResolvesIn('They want to fell the tree.', 'fell', 'fell')
  await assertResolvesIn('The bullet will wound him.', 'wound', 'wound')
  await assertResolvesIn('It did not wound him.', 'wound', 'wound')
})

// WordNet's first Manchester is the city in New Hampshire; a letter from Manchester, England,
// means the English one.
test('the learner list can choose a name\'s entry', async () => {
  const result = await lookupDefinition('Manchester', loadBundled)
  assert.ok(result.ok && /England/.test(result.text), result.text)
})

// WordNet's entries for these were someone else: Max a drug's street name, Sam a missile, Leo an
// astrology sign. compromise knows Sam and Elena; Max and Leo are found by how the story uses them.
test('characters\' names in a story are tagged as names', () => {
  const story = 'Max is a puppy. I say, "Max, come here!" Max runs to me. Sam and Elena live in Italy. The Internet is big.'
  const tags = tagged(story)
  for (const name of ['Max', 'Sam', 'Elena']) assert.equal(tags[name], 'name', name)
  for (const word of ['Italy', 'Internet']) assert.notEqual(tags[word], 'name', word)
  assert.equal(tagged('Leo sat alone. "Who is there?" Leo asked.').Leo, 'name')
  // A title before a name keeps its own meaning.
  const titled = tagged('When Maya showed Mrs. Chen the note, Dr. Lee smiled.')
  assert.equal(titled.Chen, 'name')
  for (const title of ['Mrs', 'Dr']) assert.notEqual(titled[title], 'name', title)
})

// "I think English is hard" made English a name in this story, as Max is in "Then Max jumps".
test('languages and nationalities are not taken as names', async () => {
  for (const [text, word] of [
    ['I think English is hard.', 'English'],
    ['My friend speaks French well.', 'French'],
    ['I like it. Today Spanish is easy.', 'Spanish'],
    ['She learned Mandarin. Then Mandarin got easier.', 'Mandarin'],
    ['He speaks Tagalog and Swahili at home.', 'Swahili'],
  ]) {
    assert.notEqual(tagged(text)[word], 'name', `${word} in "${text}"`)
    assert.notEqual((await lookUpIn(text, word)).text, 'A name in this story.', `${word} in "${text}"`)
  }
})

// A name that only ever starts a sentence was WordNet's: Max a drug's street name, Leo an
// astrology sign.
test('a name that only starts sentences is taken as a name when it starts two before a verb', async () => {
  assert.equal(tagged('Max is a small dog. Max likes the park. Max runs fast.').Max, 'name')
  assert.deepEqual(await lookUpIn('Max is a small dog. Max likes the park.', 'Max'), { ok: true, text: 'A name in this story.' })
  assert.equal(tagged('Leo sat down. Leo smiled.').Leo, 'name')
  // Once is not enough, and an uncountable or A1 word at the start of sentences stays a word.
  assert.notEqual(tagged('Max is a small dog.').Max, 'name')
  assert.notEqual(tagged('Water flows. Water is cold.').Water, 'name')
  assert.notEqual(tagged('Rain fell. Rain kept falling.').Rain, 'name')
  // Nor do plurals and "-ing" words, which often start sentences without "the".
  assert.notEqual(tagged('Elephants are very big. Elephants eat grass all day.').Elephants, 'name')
  assert.notEqual((await lookUpIn('Elephants are very big. Elephants eat grass all day.', 'Elephants')).text, 'A name in this story.')
  for (const plural of ['Wolves', 'Dolphins', 'Tourists', 'Volunteers', 'Robots']) {
    assert.notEqual(tagged(`${plural} are here. ${plural} eat food.`)[plural], 'name', plural)
  }
  assert.notEqual(tagged('Gardening is relaxing. Gardening takes time.').Gardening, 'name')
})

test('a name is shown as a name only when the story never writes it in lowercase', async () => {
  assert.deepEqual(await lookupDefinition('max', loadBundled, { partOfSpeech: 'name' }), { ok: true, text: 'A name in this story.' })
  const ordinary = await lookupDefinition('rose', loadBundled, { mayBeName: false, partOfSpeech: 'name' })
  assert.notEqual(ordinary.text, 'A name in this story.')
})

test('existing candidates keep their order ahead of lemmatizer candidates', () => {
  assert.deepEqual(dictionaryForms('saw').slice(0, 2), ['see', 'saw'])
  assert.equal(dictionaryForms('met')[0], 'met')
  assert.ok(dictionaryForms('met').includes('meet'))
  assert.ok(dictionaryForms('knives').indexOf('knife') > dictionaryForms('knives').indexOf('knive'))
})

test('lookups request every needed shard at once and keep form order', async () => {
  const requested = []
  const resolvers = new Map()
  const load = (name) => {
    requested.push(name)
    return new Promise((resolve) => resolvers.set(name, resolve))
  }

  // "went" needs the g shard (for "go") and the w shard (for "went").
  const result = lookupDefinition('went', load)
  await Promise.resolve()
  assert.deepEqual(requested.sort(), ['g', 'w'])

  // The w shard answering first must not beat "go", which comes first in form order.
  resolvers.get('w')({ went: 'wrong entry' })
  resolvers.get('g')({ go: 'move or travel' })
  assert.deepEqual(await result, { ok: true, text: 'move or travel' })
})

test('a failed shard after the winning form does not fail the lookup', async () => {
  const load = (name) =>
    name === 'g' ? Promise.resolve({ go: 'move or travel' }) : Promise.reject(new Error('offline'))
  assert.deepEqual(await lookupDefinition('went', load), { ok: true, text: 'move or travel' })
})

test('a failed shard before any entry is found reports the error', async () => {
  const load = (name) =>
    name === 'g' ? Promise.reject(new Error('offline')) : Promise.resolve({ went: 'wrong entry' })
  assert.deepEqual(await lookupDefinition('went', load), { ok: false, message: 'offline' })
})

// The dictionary audit's reviewed sample (#59): every token must still show the gloss its
// verdict was given for, so a change to the dictionary is judged before it lands.
test('the audit sample shows the glosses its verdicts were given for', () => {
  const script = new URL('../scripts/audit-dictionary.mjs', import.meta.url).pathname
  assert.doesNotThrow(() => execFileSync(process.execPath, [script, '--check'], { stdio: 'pipe' }))
})
