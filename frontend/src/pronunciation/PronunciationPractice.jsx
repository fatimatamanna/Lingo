import { useEffect, useLayoutEffect, useState } from 'react'

export default function PronunciationPractice({ words, onWordShown, onPracticeAgain }) {
  const [index, setIndex] = useState(0)
  const [listenMessage, setListenMessage] = useState('')
  const word = words[index]

  useEffect(() => {
    // Some browsers populate the voice list asynchronously after the first call.
    window.speechSynthesis?.getVoices()
    return () => window.speechSynthesis?.cancel()
  }, [])

  useLayoutEffect(() => {
    if (word) onWordShown(word.hindi)
  }, [word, onWordShown])

  function listen() {
    const speech = window.speechSynthesis
    const voice = speech?.getVoices().find(({ lang }) => /^hi(?:[-_]|$)/i.test(lang))
    if (!voice) {
      setListenMessage('No Hindi voice is available on this device.')
      return
    }
    const utterance = new SpeechSynthesisUtterance(word.hindi)
    utterance.lang = voice.lang
    utterance.voice = voice
    utterance.onerror = ({ error }) => {
      if (error !== 'canceled' && error !== 'interrupted') {
        setListenMessage('Could not play the Hindi pronunciation. Try Listen again.')
      }
    }
    speech.cancel()
    setListenMessage('')
    speech.speak(utterance)
  }

  function advance() {
    window.speechSynthesis?.cancel()
    setListenMessage('')
    setIndex(index + 1)
  }

  return (
    <>
      <div className="flex w-full items-center gap-3">
        <progress className="flex-1" aria-label="Round progress"
          value={Math.min(index + 1, words.length)} max={words.length} />
        <span>{Math.min(index + 1, words.length)} / {words.length}</span>
      </div>
      {word ? (
        <article className="w-full rounded-xl border border-gray-300 p-6 text-center">
          <p className="text-sm text-gray-600">{word.category}</p>
          <h3 className="mt-3 text-4xl font-bold" lang="hi">{word.hindi}</h3>
          <p className="mt-2 text-xl">{word.romanized}</p>
          <p className="mt-2">{word.english}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button type="button" onClick={listen}>Listen</button>
            <button type="button" onClick={() => {
              window.speechSynthesis?.cancel()
              setListenMessage('')
            }}>Try Again</button>
            <button type="button" onClick={advance}>Skip</button>
            <button type="button" onClick={advance}>Next</button>
          </div>
          {listenMessage && <p role="status" className="mt-3">{listenMessage}</p>}
        </article>
      ) : (
        <>
          <p role="status">Round complete.</p>
          <button type="button" onClick={onPracticeAgain}>Practice Again</button>
        </>
      )}
    </>
  )
}
