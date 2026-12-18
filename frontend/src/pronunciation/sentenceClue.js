import { translateText } from '../translation.js'

const BLANK = '____'

// Older saved lessons can contain paragraphs. Keep the sentence with the
// blank and its source translation only when the sentence counts align.
export function sentenceExercise(exercise) {
  if (!exercise?.sentence) return exercise
  const split = text => text.match(/[^।॥.!?]+[।॥.!?]*|[।॥.!?]+/gu)?.map(s => s.trim()).filter(Boolean) ?? []
  const sentences = split(exercise.sentence)
  const index = sentences.findIndex(sentence => sentence.includes(BLANK))
  if (index < 0 || sentences.length <= 1) return exercise
  const meanings = split(exercise.meaning ?? '')
  return {
    ...exercise,
    sentence: sentences[index],
    meaning: meanings.length === sentences.length ? meanings[index] : '',
  }
}

function maskAnswer(text, exercise) {
  if (!exercise.english) return text
  const terms = exercise.english.split(/[,;]/).map(t => t.trim()).filter(Boolean)
  let clue = text
  for (const term of terms) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    clue = clue.replace(new RegExp('\\b' + escaped + '\\b', 'giu'), BLANK)
  }
  return clue
}

export function datasetClue(exercise) {
  if (!exercise.meaning || !exercise.english) return ''
  const clue = maskAnswer(exercise.meaning, exercise)
  return clue !== exercise.meaning && clue.split(BLANK).length === 2 ? clue : ''
}

export async function onlineClue(exercise) {
  // The completed Hindi sentence and its answer are never sent for the clue.
  try {
    const { translation } = await translateText(exercise.sentence, 'hi-en')
    const normalized = maskAnswer(translation.replace(/_{2,}/g, BLANK), exercise)
    if (normalized.split(BLANK).length === 2) return normalized
  } catch (error) {
    if (error.status === 429) throw error
  }
  // Some providers drop placeholders, so translate the surrounding fragments.
  const parts = exercise.sentence.split(BLANK)
  if (parts.length !== 2) throw new Error('English clue unavailable.')
  const translated = []
  for (const part of parts) {
    const text = part.trim()
    if (/\p{L}/u.test(text)) translated.push((await translateText(text, 'hi-en')).translation)
    else translated.push(text)
  }
  const clue = maskAnswer(translated.join(' ' + BLANK + ' ').trim(), exercise)
  if (clue.split(BLANK).length !== 2) throw new Error('English clue unavailable.')
  return clue
}
