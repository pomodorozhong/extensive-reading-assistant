import assert from 'node:assert/strict'
import test from 'node:test'
import {
  makeVocabularyQuestions,
  generateReadingQuestions,
  parseReadingQuestions,
  practiceMissedQuestions,
  makeStoryClozeQuestions,
  storyWordCandidates,
  vocabularyExplanation,
} from '../src/lib/exam.ts'
import { scoreAnswers } from '../src/lib/progress.ts'

const valid = { question: 'Why?', options: ['a', 'b', 'c', 'd'], correct: 2, explanation: 'Because.' }

test('reading questions are parsed from plain or fenced JSON', () => {
  assert.equal(parseReadingQuestions(JSON.stringify([valid])).length, 1)
  assert.equal(parseReadingQuestions('```json\n' + JSON.stringify([valid]) + '\n```').length, 1)
})

test('malformed reading questions are dropped', () => {
  const bad = [
    { ...valid, options: ['a', 'b'] },
    { ...valid, correct: 4 },
    { ...valid, question: '' },
    valid,
  ]
  assert.deepEqual(parseReadingQuestions(JSON.stringify(bad)).map((q) => q.question), ['Why?'])
  assert.deepEqual(parseReadingQuestions('not json'), [])
  assert.deepEqual(parseReadingQuestions('{"a":1}'), [])
})

const targets = ['alpha', 'beta', 'gamma', 'delta'].map((word) => ({
  word,
  definition: `meaning of ${word}`,
  sentence: `A sentence with ${word}.`,
  story: 'Story',
}))
const definitions = [...targets.map((target) => target.definition), 'meaning of epsilon']

test('vocabulary questions put the right definition among three others', () => {
  const questions = makeVocabularyQuestions(targets, definitions, 3)
  assert.equal(questions.length, 3)
  for (const question of questions) {
    assert.equal(question.options.length, 4)
    assert.equal(new Set(question.options).size, 4)
    assert.equal(question.options[question.correct], question.definition)
  }
})

test('too few definitions give no questions', () => {
  assert.deepEqual(makeVocabularyQuestions(targets.slice(0, 1), ['meaning of alpha', 'x'], 5), [])
})

test('practice rebuilds questions only for missed words', () => {
  const questions = makeVocabularyQuestions(targets, definitions, 4)
  const answers = questions.map((question, index) => (index === 0 ? (question.correct + 1) % 4 : question.correct))
  const practice = practiceMissedQuestions(questions, answers)
  assert.deepEqual(practice.map((question) => question.word), [questions[0].word])
})

test('scoring counts only answers that match the correct option', () => {
  const questions = [
    { ...valid, correct: 0 },
    { ...valid, correct: 1 },
    { ...valid, correct: 2 },
  ]
  assert.equal(scoreAnswers(questions, [0, 1, 2]), 3)
  assert.equal(scoreAnswers(questions, [0, 3, -1]), 1)
  assert.equal(scoreAnswers(questions, []), 0)
})

test('vocabulary explanations end in one full stop and name the story', () => {
  assert.equal(
    vocabularyExplanation({ word: 'idle', definition: 'not working', story: 'Why rest?' }),
    'From “Why rest?”: “idle” means not working.',
  )
  assert.equal(vocabularyExplanation({ word: 'idle', definition: 'not working.', story: '' }), '“idle” means not working.')
})

test('reading exam errors talk about exam questions, not a story', async () => {
  const realFetch = globalThis.fetch
  const settings = { apiKey: 'test-key', apiBaseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-3.1-flash-lite' }
  const story = { title: 'T', body: 'Text.', level: 'A2' }
  try {
    globalThis.fetch = async () => {
      throw new TypeError('offline')
    }
    const offline = await generateReadingQuestions(story, settings)
    assert.equal(offline.ok, false)
    assert.match(offline.message, /Writing exam questions requires an internet connection/)
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '[' }] }, finishReason: 'MAX_TOKENS' }] }))
    const cut = await generateReadingQuestions(story, settings)
    assert.match(cut.message, /stopped before the questions were finished \(MAX_TOKENS\)/)
    assert.doesNotMatch(cut.message, /story/i)
  } finally {
    globalThis.fetch = realFetch
  }
})

test('a story exam asks about its saved words first, then its harder words, never known ones', () => {
  const story = {
    id: 'story',
    title: 'Story',
    body: 'The cat saw an enormous dog. The dog was curious. Anna said hello.',
    level: 'A1',
    wordMarks: { cat: 'unknown', curious: 'known', anna: 'unknown' },
    createdAt: '2026-01-01T00:00:00.000Z',
  }
  const candidates = storyWordCandidates(story)
  const words = candidates.map((candidate) => candidate.key)
  assert.equal(words[0], 'cat')
  assert.ok(words.includes('enormous'))
  assert.ok(!words.includes('curious'), 'known words are left out')
  assert.ok(!words.includes('the') && !words.includes('dog'), 'A1 words are left out unless saved')
  assert.ok(!words.includes('anna'), 'names are left out, even when saved')
  assert.equal(candidates[0].sentence, 'The cat saw an enormous dog.')
})

test('story questions blank the word in its own sentence and never offer a word from that sentence', () => {
  const story = {
    id: 'story',
    title: 'Story',
    body: 'Today is a big day. I have a new puppy! Max is scared. He hides under the chair. The garden is warm.',
    level: 'A1',
    wordMarks: { puppy: 'unknown', hides: 'unknown', garden: 'unknown', max: 'unknown' },
    createdAt: '2026-01-01T00:00:00.000Z',
  }
  for (let run = 0; run < 20; run++) {
    const questions = makeStoryClozeQuestions(story, 5)
    assert.ok(questions.length >= 3)
    assert.equal(new Set(questions.map((question) => question.sentence)).size, questions.length, 'one question per sentence')
    for (const question of questions) {
      assert.notEqual(question.word, 'Max', 'names are not asked about')
      assert.equal(question.options[question.correct], question.word)
      assert.equal(new Set(question.options).size, 4)
      assert.ok(question.question.includes('_____'))
      assert.ok(!question.question.includes(` ${question.word} `))
      for (const option of question.options) {
        if (option === question.word) continue
        assert.ok(!new RegExp(`\\b${option}\\b`, 'i').test(question.sentence), `${option} is in “${question.sentence}”`)
      }
    }
  }
})
