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
  window.addEventListener('storage', onStorage)
  return () => window.removeEventListener('storage', onStorage)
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
    if (latest.revision !== current.revision) return latest
    const next = { ...changed, revision: current.revision + 1 }
    localStorage.setItem(progressKey, JSON.stringify(next))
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
  if (!response.ok || !data) throw new Error(data?.error || 'Could not reach Hindi practice. Try again.')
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
    [word.id]: {
        completed: false,
        mistakes: 0,
        ...progress.history[word.id],
    },
},
  }
}

export function historyForApi(progress) {
  return Object.fromEntries(Object.entries(progress.history).map(([id, item]) => [
    id, { completed: item.completed, mistakes: item.mistakes },
  ]))
}

export function recordAttempt(progress, word, wrong, audioMs = 0) {
  const id = word.id
  const previous = progress.history[id] ?? { completed: false, mistakes: 0 }
  return {
    ...progress,
    history: {
      ...progress.history,
      [id]: {
        ...previous,
        mistakes: previous.mistakes + Number(wrong),
        speechAttempts: (previous.speechAttempts ?? 0) + Number(audioMs > 0),
        audioMs: (previous.audioMs ?? 0) + audioMs,
        ...(wrong && { romanized: word.romanized }),
      },
    },
  }
}
