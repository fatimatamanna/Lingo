import { useState } from 'react'
import { mockWords } from '../pronunciation/mockWords.js'
import PronunciationPractice from '../pronunciation/PronunciationPractice.jsx'
import { PASS_SCORE, passed, recordAttempt, request, updateProgress } from '../pronunciation/progress.js'
import MicRecorder from './MicRecorder.jsx'

// Speak a word -> whisper.cpp transcribes it -> Diya's evaluator scores it.
// Words come from Diya's list until a shared word list is on main.
export default function SpeechPage({ pronunciation, reviewId }) {
  const [mode, setMode] = useState('word')
  const [index, setIndex] = useState(() => Math.max(0, mockWords.findIndex(w => w.hindi === reviewId)))
  const [evaluation, setEvaluation] = useState(null)
  const word = mockWords[index]
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const source = pronunciation ? 'Pronunciation' : 'Speak'
  const canAdvance = !busy && evaluation && passed(evaluation)

  function beginAttempt() {
    setEvaluation(null)
    setError('')
  }

  async function grade(result, audioMs) {
    setBusy(true)
    setEvaluation(null)
    setError('')
    try {
      if (!Number.isFinite(result?.score)) throw new Error('No score received. Please record again.')
      await updateProgress(null, current => recordAttempt(current, word, passed(result), {
        source, score: result.score, answer: result.recognized, audioMs,
      }))
      setEvaluation(result)
    } catch (failure) {
      setError('Result not saved. ' + failure.message)
    } finally {
      setBusy(false)
    }
  }

  async function checkRecording(pcm) {
    setBusy(true)
    setEvaluation(null)
    try {
      const result = await request('pronunciation?word=' + encodeURIComponent(word.hindi), pcm, { raw: true })
      await grade({ ...result, expected: word.hindi, recognized: result.heard }, Math.round(pcm.byteLength / 32))
    } finally {
      setBusy(false)
    }
  }

  function goTo(next) {
    setIndex((next + mockWords.length) % mockWords.length)
    setEvaluation(null)
    setError('')
  }

  function switchMode(next) {
    setMode(next)
  }

  return (
    <section className="mx-auto max-w-xl" aria-labelledby="speak-heading">
      <h1 id="speak-heading" className="mb-2 text-3xl font-bold">{pronunciation ? 'Pronunciation' : 'Speak Hindi'}</h1>
      <p className="mb-6 text-gray-500">{mode === 'free' ? 'Free speech is transcribed without a score.' : `Score ${PASS_SCORE}% or higher to continue. Scored answers are saved in this browser.`}</p>

      {!pronunciation && <div className="mb-6 inline-flex rounded-xl bg-violet-50 p-1" role="tablist" aria-label="Speaking mode">
        {[
          ['word', 'Say a word'],
          ['free', 'Say anything'],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            disabled={busy}
            aria-selected={mode === id}
            onClick={() => switchMode(id)}
            className={`rounded-lg px-4 py-2 text-sm font-semibold ${
              mode === id ? 'bg-white text-violet-900 shadow-sm' : 'text-violet-700 hover:bg-violet-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>}

      {mode === 'word' ? (
        <>
          <div className="mb-2 flex justify-between text-sm text-gray-500">
            <span>{word.category}</span>
            <span>
              {index + 1} / {mockWords.length}
            </span>
          </div>

          {pronunciation ? (
            <PronunciationPractice key={word.id} word={word} onStart={beginAttempt} busy={busy} onRecording={checkRecording} />
          ) : <>
          <div className="rounded-2xl bg-violet-50 p-8 text-center">
            <p className="text-sm text-gray-500">SAY THIS WORD</p>
            <h2 className="mt-4 text-5xl font-bold" lang="hi">{word.hindi}</h2>
            <p className="mt-3 text-xl text-violet-800" lang="hi-Latn">{word.romanized}</p>
            <p className="mt-1 text-gray-600">{word.english}</p>
          </div>

          <div className="mt-6">
            <MicRecorder key={word.id} expected={word.hindi} onStart={beginAttempt} onResult={data => grade(data.evaluation, Math.round((data.durationSeconds ?? 0) * 1000))} />
          </div>

          </>}
          {error && <p role="alert">{error}</p>}
          {evaluation && <Feedback result={evaluation} />}

          <div className="mt-6 flex gap-3">
            <button type="button" disabled={!canAdvance} onClick={() => goTo(index - 1)} className="flex-1 rounded-lg border p-3 disabled:opacity-50">
              Previous
            </button>
            <button type="button" disabled={!canAdvance} onClick={() => goTo(index + 1)} className="flex-1 rounded-lg bg-violet-600 p-3 text-white disabled:opacity-50">
              {canAdvance ? 'Next word' : 'Match the word to continue'}
            </button>
          </div>
        </>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <p className="mb-4 text-center text-gray-600">
            Try a sentence, like <span lang="hi" className="font-semibold">मेरा नाम … है</span>{' '}
            <span className="text-gray-400">(my name is …)</span>
          </p>
          <MicRecorder maxSeconds={30} />
        </div>
      )}
    </section>
  )
}

// Same layout as the result card on Diya's Pronunciation page.
function Feedback({ result }) {
  return (
    <div className="mt-6 rounded-xl border p-5" data-testid="feedback">
      <h3 className="text-xl font-bold">{passed(result) ? 'Good match!' : 'Mistake · Try again'}</h3>
      <p className="my-4 text-4xl font-bold text-violet-600">{result.score}%</p>
      <p className="text-gray-500">Text-match score</p>
      <div className="mt-3 h-2 rounded-full bg-gray-200">
        <div className="h-2 rounded-full bg-violet-500" style={{ width: `${result.score}%` }} />
      </div>
      <p className="mt-4">
        Expected: <span lang="hi">{result.expected}</span>
      </p>
      <p>
        Recognized: <span lang="hi">{result.recognized || 'None'}</span>
      </p>
      <p className="mt-3">{passed(result) ? 'You can continue.' : 'Listen again and aim for ' + PASS_SCORE + '% or higher.'}</p>
    </div>
  )
}
