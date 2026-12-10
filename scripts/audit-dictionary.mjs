// Re-runs the dictionary audit's reviewed sample (doc/dictionary-audit-sample.tsv) against the
// current dictionary, as Story View looks words up, and reports the share of bad lookups.
//
//   node scripts/audit-dictionary.mjs           report rows whose gloss changed, and the rates
//   node scripts/audit-dictionary.mjs --write   also record the new glosses in the sample file
//   node scripts/audit-dictionary.mjs --check   exit with an error if any gloss changed (for tests)
//
// The sample keeps the audit's verdicts in `verdict` and the latest ones in `verdict after`. A row
// whose gloss changed since its verdict was given is written with `verdict after` set to `?`, to be
// judged again by reading the gloss against the sentence. Run `node scripts/build-dictionary.mjs`
// first so the shards match the sources.
import fs from 'node:fs'
import { lookupDefinition } from '../src/lib/dictionary.ts'
import { tagPartsOfSpeech } from '../src/lib/part-of-speech.ts'
import { DEBUG_FIXTURES } from '../src/lib/debug-fixtures.ts'
import { STARTER_STORIES } from '../src/lib/starter-stories.ts'
import { tokenize } from '../src/lib/tokenize.ts'

const samplePath = new URL('../doc/dictionary-audit-sample.tsv', import.meta.url)
const write = process.argv.includes('--write')
const check = process.argv.includes('--check')

const shards = new Map()
async function loadBundled(name) {
  if (!shards.has(name)) {
    shards.set(name, JSON.parse(fs.readFileSync(new URL(`../public/dictionary/${name}.json`, import.meta.url), 'utf8')))
  }
  return shards.get(name)
}

const stories = new Map()
for (const story of [...STARTER_STORIES, ...DEBUG_FIXTURES]) {
  const tokens = tokenize(story.body)
  // Story View treats a word the story ever writes in lowercase as an ordinary word.
  const lowercaseKeys = new Set(
    tokens.filter((token) => token.type === 'word' && token.value === token.value.toLowerCase()).map((token) => token.key),
  )
  stories.set(story.id, { tokens, lowercaseKeys, partsOfSpeech: tagPartsOfSpeech(story.body, tokens) })
}

async function lookUp(storyId, index, word) {
  const story = stories.get(storyId)
  const token = story?.tokens[index]
  if (!token || token.type !== 'word' || token.value !== word) {
    throw new Error(`${storyId} token ${index} is not "${word}"`)
  }
  const result = await lookupDefinition(token.key, loadBundled, {
    mayBeName: !story.lowercaseKeys.has(token.key),
    partOfSpeech: story.partsOfSpeech.get(index),
  })
  return result.ok ? result.text : result.message
}

const lines = fs.readFileSync(samplePath, 'utf8').trimEnd().split('\n')
const header = lines[0].split('\t')
for (const column of ['gloss after', 'verdict after']) {
  if (!header.includes(column)) header.push(column)
}
const col = Object.fromEntries(header.map((name, index) => [name, index]))

const rows = lines.slice(1).map((line) => {
  const cells = line.split('\t')
  cells[col['gloss after']] ||= cells[col['gloss shown']]
  cells[col['verdict after']] ||= cells[col.verdict]
  return cells
})

let changed = 0
for (const cells of rows) {
  const now = await lookUp(cells[col.story], Number(cells[col.token]), cells[col.word])
  if (now === cells[col['gloss after']]) continue
  changed++
  console.log(`${cells[col.n]}\t${cells[col.word]}\t${cells[col['verdict after']]} -> ?\n  was: ${cells[col['gloss after']]}\n  now: ${now}\n  in:  ${cells[col.sentence]}`)
  cells[col['gloss after']] = now
  cells[col['verdict after']] = '?'
}

function share(verdictColumn) {
  const bad = rows.filter((cells) => cells[col[verdictColumn]] !== 'OK').length
  return `${bad} of ${rows.length} (${Math.round((100 * bad) / rows.length)}%)`
}

console.log(`\n${changed} of ${rows.length} glosses changed since their last verdict.`)
console.log(`Bad lookups in the audit: ${share('verdict')}`)
console.log(`Bad or unjudged lookups now: ${share('verdict after')}`)
const counts = {}
for (const cells of rows) counts[cells[col['verdict after']]] = (counts[cells[col['verdict after']]] ?? 0) + 1
console.log(`Verdicts now: ${Object.entries(counts).map(([verdict, count]) => `${verdict} ${count}`).join(', ')}`)

if (check && changed > 0) {
  console.error('Glosses changed: judge them with --write, then record their verdicts.')
  process.exitCode = 1
}

if (write) {
  fs.writeFileSync(samplePath, `${[header, ...rows].map((cells) => cells.join('\t')).join('\n')}\n`)
  console.log(`Wrote ${samplePath.pathname}`)
}
