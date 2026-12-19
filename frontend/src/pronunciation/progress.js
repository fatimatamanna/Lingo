import { accountRequest } from '../account.js'

const progressKey = 'lingo.hindiLesson.v1'
const legacyKey = 'lingo.hindiPracticeHistory'

let accountProgress = null
let accountGeneration = 0
let accountId = null
let pendingAccountLoad = null
const emptyProgress = () => ({ revision: 0, history: {}, active: null, exhausted: false })

export async function loadAccountProgress(importLegacy = false, userId = accountId) {
  const generation = ++accountGeneration
  const { progress } = await accountRequest('account/progress', { userId })
  if (generation !== accountGeneration) return
  accountId = userId
  accountProgress = progress ?? emptyProgress()
  if (!progress && importLegacy) {
    const legacy = readLegacyProgress()
    let seen = []
    try { seen = JSON.parse(localStorage.getItem(legacyKey)) ?? [] } catch { /* Ignore corrupt legacy data. */ }
    const history = Object.fromEntries((Array.isArray(seen) ? seen : []).filter(word => typeof word === 'string').map(word => [word, { completed: true, mistakes: 0 }]))
    const next = { ...legacy, history: { ...history, ...legacy.history }, revision: 1 }
    const saved = await accountRequest('account/progress', { userId, expectedRevision: 0, progress: next })
    if (generation !== accountGeneration) return
    accountProgress = saved.progress
    localStorage.removeItem(progressKey)
    localStorage.removeItem(legacyKey)
  }
  window.dispatchEvent(new Event('lingo-progress'))
}

export function clearAccountProgress() {
  accountGeneration++
  accountId = null
  accountProgress = null
}

export async function ensureAccountProgress(userId) {
  if (accountProgress && (userId === undefined || accountId === userId)) return
  if (!pendingAccountLoad) {
    pendingAccountLoad = (async () => {
      const expectedId = userId ?? (await accountRequest('auth/session')).user.id
      await loadAccountProgress(false, expectedId)
      if (!accountProgress || accountId !== expectedId) throw new Error('Sign in again to save your progress.')
    })().finally(() => { pendingAccountLoad = null })
  }
  await pendingAccountLoad
  if (userId !== undefined && accountId !== userId) throw new Error('Account changed. Sign in again.')
}

export function readProgress() {
  return accountProgress ?? emptyProgress()
}

export function readLegacyProgress() {
  const stored = localStorage.getItem(progressKey)
  if (!stored) return { revision: 0, history: {}, active: null, exhausted: false }
  let progress = JSON.parse(stored)
  // Recover completed blanks from lessons saved before Sentence Practice existed.
  for (const lesson of [progress.active, progress.replay]) {
    if (!lesson?.review?.exercises) continue
    const count = (lesson.index ?? 0) + Number(Boolean(lesson.filled))
    for (const exercise of lesson.review.exercises.slice(0, count)) {
      if (!progress.history[exercise.id]?.sentencePractice)
        progress = rememberSentence(progress, exercise)
    }
  }
  return progress
}

export function watchProgress(update) {
  function onStorage(event) {
    if (event.key === progressKey || event.key === null) update(readProgress())
  }
  function refresh() { update(readProgress()) }
  window.addEventListener('lingo-progress', refresh)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener('storage', onStorage)
    window.removeEventListener('lingo-progress', refresh)
  }
}

