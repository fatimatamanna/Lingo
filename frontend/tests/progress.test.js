import test from 'node:test'
import assert from 'node:assert/strict'
import { hasAttempt, passed, recordAttempt, retryLink, selectWord } from '../src/pronunciation/progress.js'
import { translateText } from '../src/translation.js'

const word = { id: 1, hindi: 'पानी', romanized: 'Paani' }

test('a zero score never unlocks Next even with a contradictory success flag', () => {
  assert.equal(passed({ score: 0, matched: true }), false)
  assert.equal(passed({ score: 100, correct: false, matched: true }), false)
  assert.equal(passed({ score: 100, matched: true }), true)
})

test('one Hindi word combines graded attempts without erasing mistakes or first try', () => {
  const failed = recordAttempt({ history: {} }, word, false,
    { source: 'Speak', score: 0, answer: 'घर', audioMs: 750 })
  const miss = failed.history[word.hindi]
  assert.equal(miss.completed, false)
  assert.equal(miss.mistakes, 1)
  assert.ok(retryLink(word.hindi, miss).startsWith('#speak?'))
  const retry = recordAttempt(failed, { ...word, id: word.hindi }, true,
    { source: 'Pronunciation', score: 100, audioMs: 1250 })
  const item = retry.history[word.hindi]
  assert.equal(Object.keys(retry.history).length, 1)
  assert.equal(item.correctAnswers, 1)
  assert.equal(item.completed, true)
  assert.equal(item.firstTry, false)
  assert.equal(item.lastMistake.answer, 'घर')
  assert.equal(item.lastMistake.score, 0)
  assert.equal(item.audioMs, 2000)
  assert.equal(item.speechAttempts, 2)
  assert.ok(retryLink(word.hindi, item).startsWith('#speak?'))
})

test('opening a card does not count an attempt or reset a previous mistake', async t => {
  t.after(() => { delete globalThis.localStorage })
  globalThis.localStorage = { getItem: () => null }
  t.mock.method(globalThis, 'fetch', async () => Response.json({ words: [{ ...word, id: word.hindi }] }))
  const opened = await selectWord({ history: {} })
  assert.equal(hasAttempt(opened.history[word.hindi]), false)
  const failed = recordAttempt(opened, word, false)
  const again = await selectWord(failed)
  assert.equal(again.history[word.hindi].mistakes, 1)
  assert.equal(again.history[word.hindi].speechAttempts, 0)
  const correct = recordAttempt(opened, word, true)
  assert.equal(correct.history[word.hindi].firstTry, true)
  assert.equal(correct.history[word.hindi].completed, true)
})

test('browser translator handles a missing local provider and releases the model', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({}, { status: 503 }))
  let destroyed = false
  t.after(() => { delete globalThis.Translator })
  globalThis.Translator = {
    availability: async () => 'available',
    create: async options => {
      assert.deepEqual(options, { sourceLanguage: 'en', targetLanguage: 'hi' })
      return { translate: async () => 'मुझे सेब पसंद हैं', destroy: () => { destroyed = true } }
    },
  }
  const result = await translateText('I like apples', 'en-hi')
  assert.equal(result.translation, 'मुझे सेब पसंद हैं')
  assert.ok(destroyed)
})
