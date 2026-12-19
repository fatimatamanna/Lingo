import test from 'node:test'
import assert from 'node:assert/strict'
import { completedSentences, hasAttempt, hasEnglishMeaning, loadSentenceWords, passMark, passed, readLegacyProgress, readProgress, recordAttempt, rememberSentence, retryLink, searchSentenceWords, selectWord, sentencePracticeLink, sentencePracticeWords, wordPassScore } from '../src/pronunciation/progress.js'
import { translateText, validTranslation } from '../src/translation.js'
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

test('word pronunciation completion immediately unlocks both sentence activities', () => {
  const word = { id: 'पानी', hindi: 'पानी', romanized: 'paani', english: 'water', sentence: 'मुझे ____ चाहिए।' }
  const original = { history: { 'नमस्ते': { completed: true, mistakes: 0, romanized: 'namaste' }, 'घर': { completed: false, mistakes: 2 } } }
  const progress = recordAttempt(original, word, true, { source: 'Practice', score: 75 })
  const words = sentencePracticeWords(progress)
  assert.deepEqual(words.map(item => item.id).sort(), ['नमस्ते', 'पानी'].sort())
  assert.equal(words.find(item => item.id === word.id).sentence, word.sentence)
  assert.equal(searchSentenceWords(words, '  WATER  ')[0].id, word.id)
  assert.equal(searchSentenceWords(words, 'पानी')[0].id, word.id)
  assert.equal(searchSentenceWords(words, 'namaste')[0].id, 'नमस्ते')
  assert.equal(sentencePracticeLink(word.id, 'fill'), '#sentence-practice?review=' + encodeURIComponent(word.id) + '&mode=fill')
  assert.equal(retryLink(word.id, { lastMistake: { source: 'Fill in the blank' } }), sentencePracticeLink(word.id, 'fill'))
})

test('sentence lists fall back to existing review endpoints on older backends', async t => {
  const word = { id: 'पानी', hindi: 'पानी', english: 'water', sentence: 'मुझे ____ चाहिए।' }
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.endsWith('/health')) return Response.json({ ok: true })
    assert.ok(url.endsWith('/review'))
    const { word: id } = JSON.parse(options.body)
    return id === word.id ? Response.json({ exercises: [word] }) : new Response('', { status: 404 })
  })
  assert.deepEqual(await loadSentenceWords([word.id, 'missing']), [word])
})

test('a previously filled saved lesson unlocks its sentence without adding attempts', t => {
  t.after(() => { delete globalThis.localStorage })
  const exercise = { id: 'पानी', hindi: 'पानी', sentence: 'मुझे ____ चाहिए।' }
  globalThis.localStorage = { getItem: () => JSON.stringify({
    history: { 'पानी': { completed: true, mistakes: 1, correctAnswers: 2 } },
    active: { filled: true, index: 0, review: { exercises: [exercise] } },
  }) }
  const progress = readLegacyProgress()
  assert.equal(completedSentences(progress).length, 1)
  assert.equal(progress.history[exercise.id].correctAnswers, 2)
  assert.equal(progress.history[exercise.id].mistakes, 1)
})

const word = { id: 1, hindi: 'पानी', romanized: 'Paani' }

test('word length determines the pass mark and inclusive cutoff', () => {
  for (const [word, threshold] of [['घर', 75], [' पानी। ', 75], ['अनुमेय', 70], ['धन्यवाद', 65], ['अंतरराष्ट्रीय', 60]]) {
    assert.equal(wordPassScore(word), threshold)
    assert.equal(passed({ score: threshold - 1 }, word), false)
    assert.equal(passed({ score: threshold }, word), true)
    assert.equal(passed({ score: 0 }, word), false)
    assert.equal(passed({ score: 100 }, word), true)
  }
  assert.equal(passMark({ threshold: 65 }, 'घर'), 65)
  assert.equal(passed({ score: 65, threshold: 65 }, 'घर'), true)
  assert.equal(passed({ score: 84 }, 'मैं ठीक हूँ', true), false)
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

test('spelling references are not displayed as English meanings', () => {
  assert.equal(hasEnglishMeaning('nuqtaless form of फ़र्ज़ (farz)'), false)
  assert.equal(hasEnglishMeaning('oblique plural of किताब'), false)
  assert.equal(hasEnglishMeaning('duty, obligation'), true)
})

test('Roman Hindi output cannot be presented as English', async t => {
  const source = 'आज मैं खुश हूँ'
  assert.equal(validTranslation(source, 'mai papa ban gaya hu', 'hi-en'), false)
  assert.equal(validTranslation(source, 'I am happy today.', 'hi-en'), true)
  t.mock.method(globalThis, 'fetch', async () => Response.json({ translation: 'mai papa ban gaya hu', sourceText: source }))
  const original = globalThis.Translator
  t.after(() => { if (original) globalThis.Translator = original; else delete globalThis.Translator })
  globalThis.Translator = {
    availability: async () => 'available',
    create: async () => ({ translate: async input => { assert.equal(input, source); return 'I am happy today.' }, destroy() {} }),
  }
  assert.equal((await translateText('aaj mai khush hu', 'hi-en')).translation, 'I am happy today.')
})

test('progress rehydrates from the authenticated account when memory is empty', async t => {
  const { clearAccountProgress, updateProgress } = await import('../src/pronunciation/progress.js')
  clearAccountProgress()
  globalThis.window = new EventTarget()
  t.after(() => { clearAccountProgress(); delete globalThis.window })
  const saved = { revision: 5, history: {}, active: null, exhausted: false }
  let requests = 0
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/account/progress')
    const body = JSON.parse(options.body)
    assert.equal(body.userId, 9)
    requests++
    return Response.json({ progress: body.progress ?? saved })
  })
  const updated = await updateProgress(5, progress => ({ ...progress, exhausted: true }), undefined, 9)
  assert.equal(updated.revision, 6)
  assert.equal(updated.exhausted, true)
  assert.equal(requests, 2)
})

test('authenticated progress is loaded and saved through SQLite endpoints and cleared on logout', async t => {
  const { loadAccountProgress, updateProgress, clearAccountProgress } = await import('../src/pronunciation/progress.js')
  globalThis.window = new EventTarget()
  globalThis.localStorage = { getItem: () => null, setItem: () => assert.fail('Account progress must not be written to localStorage') }
  t.after(() => { clearAccountProgress(); delete globalThis.window; delete globalThis.localStorage })
  const saved = { revision: 2, history: {}, active: null, exhausted: false }
  let requests = 0
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/account/progress')
    assert.equal(options.headers['X-Lingo-Request'], '1')
    assert.equal(options.credentials, 'same-origin')
    const body = JSON.parse(options.body)
    assert.equal(body.userId, 7)
    requests++
    if (requests === 1) return Response.json({ progress: saved })
    assert.equal(body.expectedRevision, 2)
    assert.equal(body.progress.revision, 3)
    return Response.json({ progress: body.progress })
  })
  await loadAccountProgress(false, 7)
  assert.equal(readProgress().revision, 2)
  await updateProgress(2, current => ({ ...current, exhausted: true }))
  assert.equal(readProgress().exhausted, true)
  clearAccountProgress()
  assert.equal(readProgress().revision, 0)
  assert.equal(requests, 2)
})
