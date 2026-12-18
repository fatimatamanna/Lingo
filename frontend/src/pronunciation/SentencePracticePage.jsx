import { useEffect, useRef, useState } from 'react'
import SentencePracticeCard from './SentencePracticeCard.jsx'
import { sentenceExercise } from './sentenceClue.js'
import { completedSentences, passed, readProgress, recordAttempt, rememberSentence, request, updateProgress, watchProgress } from './progress.js'

export default function SentencePracticePage({ reviewId = '' }) {
  const [progress, setProgress] = useState(readProgress)
  const [selected, setSelected] = useState(reviewId)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)
  const pending = useRef(false)
  const migration = useRef(null)

  useEffect(() => {
    const unwatch = watchProgress(setProgress)
    return unwatch
  }, [])

  useEffect(() => {
    // Older history records retain evidence of a correct fill or a sentence
    // recording, but may not yet contain the corresponding exercise.
    migration.current ??= (async () => {
      const current = readProgress()
      for (const [id, item] of Object.entries(current.history)) {
        if (item.sentencePractice || !item.completed) continue
        const filled = item.lastSource === 'Practice' && item.lastCorrect &&
          item.lastScore === null && item.lastAnswer === id
        const recordedSentence = item.lastSource === 'Practice' &&
          item.lastScore != null && item.lastTarget !== id && item.lastTarget?.includes(id)
        const missedSentence = item.lastMistake?.source === 'Practice' &&
          item.lastMistake.score != null && item.lastMistake.target !== id &&
          item.lastMistake.target?.includes(id)
        if (!filled && !recordedSentence && !missedSentence) continue
        try {
          const { exercises } = await request('review', { word: id, history: {} })
          const exercise = exercises.find(word => word.id === id)
          if (exercise) await updateProgress(null, latest => rememberSentence(latest, sentenceExercise(exercise)))
        } catch {
          // Keep the original history entry if its old example is unavailable.
        }
      }
    })()
  }, [])

  const saved = completedSentences(progress)
  const exercise = sentenceExercise(saved.find(word => word.id === selected))

  function choose(id) {
    setSelected(id)
    setResult(null)
    setError('')
  }

  async function checkRecording(pcm) {
    if (pending.current || !exercise) return
    pending.current = true
    setBusy(true)
    setResult(null)
    setError('')
    try {
      const target = exercise.sentence.replace('____', () => exercise.hindi)
      const evaluation = await request('pronunciation?word=' + encodeURIComponent(target) + '&kind=sentence', pcm, { raw: true })
      if (!Number.isFinite(evaluation.score)) throw new Error('No score received. Please record again.')
      const correct = passed(evaluation)
      await updateProgress(null, current => recordAttempt(current, exercise, correct, {
        source: 'Sentence Practice', score: evaluation.score,
        answer: evaluation.heard, target, audioMs: Math.round(pcm.byteLength / 32),
      }))
      setResult({ ...evaluation, correct })
    } catch (failure) {
      setError(failure.message)
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  return (
    <section className="practice space-y-5" aria-labelledby="sentence-practice-heading">
      <h1 id="sentence-practice-heading" className="page-heading">Sentence Practice</h1>
      {exercise ? (
        <>
          <button type="button" disabled={busy} onClick={() => choose('')}>Back to saved sentences</button>
          <SentencePracticeCard key={exercise.id} exercise={exercise} busy={busy} onRecording={checkRecording}
            feedback={result ? (result.correct ? 'Good match!' : 'Mistake recorded. You can retry whenever you want.') : ''}>
            {result && <div className="notice space-y-2" role="status">
              <p className="text-2xl font-bold">{result.score}%</p>
              <p>Recognized: {result.heard?.trim() || 'No speech detected'}</p>
            </div>}
            {error && <p role="alert">{error}</p>}
            <button className="primary" type="button" disabled={busy} onClick={() => choose('')}>Done practicing</button>
          </SentencePracticeCard>
        </>
      ) : (
        <>
          <p className="text-sm text-slate-600">Listen to and practice sentences from your completed fill-in-the-blank exercises. Recording is optional.</p>
          {!saved.length && <p className="notice">Complete a fill-in-the-blank exercise in Practice to unlock a sentence.</p>}
          {!!saved.length && <ul className="space-y-3">
            {saved.map(word => {
              const item = sentenceExercise(word)
              return <li key={word.id} className="panel space-y-3">
                <p className="text-lg font-semibold" lang="hi">{item.sentence.replace('____', () => item.hindi)}</p>
                {item.meaning && <p className="text-sm text-slate-600">{item.meaning}</p>}
                <button type="button" onClick={() => choose(word.id)}>Practice sentence</button>
              </li>
            })}
          </ul>}
          <a className="action" href="#practice">Back to word practice</a>
        </>
      )}
    </section>
  )
}
