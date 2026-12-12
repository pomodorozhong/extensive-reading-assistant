// Measures how many words get a definition at the reader's level (doc/level-definitions.md,
// "Coverage"): each distinct word of the starter stories, the debug fixtures, and the exam mockup's
// five articles, looked up at its first use as Story View does, at each Settings level.
//
//   node scripts/measure-level-coverage.mjs
//
// Run `node scripts/build-dictionary.mjs` first so the shards match the sources.
import fs from 'node:fs'
import { lookupDefinition } from '../src/lib/dictionary.ts'
import { tagPartsOfSpeech } from '../src/lib/part-of-speech.ts'
import { DEBUG_FIXTURES } from '../src/lib/debug-fixtures.ts'
import { STARTER_STORIES } from '../src/lib/starter-stories.ts'
import { tokenize } from '../src/lib/tokenize.ts'

const shards = new Map()
async function loadBundled(name) {
  if (!shards.has(name)) {
    shards.set(name, JSON.parse(fs.readFileSync(new URL(`../public/dictionary/${name}.json`, import.meta.url), 'utf8')))
  }
  return shards.get(name)
}

// The mockup's articles are `paragraphs:[ '...', '...' ]` arrays of single-quoted strings.
function mockupArticles() {
  const html = fs.readFileSync(new URL('../doc/design/exam-workflow-mockup/exam-workflow-prototype.html', import.meta.url), 'utf8')
  return [...html.matchAll(/paragraphs:\[([\s\S]*?)\]/g)].map(([, list]) =>
    [...list.matchAll(/'((?:\\.|[^'\\])*)'/g)].map(([, text]) => text.replace(/\\(.)/g, '$1')).join('\n\n'))
}

const texts = [...STARTER_STORIES, ...DEBUG_FIXTURES].map((story) => story.body).concat(mockupArticles())

// Each distinct word at its first use, with what Story View passes for it there.
const words = new Map()
for (const text of texts) {
  const tokens = tokenize(text)
  const lowercaseKeys = new Set(
    tokens.filter((token) => token.type === 'word' && token.value === token.value.toLowerCase()).map((token) => token.key),
  )
  const parts = tagPartsOfSpeech(text, tokens)
  tokens.forEach((token, index) => {
    if (token.type !== 'word' || words.has(token.key)) return
    words.set(token.key, { mayBeName: !lowercaseKeys.has(token.key), partOfSpeech: parts.get(index) })
  })
}

console.log(`${words.size} distinct words in ${texts.length} texts.\n`)
console.log('| Settings level | At the reader\'s level | Of which simpler | Above, with a note | No entry |')
console.log('|---|---|---|---|---|')
for (const level of ['A2', 'B1', 'B2', 'C1']) {
  let atLevel = 0
  let simpler = 0
  let above = 0
  let none = 0
  for (const [key, options] of words) {
    const result = await lookupDefinition(key, loadBundled, { ...options, level })
    if (!result.ok) none++
    else if (result.aboveLevel) above++
    else {
      atLevel++
      if (result.text.includes(' More exactly: ')) simpler++
    }
  }
  console.log(`| ${level} | ${atLevel} (${Math.round((100 * atLevel) / words.size)}%) | ${simpler} | ${above} | ${none} |`)
}
