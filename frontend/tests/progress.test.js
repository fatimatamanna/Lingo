import test from 'node:test'
import assert from 'node:assert/strict'
import { completedSentences, hasAttempt, passed, readProgress, recordAttempt, rememberSentence, retryLink, selectWord } from '../src/pronunciation/progress.js'
import { translateText } from '../src/translation.js'
import { datasetClue, onlineClue, sentenceExercise } from '../src/pronunciation/sentenceClue.js'

test('a paragraph becomes one exercise with the English answer hidden', () => {
  const exercise = sentenceExercise({
    sentence: 'एक बात। मुझे ____ चाहिए। दूसरी बात।',
    meaning: 'One thing. I need water. Another thing.',
    english: 'water',
  })
  assert.equal(exercise.sentence, 'मुझे ____ चाहिए।')
  assert.equal(datasetClue(exercise), 'I need ____.')
})

test('online clue sends only the blanked prompt and preserves the blank', async t => {
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const body = JSON.parse(options.body)
    assert.equal(body.text, 'मुझे ____ चाहिए।')
    return Response.json({ translation: 'I need ____.', source: 'mymemory' })
  })
  assert.equal(await onlineClue({ sentence: 'मुझे ____ चाहिए।', english: 'water' }), 'I need ____.')
})

test('completed blanks remain saved and optional failed recordings count as mistakes', () => {
  const exercise = { id: 'पानी', hindi: 'पानी', sentence: 'मुझे ____ चाहिए।', romanized: 'paani' }
  let progress = recordAttempt({ history: {} }, exercise, false, { source: 'Fill in the blank', answer: 'घर' })
  assert.equal(completedSentences(progress).length, 0)
  progress = rememberSentence(recordAttempt(progress, exercise, true, { source: 'Fill in the blank' }), exercise)
  progress = recordAttempt(progress, exercise, false, { source: 'Sentence Practice', score: 0, audioMs: 500 })
  assert.equal(completedSentences(progress).length, 1)
  assert.equal(progress.history[exercise.id].mistakes, 2)
  assert.equal(progress.history[exercise.id].correctAnswers, 1)
  assert.ok(retryLink(exercise.id, progress.history[exercise.id]).startsWith('#sentence-practice?'))
})

test('a previously filled saved lesson unlocks its sentence without adding attempts', t => {
  t.after(() => { delete globalThis.localStorage })
  const exercise = { id: 'पानी', hindi: 'पानी', sentence: 'मुझे ____ चाहिए।' }
  globalThis.localStorage = { getItem: () => JSON.stringify({
    history: { 'पानी': { completed: true, mistakes: 1, correctAnswers: 2 } },
    active: { filled: true, index: 0, review: { exercises: [exercise] } },
  }) }
  const progress = readProgress()
  assert.equal(completedSentences(progress).length, 1)
  assert.equal(progress.history[exercise.id].correctAnswers, 2)
  assert.equal(progress.history[exercise.id].mistakes, 1)
})

const word = { id: 1, hindi: 'पानी', romanized: 'Paani' }

test('85 percent passes and lower scores require a retry', () => {
  assert.equal(passed({ score: 0, matched: true }), false)
  assert.equal(passed({ score: 84, correct: true }), false)
  assert.equal(passed({ score: 85, correct: false }), true)
  assert.equal(passed({ score: 89, matched: false }), true)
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