export async function updateProgress(expectedRevision, change, signal, userId) {
  async function update() {
    if (signal?.aborted) return
    await ensureAccountProgress(userId)
    if (signal?.aborted) return
    const generation = accountGeneration
    const current = readProgress()
    if (expectedRevision !== null && expectedRevision !== current.revision) return current
    const changed = await change(current)
    if (signal?.aborted) return
    if (changed === current) return current
    const latest = readProgress()
    if (latest.revision !== current.revision) throw new Error('Progress changed in another tab. Please retry.')
    const next = { ...changed, revision: current.revision + 1 }
    if (!accountProgress || generation !== accountGeneration) throw new Error('Sign in again to save your progress.')
    try {
      const saved = await accountRequest('account/progress', { userId: accountId, expectedRevision: current.revision, progress: next })
      if (generation !== accountGeneration) return
      accountProgress = saved.progress
    } catch (error) {
      if (error.status === 409 && generation === accountGeneration) await loadAccountProgress()
      throw error
    }
    window.dispatchEvent(new Event('lingo-progress'))
    return next
  }

  return navigator.locks ? navigator.locks.request(progressKey, update) : update()
}

export async function request(path, body, options = {}) {
  const { raw = false, signal } = options
  const response = await fetch(`/api/practice/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': raw ? 'application/octet-stream' : 'application/json' },
    body: raw ? body : JSON.stringify(body),
    signal,
  })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) throw Object.assign(new Error(data?.error || 'Could not reach Hindi practice. Try again.'), { status: response.status, sourceText: data?.sourceText })
  return data
}

export function hasEnglishMeaning(value) {
  if (typeof value !== 'string' || !value.trim()) return false
  const reference = value.trim().match(/^(.+?) of\s+([\u0900-\u097f])/iu)
  return !reference || !/\b(?:form|spelling|variant|inflection|infinitive|plural|singular|synonym|indicative|subjunctive|imperative|participle|feminine|masculine|conjunctive|combining|dative|genitive|abbreviation|initialism|misspelling)\b/i.test(reference[1])
}

let sentenceListSupport

export async function loadSentenceWords(ids, signal) {
  if (sentenceListSupport === undefined) {
    const health = await fetch('/api/health', { signal })
    if (!health.ok) throw new Error('Could not reach Hindi practice. Try again.')
    sentenceListSupport = health.headers.get('X-Lingo-Sentence-List') === '1'
  }
  if (sentenceListSupport) {
    try {
      const { words } = await request('sentences', { words: ids }, { signal })
      return words
    } catch (error) {
      if (error.status !== 404) throw error
      sentenceListSupport = false
    }
  }
  // Older running backends expose only individual review lookups. Limit
  // concurrency and retain every available example while the server is updated.
  const words = []
  for (let start = 0; start < ids.length; start += 4) {
    const batch = await Promise.all(ids.slice(start, start + 4).map(async id => {
      try {
        const { exercises } = await request('review', { word: id, history: {} }, { signal })
        return exercises.find(word => word.id === id)
      } catch (error) {
        if (error.status !== 404) throw error
        return undefined
      }
    }))
    words.push(...batch.filter(Boolean))
  }
  return words
}

export async function selectWord(progress, signal) {
  let legacy
  try {
    legacy = accountProgress ? null : JSON.parse(localStorage.getItem(legacyKey))
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
  }
  const previouslySeen = Array.isArray(legacy) ? legacy.filter((word) => typeof word === 'string') : []
  const excluded = Object.fromEntries(previouslySeen.map((word) => [word, { completed: true, mistakes: 0 }]))
  const { words } = await request('words', { history: { ...excluded, ...historyForApi(progress) } }, { signal })
  const word = words[0]
  if (!word) return { ...progress, active: null, exhausted: true }
  return {
    ...progress,
    exhausted: false,
    active: { word, stage: 'learn' },
    history: {
      ...progress.history,
      [word.id]: { completed: false, mistakes: 0, ...progress.history[word.id] },
    },
  }
}

export function historyForApi(progress) {
  return Object.fromEntries(Object.entries(progress.history).map(([id, item]) => [
    id, { completed: item.completed, mistakes: item.mistakes },
  ]))
}

export const SENTENCE_PASS_SCORE = 85

// Match the backend's Unicode character count and tiers, including older saved words.
export function wordPassScore(word = '') {
  const length = Array.from(word.replace(/[.,!?।॥ \t\r\n]/gu, '')).length
  if (length <= 4) return 75
  if (length <= 6) return 70
  if (length <= 9) return 65
  return 60
}

export function passMark(result, target = result.expected, sentence = false) {
  return Number.isFinite(result.threshold) ? result.threshold : sentence ? SENTENCE_PASS_SCORE : wordPassScore(target)
}

export function passed(result, target, sentence = false) {
  return Number.isFinite(result.score) && result.score >= passMark(result, target, sentence) && result.score <= 100
}

export function retryLink(id, item) {
  const source = item.lastMistake?.source ?? item.lastSource
  if (source === 'Sentence Practice' || source === 'Fill in the blank') {
    return sentencePracticeLink(id, source === 'Fill in the blank' ? 'fill' : 'speak')
  }
  const tab = source === 'Speak' ? 'speak'
    : source === 'Pronunciation' ? 'pronunciation' : 'practice'
  return '#' + tab + '?review=' + encodeURIComponent(id)
}

export function sentencePracticeLink(id, mode = 'speak') {
  return '#sentence-practice?review=' + encodeURIComponent(id) + '&mode=' + mode
}

export function hasAttempt(item) {
  return Boolean(item.completed || item.mistakes || item.speechAttempts || item.correctAnswers)
}

export function rememberSentence(progress, exercise) {
  if (!exercise?.id || !exercise.sentence?.includes('____')) return progress
  const previous = progress.history[exercise.id] ?? { completed: false, mistakes: 0 }
  return {
    ...progress,
    history: {
      ...progress.history,
      [exercise.id]: { ...previous, sentencePractice: exercise },
    },
  }
}

export function completedSentences(progress) {
  return Object.values(progress.history).flatMap(item => item.sentencePractice ? [item.sentencePractice] : [])
}

// Completed vocabulary words are eligible even if they have never been used
// in a fill-in-the-blank or sentence recording exercise.
export function sentencePracticeWords(progress) {
  return Object.entries(progress.history).filter(([, item]) => item.completed || item.sentencePractice).map(([id, item]) => {
    const lesson = [progress.active, progress.replay].find(lesson => lesson?.word.id === id)?.word
    return { romanized: item.romanized, english: item.english, ...lesson, ...item.sentencePractice, id, hindi: id }
  })
}

export function searchSentenceWords(words, query) {
  const needle = query.trim().normalize('NFC').toLowerCase()
  return words.filter(word => [word.hindi, word.romanized, word.english].some(value => (typeof value === 'string' ? value : '').normalize('NFC').toLowerCase().includes(needle)))
}

export function recordAttempt(progress, word, correct, options = {}) {
  const { source = 'Practice', audioMs = 0, score = null, answer = '', target = word.hindi } = options
  const id = word.hindi
  const previous = progress.history[id] ?? {}
  const mistakes = previous.mistakes ?? 0
  const previousCorrect = previous.correctAnswers ?? Number(Boolean(previous.completed))
  const item = {
    ...previous,
    romanized: word.romanized ?? previous.romanized,
    english: word.english ?? previous.english,
    completed: Boolean(previous.completed || correct),
    firstTry: previous.firstTry ?? (mistakes === 0 && (previous.completed || correct)),
    mistakes: mistakes + Number(!correct),
    correctAnswers: previousCorrect + Number(correct),
    speechAttempts: (previous.speechAttempts ?? 0) + Number(score !== null),
    audioMs: (previous.audioMs ?? 0) + audioMs,
    lastSource: source,
    lastCorrect: correct,
    lastScore: score,
    lastAnswer: answer,
    lastTarget: target,
    ...(correct && word.sentence?.includes('____') ? { sentencePractice: word } : {}),
    ...(correct ? {} : { lastMistake: { answer, target, score, source } }),
  }
  return { ...progress, history: { ...progress.history, [id]: item } }
}
