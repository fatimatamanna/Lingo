import { useEffect, useMemo, useRef, useState } from 'react'
import PronunciationPractice from './PronunciationPractice.jsx'
import SentencePracticeCard from './SentencePracticeCard.jsx'
import { playHindi, stopAudio } from './audio.js'
import { datasetClue, onlineClue, sentenceExercise } from './sentenceClue.js'
import { wordFeedback } from './feedback.js'
import { passed, historyForApi, recordAttempt, rememberSentence, request, selectWord, updateProgress, watchProgress } from './progress.js'

function EnglishClue({ exercise }) {
  const local = datasetClue(exercise)
  const [clue, setClue] = useState(local)
  const [error, setError] = useState('')
  const pending = useRef(null)
  useEffect(() => {
    if (local) return
    let active = true
    pending.current ??= onlineClue(exercise)
    pending.current.then(value => {
      if (active) setClue(value)
    }).catch(() => {
      if (active) setError('English clue unavailable. You can still choose an answer.')
    })
    return () => { active = false }
  }, [exercise, local])
  return <p className="mb-5 text-base text-gray-700" lang="en" role="status">
    {clue || error || 'Loading English clue…'}
  </p>
}

function ListenToBlank({ sentence, busy }) {
  const [status, setStatus] = useState('')
  useEffect(() => () => stopAudio(), [])
  return (
    <div className="mb-5 space-y-2">
      <button type="button" disabled={busy} onClick={() => playHindi(sentence.replace('____', '…'), setStatus)}>
        Listen to sentence
      </button>
      {status && <p role="status">{status}</p>}
    </div>
  )
}

