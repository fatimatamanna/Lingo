import { useCallback, useEffect, useRef, useState } from 'react'
import PronunciationPractice from './PronunciationPractice.jsx'

const historyKey = 'lingo.hindiPracticeHistory'

function readHistory() {
  const value = localStorage.getItem(historyKey)
  try {
    const history = JSON.parse(value)
    return Array.isArray(history) ? history.filter((word) => typeof word === 'string') : []
  } catch {
    return []
  }
}

export default function VocabularyPractice() {
  const [round, setRound] = useState(0)
  const [result, setResult] = useState(null)
  const [storageError, setStorageError] = useState(false)
  const seenThisSession = useRef(new Set())

  const getHistory = useCallback(() => {
    try {
      return new Set([...readHistory(), ...seenThisSession.current])
    } catch {
      setStorageError(true)
      return new Set(seenThisSession.current)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()

    async function loadWords() {
      try {
        const response = await fetch('/api/practice/words', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ history: [...getHistory()] }),
          signal: controller.signal,
        })
        const data = await response.json().catch(() => null)
        if (!response.ok) {
          throw new Error(data?.error || 'Could not load practice words. Check that the backend is running.')
        }
        if (!Array.isArray(data?.words)) {
          throw new Error('The backend returned an invalid practice batch.')
        }
        if (!controller.signal.aborted) setResult({ words: data.words })
      } catch (error) {
        if (!controller.signal.aborted) setResult({ error: error.message })
      }
    }

    loadWords()
    return () => controller.abort()
  }, [round, getHistory])

  function startRound() {
    setResult(null)
    setRound((current) => current + 1)
  }

  const rememberWord = useCallback((hindi) => {
    if (seenThisSession.current.has(hindi)) return
    seenThisSession.current.add(hindi)
    try {
      localStorage.setItem(historyKey, JSON.stringify([...getHistory()]))
    } catch {
      setStorageError(true)
    }
  }, [getHistory])

  return (
    <section className="flex w-full max-w-lg flex-col items-center gap-4 practice" aria-labelledby="practice-heading">
      <h2 id="practice-heading" className="text-2xl font-semibold">Hindi vocabulary practice</h2>
      {storageError && <p role="alert">Could not save your practice history in this browser.</p>}
      {!result ? (
        <p role="status">Loading practice words...</p>
      ) : result.error ? (
        <>
          <p role="alert">{result.error}</p>
          <button type="button" onClick={startRound}>Retry</button>
        </>
      ) : result.words.length === 0 ? (
        <p role="status">You've seen all available practice words.</p>
      ) : (
        <PronunciationPractice words={result.words} onWordShown={rememberWord} onPracticeAgain={startRound} />
      )}
    </section>
  )
}
