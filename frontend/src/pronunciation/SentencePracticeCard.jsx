import { useState } from 'react'
import { translateText } from '../translation.js'
import PronunciationPractice from './PronunciationPractice.jsx'

export default function SentencePracticeCard({ exercise, onRecording, busy, feedback, children }) {
  const [meaning, setMeaning] = useState(exercise.meaning ?? '')
  const [translationStatus, setTranslationStatus] = useState('')
  const [translating, setTranslating] = useState(false)
  const sentence = exercise.sentence.replace('____', () => exercise.hindi)

  async function translate() {
    setTranslating(true)
    setTranslationStatus('')
    try {
      const { translation } = await translateText(sentence, 'hi-en')
      setMeaning(translation)
    } catch (error) {
      setTranslationStatus(error.message)
    } finally {
      setTranslating(false)
    }
  }

  return (
    <div className="w-full space-y-4 text-center">
      <PronunciationPractice word={{ hindi: sentence }} sentence busy={busy} onRecording={onRecording} />
      {feedback && <p role="status">{feedback}</p>}
      {meaning ? (
        <p className="notice"><strong>English meaning</strong><br />{meaning}</p>
      ) : (
        <button type="button" disabled={translating} onClick={translate}>Translate the sentence</button>
      )}
      {translationStatus && <p role="alert">{translationStatus}</p>}
      {children}
    </div>
  )
}
