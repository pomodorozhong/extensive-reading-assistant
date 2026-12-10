import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const wordnetRoot = path.dirname(require.resolve('wordnet/package.json'))
const dbDir = path.join(wordnetRoot, 'db')
const outDir = path.join(process.cwd(), 'public', 'dictionary')
const learnerSensesPath = path.join(process.cwd(), 'data', 'dictionary', 'learner-senses.json')
const cefrPaths = ['cefrj-vocabulary-profile-1.5.csv', 'octanove-vocabulary-profile-c1c2-1.0.csv'].map((file) =>
  path.join(process.cwd(), 'data', 'cefr', file),
)

const POS_FILES = [
  { index: 'index.noun', data: 'data.noun', pos: 'n' },
  { index: 'index.verb', data: 'data.verb', pos: 'v' },
  { index: 'index.adj', data: 'data.adj', pos: 'a' },
  { index: 'index.adv', data: 'data.adv', pos: 'r' },
]

function parseGloss(line) {
  const pipe = line.indexOf('|')
  if (pipe < 0) {
    return ''
  }
  return line
    .slice(pipe + 1)
    .trim()
    .split(';')[0]
    .trim()
    .replace(/^["']|["']$/g, '')
}

// Returns each synset's gloss and the lowercased words it spells with a capital, such
// as "banks" for the synset of Sir Joseph Banks.
function loadGlosses(filePath, pos) {
  const glosses = new Map()
  const text = fs.readFileSync(filePath, 'utf8')
  for (const line of text.split('\n')) {
    if (!line || line.startsWith(' ')) {
      continue
    }
    const offset = Number.parseInt(line.slice(0, 8), 10)
    if (Number.isNaN(offset)) {
      continue
    }
    const gloss = parseGloss(line)
    if (gloss) {
      const parts = line.split(' ')
      const wordCount = Number.parseInt(parts[3], 16)
      const capitalized = new Set()
      for (let i = 0; i < wordCount; i++) {
        const word = parts[4 + 2 * i].replace(/\(.*\)$/, '')
        if (/\p{Lu}/u.test(word)) {
          capitalized.add(word.toLowerCase())
        }
      }
      glosses.set(`${pos}:${offset}`, { gloss, capitalized })
    }
  }
  return glosses
}

function parseIndexLine(line) {
  if (!line || line.startsWith(' ')) {
    return null
  }
  const parts = line.split(' ')
  const lemma = parts[0]
  const pos = parts[1]
  const synsetCount = Number.parseInt(parts[2], 10)
  const pointerCount = Number.parseInt(parts[3], 10)
  const synsetOffsets = parts.slice(6 + pointerCount, 6 + pointerCount + synsetCount).map(Number)
  const tagSenseCount = Number.parseInt(parts[5 + pointerCount], 10)
  if (!lemma || synsetOffsets.length === 0 || synsetOffsets.some(Number.isNaN)) {
    return null
  }
  return { lemma, pos, synsetOffsets, tagSenseCount: Number.isNaN(tagSenseCount) ? 0 : tagSenseCount }
}

const glossByOffset = new Map()
for (const file of POS_FILES) {
  const fileGlosses = loadGlosses(path.join(dbDir, file.data), file.pos)
  for (const [key, value] of fileGlosses) {
    glossByOffset.set(key, value)
  }
}

// Every sense of each word, in WordNet's order, keyed by word and part of speech ("bank:n").
/** @type {Map<string, string[]>} */
const sensesByWord = new Map()

/** @type {Map<string, { gloss: string, pos: string, score: number, name: boolean }>} */
const best = new Map()
// The most frequent sense that is not a name, for words whose best entry is one.
/** @type {Map<string, { gloss: string, pos: string, score: number }>} */
const bestCommon = new Map()

for (const file of POS_FILES) {
  const text = fs.readFileSync(path.join(dbDir, file.index), 'utf8')
  for (const line of text.split('\n')) {
    const parsed = parseIndexLine(line)
    if (!parsed) {
      continue
    }
    const synsets = parsed.synsetOffsets.map((offset) => glossByOffset.get(`${parsed.pos}:${offset}`))
    const first = synsets[0]
    if (!first) {
      continue
    }
    const key = parsed.lemma.replace(/_/g, ' ').toLowerCase()
    sensesByWord.set(`${key}:${parsed.pos}`, synsets.map((synset) => synset?.gloss ?? ''))
    const current = best.get(key)
    if (!current || parsed.tagSenseCount > current.score) {
      best.set(key, {
        gloss: first.gloss,
        pos: parsed.pos,
        score: parsed.tagSenseCount,
        name: first.capitalized.has(parsed.lemma),
      })
    }
    const common = synsets.find((synset) => synset && !synset.capitalized.has(parsed.lemma))
    const currentCommon = bestCommon.get(key)
    if (common && (!currentCommon || parsed.tagSenseCount > currentCommon.score)) {
      bestCommon.set(key, { gloss: common.gloss, pos: parsed.pos, score: parsed.tagSenseCount })
    }
  }
}

// A name's gloss is stored under the word with its first letter capitalized ("Banks"),
// so a lookup can pass over it for a word the reader met in lowercase.
function nameKey(word) {
  return word.replace(/\p{Ll}/u, (letter) => letter.toUpperCase())
}

/** @type {Map<string, Record<string, string>>} */
const shards = new Map()
function addEntry(word, key, gloss) {
  const first = word.charAt(0)
  const shard = /[a-z]/.test(first) ? first : '_'
  if (!shards.has(shard)) {
    shards.set(shard, {})
  }
  shards.get(shard)[key] = gloss
}

// Each word's ordinary entry: the one shown for a word met in lowercase, which is not a name.
/** @type {Map<string, { gloss: string, pos: string }>} */
const ordinary = new Map()
for (const [word, { gloss, pos, name }] of best) {
  if (!name) {
    ordinary.set(word, { gloss, pos })
    continue
  }
  addEntry(word, nameKey(word), gloss)
  const common = bestCommon.get(word)
  if (common) {
    ordinary.set(word, { gloss: common.gloss, pos: common.pos })
  }
}

// WordNet's first sense is often not the one a learner meets (#59): "new" is "not of long
// duration" and "battery" a group of guns. data/dictionary/learner-senses.json names, for such
// words, a WordNet sense by part of speech and rank, or gives a short gloss of its own; the first
// entry for a word replaces its ordinary entry. A name's entry ("Banks") is left as it is.
const learnerSenses = new Map(Object.entries(JSON.parse(fs.readFileSync(learnerSensesPath, 'utf8'))))
function learnerGloss(word, entry) {
  if (entry.sense === undefined) {
    return entry.gloss
  }
  const gloss = sensesByWord.get(`${word}:${entry.pos}`)?.[entry.sense - 1]
  if (!gloss) {
    throw new Error(`learner-senses.json: "${word}" has no ${entry.pos} sense ${entry.sense} in WordNet`)
  }
  return gloss
}
for (const [word, [entry]] of learnerSenses) {
  // A capitalized key sets a name's entry: "Manchester" is the English city, not WordNet's first
  // sense, the city in New Hampshire.
  if (word !== word.toLowerCase()) {
    addEntry(word.toLowerCase(), word, learnerGloss(word.toLowerCase(), entry))
    continue
  }
  ordinary.set(word, { gloss: learnerGloss(word, entry), pos: entry.pos })
}

// A word's meaning as one part of speech: its learner entry for it, or WordNet's first sense.
function glossAs(word, pos) {
  const entry = learnerSenses.get(word)?.find((candidate) => candidate.pos === pos)
  return entry ? learnerGloss(word, entry) : sensesByWord.get(`${word}:${pos}`)?.[0]
}

// "-ed" forms with their own adjective or noun entry, and "-ing" forms with their own adjective
// entry, show their verb instead, since a reader mostly meets them as verbs: "justified" was
// "having words so spaced that lines have straight even margins", and "sounding" "appearing to be
// as specified". An "-ing" noun is left alone: it is often used as one ("its funding"), and its
// entry ("the act of observing") still explains the verb. Forms the bundled CEFR
// lists give as adjectives or nouns keep their own entry (tired, interesting, building, daunting).
const learnerNonVerbs = new Set()
for (const cefrPath of cefrPaths) {
  for (const line of fs.readFileSync(cefrPath, 'utf8').split('\n').slice(1)) {
    const [headwords, pos] = line.split(',')
    if (pos === 'adjective' || pos === 'noun') {
      headwords.split('/').forEach((headword) => learnerNonVerbs.add(headword.toLowerCase()))
    }
  }
}

function baseVerb(word) {
  const match = /^(.+?)(ed|ing)$/.exec(word)
  if (!match || word.length < 5) {
    return undefined
  }
  const stem = match[1]
  // A verb ending in consonant, vowel, consonant doubles the last letter ("hat", "hatted"), so
  // "hated" is "hate" before "hat". Matches verbStems in src/lib/dictionary.ts.
  const candidates = /[^aeiou][aeiou][^aeiouwxy]$/.test(stem) ? [`${stem}e`, stem] : [stem, `${stem}e`]
  if (stem.length > 1 && stem.at(-1) === stem.at(-2)) candidates.push(stem.slice(0, -1))
  if (match[2] === 'ed' && stem.endsWith('i')) candidates.push(`${stem.slice(0, -1)}y`)
  if (match[2] === 'ing' && stem.endsWith('y')) candidates.push(`${stem.slice(0, -1)}ie`)
  return candidates.find((candidate) => sensesByWord.has(`${candidate}:v`))
}

for (const [word, entry] of ordinary) {
  if (entry.pos === 'v' || sensesByWord.has(`${word}:v`) || learnerNonVerbs.has(word) || learnerSenses.has(word)) {
    continue
  }
  if (word.endsWith('ing') && entry.pos === 'n') {
    continue
  }
  const base = baseVerb(word)
  if (base) {
    addEntry(word, `${word}@${entry.pos}`, entry.gloss)
    ordinary.set(word, { gloss: glossAs(base, 'v'), pos: 'v' })
  }
}

// A word with more than one part of speech keeps its meaning as each under "word@n", "word@v",
// "word@a", and "word@r", so a lookup that knows the part of speech from the sentence can pick
// it ("a history project" is the noun), and a past or "-ing" form finds the verb ("named"
// reaches "name" the verb, not the noun).
for (const [word, { gloss }] of ordinary) {
  addEntry(word, word, gloss)
  const learnerParts = learnerSenses.get(word)?.map((entry) => entry.pos) ?? []
  const parts = POS_FILES.map((file) => file.pos).filter(
    (pos) => sensesByWord.has(`${word}:${pos}`) || learnerParts.includes(pos),
  )
  if (parts.length > 1) {
    parts.forEach((pos) => addEntry(word, `${word}@${pos}`, glossAs(word, pos)))
  }
  // A word in learner-senses.json lists the parts of speech its entries give ("break@": "vn"). A
  // part of speech from the sentence picks only among these, since the tagger is sometimes wrong
  // ("your email address" as a verb) and the learner meaning is the safer guess.
  if (learnerParts.length > 0) {
    addEntry(word, `${word}@`, learnerParts.join(''))
  }
}

fs.mkdirSync(outDir, { recursive: true })
for (const file of fs.readdirSync(outDir)) {
  if (file.endsWith('.json')) {
    fs.unlinkSync(path.join(outDir, file))
  }
}

let words = 0
for (const [shard, entries] of shards) {
  words += Object.keys(entries).length
  fs.writeFileSync(path.join(outDir, `${shard}.json`), JSON.stringify(entries))
}

console.log(`Wrote ${words} WordNet glosses into ${shards.size} files in ${path.relative(process.cwd(), outDir)}`)
