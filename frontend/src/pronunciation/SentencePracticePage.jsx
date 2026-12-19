import { useEffect, useMemo, useRef, useState } from 'react'
import SentencePracticeCard from './SentencePracticeCard.jsx'
import FillBlankPractice from './FillBlankPractice.jsx'
import { sentenceExercise } from './sentenceClue.js'
import { hasEnglishMeaning, loadSentenceWords, passMark, sentencePracticeWords, searchSentenceWords, passed, readProgress, recordAttempt, request, updateProgress, watchProgress } from './progress.js'

export default function SentencePracticePage({ reviewId = '', initialMode = 'speak', userId }) {
  const [progress, setProgress] = useState(readProgress)
  const [selected, setSelected] = useState(reviewId)
  const [mode, setMode] = useState(initialMode)
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(30)
  const [catalog, setCatalog] = useState(() => new Map())
  const [catalogError, setCatalogError] = useState('')
  const [retry, setRetry] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)
  const pending = useRef(false)

  useEffect(() => watchProgress(setProgress), [])

  const completed = useMemo(() => sentencePracticeWords(progress), [progress])
  // Only fetch metadata missing from existing saved accounts; new completions
  // already retain their practice word with its example and English meaning.
  const missingKey = JSON.stringify(completed.filter(word => (!word.sentence || !hasEnglishMeaning(word.english)) && !catalog.has(word.id)).map(word => word.id))
  useEffect(() => {
    const ids = JSON.parse(missingKey)
    if (!ids.length) return
    const controller = new AbortController()
    async function loadWords() {
      const loaded = new Map()
      try {
        for (let start = 0; start < ids.length; start += 250) {
          const batch = ids.slice(start, start + 250)
          const words = await loadSentenceWords(batch, controller.signal)
          for (const id of batch) loaded.set(id, null)
          for (const word of words) loaded.set(word.id, word)
        }
        if (!controller.signal.aborted) {
          setCatalog(previous => new Map([...previous, ...loaded]))
          setCatalogError('')
        }
      } catch (failure) {
        if (!controller.signal.aborted) setCatalogError(failure.message)
      }
    }
    loadWords()
    return () => controller.abort()
  }, [missingKey, retry])

  const words = useMemo(() => completed.map(word => ({ ...word, ...catalog.get(word.id) })), [completed, catalog])
  const filtered = searchSentenceWords(words, query)
  const selectedWord = words.find(word => word.id === selected)
  const exercise = useMemo(() => selectedWord?.sentence?.includes('____') ? sentenceExercise(selectedWord) : null, [selectedWord])
  const loading = missingKey !== '[]' && !catalogError

  function choose(id) {
    setSelected(id)
    setResult(null)
    setError('')
  }

  function changeMode(next) {
    setMode(next)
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
      const correct = passed(evaluation, target, true)
      await updateProgress(null, current => recordAttempt(current, exercise, correct, {
        source: 'Sentence Practice', score: evaluation.score,
        answer: evaluation.heard, target, audioMs: Math.round(pcm.byteLength / 32),
      }), undefined, userId)
      setResult({ ...evaluation, correct, threshold: passMark(evaluation, target, true) })
    } catch (failure) {
      setError(failure.message)
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  async function answerBlank(correct, answer) {
    if (pending.current || !exercise) return
    pending.current = true
    setBusy(true)
    setError('')
    try {
      await updateProgress(null, current => recordAttempt(current, exercise, correct, {
        source: 'Fill in the blank', answer,
      }), undefined, userId)
      setResult({ correct })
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
      <div className="sentence-mode" role="group" aria-label="Sentence practice mode">
        <button type="button" aria-pressed={mode === 'fill'} disabled={busy} onClick={() => changeMode('fill')}>Fill in the blank</button>
        <button type="button" aria-pressed={mode === 'speak'} disabled={busy} onClick={() => changeMode('speak')}>Speak sentence</button>
      </div>
      {selected ? <>
        <button type="button" disabled={busy} onClick={() => choose('')}>All completed words</button>
        {exercise ? mode === 'fill' ? (
          <FillBlankPractice key={selected} exercise={exercise} words={words} busy={busy} result={result}
            onAnswer={answerBlank} onRetry={() => setResult(null)} onSpeak={() => changeMode('speak')} onDone={() => choose('')} />
        ) : (
          <SentencePracticeCard key={exercise.id} exercise={exercise} busy={busy} onRecording={checkRecording}
            feedback={result ? (result.correct ? 'Good match!' : 'Try again.') : ''}>
            {result && <div className="notice space-y-2" role="status">
              <p className="text-2xl font-bold">Match score: {result.score}%</p>
              <p>Pass mark: {result.threshold}%</p>
              <p>Recognized: {result.heard?.trim() || 'No speech detected'}</p>
            </div>}
            <button className="primary" type="button" disabled={busy} onClick={() => choose('')}>Done practicing</button>
          </SentencePracticeCard>
        ) : <p className="notice" role="status">{loading ? 'Loading sentence…' : 'No sentence available for this word.'}</p>}
      </> : <>
        <label className="sr-only" htmlFor="sentence-search">Search completed words</label>
        <input id="sentence-search" className="field w-full" type="search" placeholder="Type in English or Hindi" value={query}
          onChange={event => { setQuery(event.target.value); setLimit(30) }} />
        {!words.length && <p className="panel">Complete a word in Practice to unlock its sentence.</p>}
        {loading && <p role="status" className="text-sm text-slate-600">Loading completed words…</p>}
        {!!words.length && !filtered.length && !loading && <p className="notice">No matching words.</p>}
        <ul className="space-y-3">
          {filtered.slice(0, limit).map(word => <li key={word.id} className="panel flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 break-words"><h2 className="font-bold text-lg" lang="hi">{word.hindi}</h2>
              {word.romanized && <p className="text-rose-800">{word.romanized}</p>}
              {hasEnglishMeaning(word.english) && <p className="text-sm text-slate-600">{word.english}</p>}
            </div>
            <button type="button" onClick={() => choose(word.id)}>{mode === 'fill' ? 'Fill in the blank' : 'Speak sentence'}</button>
          </li>)}
        </ul>
        {filtered.length > limit && <button type="button" onClick={() => setLimit(limit + 30)}>Show more</button>}
        <a className="action" href="#practice">Back to word practice</a>
      </>}
      {catalogError && <div className="notice" role="alert">{catalogError} <button type="button" onClick={() => { setCatalogError(''); setRetry(value => value + 1) }}>Retry</button></div>}
      {error && <p className="notice" role="alert">{error}</p>}
    </section>
  )
}
