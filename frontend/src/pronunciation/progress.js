const progressKey = 'lingo.hindiLesson.v1'
const legacyKey = 'lingo.hindiPracticeHistory'

export function readProgress() {
  const stored = localStorage.getItem(progressKey)
  if (!stored) return { revision: 0, history: {}, active: null, exhausted: false }
  return JSON.parse(stored)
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

export async function updateProgress(expectedRevision, change, signal) {
  async function update() {
    if (signal?.aborted) return
    const current = readProgress()
    if (expectedRevision !== null && expectedRevision !== current.revision) return current
    const changed = await change(current)
    if (signal?.aborted) return
    if (changed === current) return current
    const latest = readProgress()
    if (latest.revision !== current.revision) throw new Error('Progress changed in another tab. Please retry.')
    const next = { ...changed, revision: current.revision + 1 }
    localStorage.setItem(progressKey, JSON.stringify(next))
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
  if (!response.ok || !data) throw Object.assign(new Error(data?.error || 'Could not reach Hindi practice. Try again.'), { status: response.status })
  return data
}

export async function selectWord(progress, signal) {
  let legacy
  try {
    legacy = JSON.parse(localStorage.getItem(legacyKey))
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

export function passed(result) {
  return result.score > 0 && (result.correct ?? result.matched) === true
}

export function retryLink(id, item) {
  const source = item.lastMistake?.source ?? item.lastSource
  const tab = source === 'Speak' ? 'speak'
    : source === 'Pronunciation' ? 'pronunciation' : 'practice'
  return '#' + tab + '?review=' + encodeURIComponent(id)
}

export function hasAttempt(item) {
  return Boolean(item.completed || item.mistakes || item.speechAttempts || item.correctAnswers)
}

export function recordAttempt(progress, word, correct, options = {}) {
  const { source = 'Practice', audioMs = 0, score = null, answer = '', target = word.hindi } = options
  const id = word.hindi
  const previous = progress.history[id] ?? {}
  const mistakes = previous.mistakes ?? 0
  const previousCorrect = previous.correctAnswers ?? Number(Boolean(previous.completed))
  const item = {
    ...previous,
    romanized: word.romanized,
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
    ...(correct ? {} : { lastMistake: { answer, target, score, source } }),
  }
  return { ...progress, history: { ...progress.history, [id]: item } }
}
