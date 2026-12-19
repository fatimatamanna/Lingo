import { useEffect, useRef, useState } from 'react'
import PronunciationPractice from './PronunciationPractice.jsx'
import { wordFeedback } from './feedback.js'
import { hasEnglishMeaning, wordPassScore, passMark, passed, recordAttempt, request, selectWord, sentencePracticeLink, updateProgress, watchProgress } from './progress.js'
import { translateText } from '../translation.js'

async function recoverMeaning(active, signal) {
  if (!active || hasEnglishMeaning(active.word.english)) return active
  try {
    const { words } = await request('dictionary', { query: active.word.hindi, mode: 'hindi' }, { signal })
    const exact = words.find(word => word.hindi === active.word.hindi && hasEnglishMeaning(word.english))
    const english = exact?.english ?? (await translateText(active.word.hindi, 'hi-en')).translation
    if (hasEnglishMeaning(english)) return { ...active, word: { ...active.word, english } }
  } catch { /* Keep the lesson available if meaning lookup is temporarily unavailable. */ }
  return active
}

export default function VocabularyPractice({ reviewId = '', userId }) {
  const slot = reviewId ? 'replay' : 'active'
  const [progress, setProgress] = useState(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [evaluation, setEvaluation] = useState(null)
  const pending = useRef(false)

  useEffect(() => {
    const controller = new AbortController()
    const unwatch = watchProgress((updated) => {
      setProgress(updated)
      setFeedback('')
      setError('')
    })
    async function open(current) {
      if (!reviewId || (current.replay?.word.id === reviewId && current.replay.stage !== 'complete')) {
        const selected = !reviewId && !current.active ? await selectWord(current, controller.signal) : current
        let recovered = await recoverMeaning(selected[slot], controller.signal)
        // Older accounts may still have an open sentence exercise in Practice.
        if (recovered?.stage === 'sentences') recovered = { ...recovered, stage: 'prepare' }
        return recovered === selected[slot] ? selected : { ...selected, [slot]: recovered }
      }
      if (!(Object.hasOwn(current.history, reviewId) && current.history[reviewId].mistakes > 0)) {
        throw new Error('Choose a word from your practice history.')
      }
      const review = await request('review', { word: reviewId, history: {} }, { signal: controller.signal })
      return { ...current, replay: await recoverMeaning({ word: review.exercises[0], stage: 'learn' }, controller.signal) }
    }
    updateProgress(null, open, controller.signal, userId)
      .then((updated) => { if (updated) setProgress(updated) })
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message) })
      .finally(() => { if (!controller.signal.aborted) setBusy(false) })
    return () => {
      controller.abort()
      unwatch()
    }
  }, [reviewId, slot, userId])

  async function commit(change) {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    setFeedback('')
    setEvaluation(null)
    let message = ''
    let graded = null
    try {
      const updated = await updateProgress(progress?.revision ?? null, async (current) => {
        const result = await change(current, current[slot])
        message = result.message || ''
        graded = result.evaluation ?? null
        return result.progress
      }, undefined, userId)
      setProgress(updated)
      setFeedback(message)
      setEvaluation(graded)
    } catch (failure) {
      setError(failure.message)
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  function flipCard() {
    return commit((current, active) => {
      const stage = active.stage === 'learn' ? 'pronounce' : 'learn'
      return { progress: { ...current, [slot]: { ...active, stage } } }
    })
  }

  function checkRecording(pcm) {
    return commit(async (current, active) => {
      const word = active.word
      const target = word.hindi
      const path = `pronunciation?word=${encodeURIComponent(target)}&romanized=${encodeURIComponent(word.romanized || '')}`
      const result = await request(path, pcm, { raw: true })
      const { heard, score } = result
      const threshold = passMark(result, target)
      const correct = passed(result, target)
      if (!Number.isFinite(score)) throw new Error('No score received. Please record again.')
      const updated = recordAttempt(current, word, correct, {
        source: 'Practice',
        answer: heard, target, score, audioMs: Math.round(pcm.byteLength / 32),
      })
      const evaluation = { ...result, correct, threshold }
      if (correct) {
        return { evaluation, progress: { ...updated, [slot]: { ...active, stage: 'prepare' } } }
      }
      return { progress: updated, evaluation, message: wordFeedback(word, heard || '') }
    })
  }

  function nextWord() {
    return commit(async (current, active) => {
      const id = active.word.id
      const history = { ...current.history, [id]: { ...current.history[id], completed: true } }
      const selected = await selectWord({ ...current, history })
      const recovered = await recoverMeaning(selected.active)
      return { progress: recovered === selected.active ? selected : { ...selected, active: recovered } }
    })
  }

  const active = progress?.[slot]
  const practicingWord = active?.stage === 'learn' || active?.stage === 'pronounce'
  const learning = active?.stage === 'learn'
  const stepLabel = learning ? 'Listen and practice' : practicingWord ? 'Say the word' : 'Use the word in context'

  return (
    <section className="practice space-y-5" aria-labelledby="practice-heading">
      <h1 id="practice-heading" className="page-heading">{reviewId ? 'Word review' : 'Pronunciation Practice'}</h1>
      {active && active.stage !== 'complete' && (
        <div className="space-y-2">
          <div className="flex justify-between gap-3 text-sm font-semibold text-slate-700"><p id="lesson-stage">{stepLabel}</p>{practicingWord && !evaluation && <p>Pass mark: {wordPassScore(active.word.hindi)}%</p>}</div>
          <progress aria-labelledby="lesson-stage" className="lesson-progress" max={2} value={practicingWord ? 1 : 2} />
        </div>
      )}
      {!progress && busy && <p role="status">Loading a practice word…</p>}
      {!active && error && (reviewId ? <a href="#history">Open practice history</a> : (
        <button type="button" onClick={() => window.location.reload()}>Retry</button>
      ))}
      {!reviewId && progress?.exhausted && <p role="status">You’ve finished all available practice words.</p>}
      {practicingWord && (
        <PronunciationPractice key={active.word.id + active.stage} word={active.word} busy={busy} onRecording={checkRecording}
          learning={learning} onFlip={flipCard} feedback={feedback} />
      )}
      {active?.stage === 'prepare' && (
        <div className="practice-card space-y-4">
          <p className="text-xl font-bold text-rose-950" role="status">
            Good match for “<span lang="hi">{active.word.hindi}</span>”! {!reviewId && 'You’re ready for the next word.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {!reviewId && <button className="primary" type="button" disabled={busy} onClick={nextWord}>Next word</button>}
            {reviewId && <a className="action" href="#history">Back to history</a>}
            <a className="action" href={sentencePracticeLink(active.word.id, 'fill')}>Fill in the blank</a>
          </div>
        </div>
      )}
      {active?.stage === 'complete' && (
        <div className="practice-card space-y-4">
          <p className="text-xl font-bold text-rose-950" role="status">{reviewId ? 'Review complete!' : 'Lesson complete!'}</p>
          {reviewId ? <a className="action primary" href="#history">Back to history</a> : (
            <button className="primary" type="button" disabled={busy} onClick={nextWord}>Next word</button>
          )}
        </div>
      )}
      {evaluation && typeof evaluation.score === 'number' && (
    <div className="panel space-y-4">

        <h2 className="text-xl font-bold text-rose-950">
            Practice result
        </h2>

        <div className="flex justify-between items-center">
            <span>Match score</span>
            <span className="text-3xl font-bold text-rose-700">
                {evaluation.score}%
            </span>
        </div>

        <div className="relative w-full bg-rose-100 rounded-full h-3" role="meter" aria-label="Hindi transcript match" aria-valuemin={0} aria-valuemax={100} aria-valuenow={evaluation.score}>
            <div
                className="bg-rose-600 rounded-full h-3"
                style={{ width: `${evaluation.score}%` }}
            />
            <div className="absolute top-0 h-3 w-0.5 bg-slate-900" style={{ left: `${evaluation.threshold}%` }} />
        </div>

        <p className="text-sm font-semibold">{evaluation.correct ? 'Passed · ' : 'Try again · '}Pass mark: {evaluation.threshold}%</p>

        <p>
            <strong>Recognized:</strong>{' '}
            {evaluation.heard?.trim() || 'No speech detected'}
        </p>



    </div>
)}
      {error && <p className="notice" role="alert">{error}</p>}
    </section>
  )
}
