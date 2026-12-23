import assert from 'node:assert/strict'
import { test } from 'node:test'
import { splitSectionBreaks, splitTouchingPunctuation, tokenize } from '../src/lib/tokenize.ts'

test('a whole line of three or more asterisks, hyphens, or underscores is a break, with its blank lines', () => {
  for (const line of ['***', '* * *', '  ****  ', '---', '- - -', '___']) {
    assert.deepEqual(splitSectionBreaks(`,\n\n${line}\n\n`), [',', ''], line)
    assert.deepEqual(splitSectionBreaks(`.\n${line}\n`), ['.', ''], line)
  }
  assert.deepEqual(splitSectionBreaks('.\n***\n---\n'), ['.', '', ''])
})

test('a break at the very start or end of the story counts, since those token edges are line edges', () => {
  assert.deepEqual(splitSectionBreaks('***\n\n', true, false), ['', ''])
  assert.deepEqual(splitSectionBreaks('.\n\n***', false, true), ['.', ''])
  assert.deepEqual(splitSectionBreaks('***', true, true), ['', ''])
  assert.deepEqual(splitSectionBreaks('.\n', false, true), ['.\n'])
  assert.deepEqual(splitSectionBreaks('"', true, false), ['"'])
})

test('text that is not a whole break line stays as it is', () => {
  for (const text of [', ', '.\n\n', '!\n\n**\n\n', ' *** ', '\n***', '***\n', '\n*-*\n', '. — ', '\n\n*Thump.']) {
    assert.deepEqual(splitSectionBreaks(text), [text], JSON.stringify(text))
  }
})

test('breaks never change word tokens, so saved word positions stay valid', () => {
  const body = 'Best wishes,\n\nElena\n\n***\n\nDear Elena,'
  const tokens = tokenize(body)
  const words = tokens.filter((token) => token.type === 'word').map((token) => token.value)
  assert.deepEqual(words, ['Best', 'wishes', 'Elena', 'Dear', 'Elena'])
  const between = tokens.find((token) => token.value.includes('***'))
  assert.deepEqual(splitSectionBreaks(between.value), ['', ''])
})

test('punctuation touching a word goes with it, and spaces and breaks stay between', () => {
  const split = (text, before = true, after = true) => Object.values(splitTouchingPunctuation(text, before, after))
  assert.deepEqual(split(', '), [',', ' ', ''])
  assert.deepEqual(split('. "'), ['.', ' ', '"'])
  assert.deepEqual(split(',"\n\n"'), [',"', '\n\n', '"'])
  assert.deepEqual(split('-'), ['-', '', ''])
  assert.deepEqual(split(' '), ['', ' ', ''])
  assert.deepEqual(split(' 10.\n'), ['', ' 10.\n', ''])
  assert.deepEqual(split('"', false), ['', '', '"'])
  assert.deepEqual(split('."', true, false), ['."', '', ''])
  assert.deepEqual(split('.\n\n***\n\n('), ['.', '\n\n***\n\n', '('])
})

test('drawing punctuation with its word keeps every character and section break of a story', () => {
  const body = '"Hi," she said.\n\n***\n\nA well-known (small) dog\u2014Max!'
  const tokens = tokenize(body)
  let drawn = ''
  tokens.forEach((token, index) => {
    if (token.type === 'word') return void (drawn += token.value)
    const { before, middle, after } = splitTouchingPunctuation(token.value, index > 0, index < tokens.length - 1)
    assert.equal(splitSectionBreaks(middle, index === 0, index === tokens.length - 1).length, splitSectionBreaks(token.value, index === 0, index === tokens.length - 1).length)
    drawn += before + middle + after
  })
  assert.equal(drawn, body)
})