export default function VocabularyPractice({ reviewId = '' }) {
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
      if (!reviewId) return current.active ? current : selectWord(current, controller.signal)
      if (current.replay?.word.id === reviewId && current.replay.stage !== 'complete') return current
      if (!(Object.hasOwn(current.history, reviewId) && current.history[reviewId].mistakes > 0)) {
        throw new Error('Choose a word from your practice history.')
      }
      const review = await request('review', { word: reviewId, history: {} }, { signal: controller.signal })
      return { ...current, replay: { word: review.exercises[0], stage: 'learn' } }
    }
    updateProgress(null, open, controller.signal)
      .then((updated) => { if (updated) setProgress(updated) })
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message) })
      .finally(() => { if (!controller.signal.aborted) setBusy(false) })
    return () => {
      controller.abort()
      unwatch()
    }
  }, [reviewId])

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
      })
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

  function checkRecording(pcm, sentence = false) {
    return commit(async (current, active) => {
      const word = sentence ? sentenceExercise(active.review.exercises[active.index]) : active.word
      const target = sentence ? word.sentence.replace('____', () => word.hindi) : word.hindi
      const path = `pronunciation?word=${encodeURIComponent(target)}${sentence ? '&kind=sentence' : `&romanized=${encodeURIComponent(word.romanized || '')}`}`
      const result = await request(path, pcm, { raw: true })
      const { heard, score } = result
      const correct = passed(result)
      if (!Number.isFinite(score)) throw new Error('No score received. Please record again.')
      const advice = !sentence && !correct ? wordFeedback(word, heard || '') : null
      const updated = recordAttempt(current, word, correct, {
        source: sentence ? 'Sentence Practice' : 'Practice',
        answer: heard, target, score, audioMs: Math.round(pcm.byteLength / 32),
      })
      const evaluation = { ...result, correct }
      if (advice) return { progress: updated, message: advice, evaluation }
      if (correct && !sentence) {
        return { evaluation, progress: { ...updated, [slot]: { ...active, stage: 'prepare' } } }
      }
      return {
        progress: updated, evaluation,
        message: correct ? 'Sentence recognized!' : heard
          ? `Heard “${heard.trim()}”. Try the whole sentence again at a steady pace.`
          : 'No speech was detected. Try recording again.',
      }
    })
  }

  function startSentences() {
    return commit(async (current, active) => {
      const review = await request('review', { word: active.word.id, history: reviewId ? {} : historyForApi(current) })
      return { progress: { ...current, [slot]: { ...active, stage: 'sentences', review, index: 0 } } }
    })
  }

  function answerSentence(choice) {
    return commit((current, active) => {
      const exercise = sentenceExercise(active.review.exercises[active.index])
      if (choice.id !== exercise.id) {
        return { progress: recordAttempt(current, exercise, false, { source: 'Fill in the blank', answer: choice.hindi }), message: 'Try another word for this sentence.' }
      }
      const graded = recordAttempt(current, exercise, true, { source: 'Fill in the blank', answer: choice.hindi })
      return { progress: { ...rememberSentence(graded, exercise), [slot]: { ...active, filled: true } } }
    })
  }

  function nextWord() {
    return commit(async (current, active) => {
      const id = active.word.id
      const history = { ...current.history, [id]: { ...current.history[id], completed: true } }
      return { progress: await selectWord({ ...current, history }) }
    })
  }

  function continueSentence() {
    return commit((current, active) => {
      if (active.index + 1 < active.review.exercises.length) {
        return { progress: { ...current, [slot]: { ...active, index: active.index + 1, filled: false } } }
      }
      const id = active.word.id
      return {
        progress: {
          ...current,
          [slot]: { word: active.word, stage: 'complete' },
          history: { ...current.history, [id]: { ...current.history[id], completed: true } },
        },
      }
    })
  }

  const active = progress?.[slot]
  const rawExercise = active?.review?.exercises[active.index]
  const exercise = useMemo(() => sentenceExercise(rawExercise), [rawExercise])
  const practicingWord = active?.stage === 'learn' || active?.stage === 'pronounce'
  const learning = active?.stage === 'learn'
  const stepLabel = learning ? 'Listen and practice' : practicingWord ? 'Say the word' : 'Use the word in context'

  return (
    <section className="practice space-y-5" aria-labelledby="practice-heading">
      <h1 id="practice-heading" className="page-heading">{reviewId ? 'Word review' : 'Pronunciation Practice'}</h1>
      {active && active.stage !== 'complete' && (
        <div className="space-y-2">
          <p id="lesson-stage" className="text-sm font-semibold text-slate-700">{stepLabel}</p>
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
          <p className="text-xl font-bold text-violet-950" role="status">
            Good match for “<span lang="hi">{active.word.hindi}</span>”! {!reviewId && 'You’re ready for the next word.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {!reviewId && <button className="primary" type="button" disabled={busy} onClick={nextWord}>Next word</button>}
            <button type="button" disabled={busy} onClick={startSentences}>Fill in the blanks</button>
          </div>
        </div>
      )}
      {exercise && !active.filled && (
        <article className="practice-card">
          <p className="text-sm font-medium text-violet-800">Sentence {active.index + 1} of {active.review.exercises.length}</p>
          <h2 className="mt-2 font-semibold">Choose the word that completes the sentence</h2>
          <p className="my-5 text-2xl leading-relaxed text-violet-950" lang="hi">{exercise.sentence}</p>
          <ListenToBlank key={exercise.id + exercise.sentence} sentence={exercise.sentence} busy={busy} />
          <EnglishClue key={exercise.id + exercise.sentence} exercise={exercise} />
          <div className="flex flex-wrap justify-center gap-2">
            {active.review.choices.map((choice) => (
              <button type="button" key={choice.id} disabled={busy} onClick={() => answerSentence(choice)}>
                <span lang="hi">{choice.hindi}</span> <span>({choice.romanized})</span>
              </button>
            ))}
          </div>
          {!reviewId && <button className="mt-5" type="button" disabled={busy} onClick={nextWord}>Back to word practice</button>}
        </article>
      )}
      {exercise && active.filled && (
        <>
          <div className="panel space-y-3 text-center">
          <p className="text-sm text-gray-600">Recording is optional. This sentence is saved in Sentence Practice.</p>
          <div className="flex flex-wrap justify-center gap-2">
            {active.index + 1 < active.review.exercises.length ? (
              <button className="primary" type="button" disabled={busy} onClick={continueSentence}>Next sentence</button>
            ) : (
              <button className="primary" type="button" disabled={busy} onClick={reviewId ? continueSentence : nextWord}>
                {reviewId ? 'Finish review' : 'Back to word practice'}
              </button>
            )}
            {!reviewId && active.index + 1 < active.review.exercises.length && (
              <button type="button" disabled={busy} onClick={nextWord}>Back to word practice</button>
            )}
          </div>
          </div>
          <SentencePracticeCard key={exercise.id} exercise={exercise} busy={busy} feedback={feedback}
            onRecording={(pcm) => checkRecording(pcm, true)} />
        </>
      )}
      {active?.stage === 'complete' && (
        <div className="practice-card space-y-4">
          <p className="text-xl font-bold text-violet-950" role="status">{reviewId ? 'Review complete!' : 'Lesson complete!'}</p>
          {reviewId ? <a className="action primary" href="#history">Back to history</a> : (
            <button className="primary" type="button" disabled={busy} onClick={nextWord}>Next word</button>
          )}
        </div>
      )}
      {feedback && !practicingWord && !active?.filled && <p className="notice" role="status">{feedback}</p>}
      {evaluation && typeof evaluation.score === 'number' && (
    <div className="bg-violet-50 rounded-2xl p-6 space-y-4">

        <h2 className="text-xl font-bold text-violet-950">
            Your Practice Results
        </h2>

        <div className="flex justify-between items-center">
            <span>Text match score</span>
            <span className="text-3xl font-bold text-violet-700">
                {evaluation.score}%
            </span>
        </div>

        <div className="w-full bg-violet-100 rounded-full h-3">
            <div
                className="bg-violet-600 rounded-full h-3"
                style={{ width: `${evaluation.score}%` }}
            />
        </div>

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
