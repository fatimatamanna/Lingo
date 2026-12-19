import { useEffect, useRef, useState } from 'react'
import { playHindi, stopAudio } from './audio.js'
import { datasetClue, onlineClue } from './sentenceClue.js'
import { historyForApi, readProgress, request } from './progress.js'

function EnglishClue({ exercise }) {
  const local = datasetClue(exercise)
  const [clue, setClue] = useState(local)
  const pending = useRef(null)
  useEffect(() => {
    if (local) return
    let active = true
    pending.current ??= onlineClue(exercise)
    pending.current.then(value => { if (active) setClue(value) }).catch(() => { if (active) setClue('') })
    return () => { active = false }
  }, [exercise, local])
  return clue ? <p className="text-base text-gray-700" lang="en">{clue}</p> : null
}

export default function FillBlankPractice({ exercise, words, busy, result, onAnswer, onRetry, onSpeak, onDone }) {
  const [choices, setChoices] = useState(null)
  const [answer, setAnswer] = useState('')
  const [audioStatus, setAudioStatus] = useState('')
  const fallback = useRef(words)
  const initialExercise = useRef(exercise)
  const exerciseId = exercise.id
  useEffect(() => {
    const controller = new AbortController()
    request('review', { word: exerciseId, history: historyForApi(readProgress()) }, { signal: controller.signal })
      .then(({ choices }) => { if (!controller.signal.aborted) setChoices([...new Map(choices.map(choice => [choice.id, choice])).values()]) })
      .catch(() => {
        if (controller.signal.aborted) return
        const alternatives = fallback.current.filter(word => word.id !== exerciseId).slice(0, 2)
        const options = [initialExercise.current, ...alternatives]
        for (let i = options.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1)); [options[i], options[j]] = [options[j], options[i]]
        }
        setChoices(options)
      })
    return () => { controller.abort(); stopAudio() }
  }, [exerciseId])

  const complete = result?.correct
  const sentence = complete ? exercise.sentence.replace('____', () => exercise.hindi) : exercise.sentence
  const normalize = text => text.trim().normalize('NFC').toLowerCase()
  function submit(event) {
    event.preventDefault()
    const correct = [exercise.hindi, exercise.romanized].some(word => word && normalize(word) === normalize(answer))
    onAnswer(correct, answer.trim())
  }
  return (
    <article className="practice-card space-y-5">
      <h2 className="text-lg font-semibold">{complete ? 'Correct!' : 'Choose the missing word'}</h2>
      <p className="text-2xl leading-relaxed" lang="hi">{sentence}</p>
      <button type="button" disabled={busy} onClick={() => playHindi(sentence.replace('____', '…'), setAudioStatus)}>Listen to sentence</button>
      {audioStatus && <p role="status">{audioStatus}</p>}
      {complete ? <>
        {exercise.meaning && <p className="text-gray-600">{exercise.meaning}</p>}
        <div className="flex flex-wrap justify-center gap-2">
          <button type="button" onClick={onSpeak}>Speak sentence</button>
          <button type="button" onClick={() => { setAnswer(''); onRetry() }}>Try again</button>
          <button className="primary" type="button" onClick={onDone}>Choose another word</button>
        </div>
      </> : <>
        <EnglishClue exercise={exercise} />
        {choices === null ? <p role="status">Loading choices…</p> : choices.length > 1 && choices.some(choice => choice.id === exercise.id) ? (
          <div className="flex flex-wrap justify-center gap-2">
            {choices.map(choice => <button type="button" className="gap-2" key={choice.id} disabled={busy} onClick={() => onAnswer(choice.id === exercise.id, choice.hindi)}>
              <span lang="hi">{choice.hindi}</span> {choice.romanized && <span>({choice.romanized})</span>}
            </button>)}
          </div>
        ) : <form className="flex flex-wrap justify-center gap-2" onSubmit={submit}>
          <input className="field" value={answer} onChange={event => setAnswer(event.target.value)} placeholder="Type the missing word" aria-label="Missing word" required disabled={busy} />
          <button className="primary" disabled={busy || !answer.trim()}>Check answer</button>
        </form>}
        {result && !result.correct && <p className="notice" role="status">Try another answer.</p>}
      </>}
    </article>
  )
}
