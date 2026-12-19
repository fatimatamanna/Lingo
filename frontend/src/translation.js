import { request } from './pronunciation/progress.js'

const hindiScript = /[\u0900-\u097f]/u
const romanMarkers = new Set('mai main mein mujhe tum aap hum mera meri mere aaj kal khush bahut nahi nahin kya kyun kaise hu hun hoon hai hain gaya gayi raha rahi rahe chahiye'.split(' '))
const strongRomanMarkers = new Set('mujhe nahi nahin hoon hain gaya gayi raha rahi chahiye'.split(' '))

export function validTranslation(source, answer, direction) {
  if (typeof answer !== 'string' || !answer.trim() || answer.trim().toLowerCase() === source.trim().toLowerCase()) return false
  if (direction === 'en-hi') return hindiScript.test(answer)
  if (hindiScript.test(answer)) return false
  const words = answer.toLowerCase().match(/[a-z]+/g) ?? []
  return words.filter(word => romanMarkers.has(word)).length < 2 && !words.some(word => strongRomanMarkers.has(word))
}

export async function translateText(input, direction) {
  const text = input.trim().normalize('NFC')
  const [sourceLanguage, targetLanguage] = direction.split('-')
  const options = { sourceLanguage, targetLanguage }
  let providerError
  let sourceText
  try {
    const result = await request('translate', { text, direction })
    sourceText = result.sourceText ?? text
    if (validTranslation(sourceText, result.translation, direction)) return result
    providerError = new Error('Could not get a reliable translation. Try again.')
  } catch (error) {
    if (error.status !== 503 && error.status !== 429) throw error
    providerError = error
    sourceText = error.sourceText ?? text
  }
  // Browser translation also expects actual Hindi text for hi-en.
  if (direction === 'hi-en' && !hindiScript.test(sourceText)) throw providerError
  let translator
  try {
    const api = globalThis.Translator
    if (!api || await api.availability(options) === 'unavailable') throw new Error()
    translator = await api.create(options)
    const translation = await translator.translate(sourceText)
    if (!validTranslation(sourceText, translation, direction)) throw new Error()
    return { translation, source: 'machine' }
  } catch {
    throw providerError
  } finally {
    translator?.destroy()
  }
}
