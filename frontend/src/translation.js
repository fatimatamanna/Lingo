import { request } from './pronunciation/progress.js'

export async function translateText(input, direction) {
  const text = input.trim().normalize('NFC')
  const [sourceLanguage, targetLanguage] = direction.split('-')
  const options = { sourceLanguage, targetLanguage }
  let providerError
  try {
    return await request('translate', { text, direction })
  } catch (error) {
    if (error.status !== 503) throw error
    providerError = error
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
    throw providerError
  } finally {
    translator?.destroy()
  }
}
