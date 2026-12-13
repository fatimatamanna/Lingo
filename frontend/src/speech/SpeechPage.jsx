import { useState } from 'react'
import { mockWords } from '../pronunciation/mockWords.js'
import MicRecorder from './MicRecorder.jsx'

// Speak a word -> whisper.cpp transcribes it -> Diya's evaluator scores it.
// Words come from Diya's list until a shared word list is on main.
export default function SpeechPage() {
  const [mode, setMode] = useState('word')
  const [index, setIndex] = useState(0)
  const [evaluation, setEvaluation] = useState(null)
  const word = mockWords[index]

  function goTo(next) {
    setIndex((next + mockWords.length) % mockWords.length)
    setEvaluation(null)
  }

  function switchMode(next) {
    setMode(next)
    setEvaluation(null)
  }

  return (
    <section className="mx-auto max-w-xl" aria-labelledby="speak-heading">
      <h1 id="speak-heading" className="mb-2 text-3xl font-bold">Speak Hindi</h1>
      <p className="mb-6 text-gray-500">Say it out loud. Lingo writes down what it hears.</p>

      <div className="mb-6 inline-flex rounded-xl bg-violet-50 p-1" role="tablist" aria-label="Speaking mode">
        {[
          ['word', 'Say a word'],
          ['free', 'Say anything'],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={mode === id}
            onClick={() => switchMode(id)}
            className={`rounded-lg px-4 py-2 text-sm font-semibold ${
              mode === id ? 'bg-white text-violet-900 shadow-sm' : 'text-violet-700 hover:bg-violet-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === 'word' ? (
        <>
          <div className="mb-2 flex justify-between text-sm text-gray-500">
            <span>{word.category}</span>
            <span>
              {index + 1} / {mockWords.length}
            </span>
          </div>

          <div className="rounded-2xl bg-violet-50 p-8 text-center">
            <p className="text-sm text-gray-500">SAY THIS WORD</p>
            <h2 className="mt-4 text-5xl font-bold" lang="hi">{word.hindi}</h2>
            <p className="mt-3 text-xl text-violet-800" lang="hi-Latn">{word.romanized}</p>
            <p className="mt-1 text-gray-600">{word.english}</p>
          </div>

          <div className="mt-6">
            <MicRecorder key={word.id} expected={word.hindi} onResult={(data) => setEvaluation(data.evaluation ?? null)} />
          </div>

          {evaluation && <Feedback result={evaluation} />}

          <div className="mt-6 flex gap-3">
            <button type="button" onClick={() => goTo(index - 1)} className="flex-1 rounded-lg border p-3">
              Previous
            </button>
            <button type="button" onClick={() => goTo(index + 1)} className="flex-1 rounded-lg bg-violet-600 p-3 text-white">
              {evaluation ? 'Next Word' : 'Skip Word'}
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
      <h3 className="text-xl font-bold">{result.matched ? 'Great job!' : 'Keep practicing!'}</h3>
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
      <p className="mt-3">{result.feedback}</p>
    </div>
  )
}
