import { request } from './pronunciation/progress.js'

export async function translateText(input, direction) {
  const text = input.trim().normalize('NFC')
  const [sourceLanguage, targetLanguage] = direction.split('-')
  const options = { sourceLanguage, targetLanguage }
  try {
    return await request('translate', { text, direction })
  } catch (error) {
    if (error.status !== 503) throw error
  }
  let translator
  try {
    const api = globalThis.Translator
    if (!api || await api.availability(options) === 'unavailable') throw new Error()
    translator = await api.create(options)
    const translation = await translator.translate(text)
    if (!translation.trim()) throw new Error()
    return { translation, source: 'machine' }
  } catch {
    throw new Error('No dictionary match. For full sentences, use a browser with Hindi translation enabled or start local LibreTranslate on port 5000 with English and Hindi.')
  } finally {
    translator?.destroy()
  }
}
