import dataUrl from '@echogarden/espeak-ng-emscripten/espeak-ng.data?url'

let engine
let context
let source
let generation = 0

async function loadVoice() {
  const [{ default: init }, response] = await Promise.all([
    import('@echogarden/espeak-ng-emscripten'), fetch(dataUrl),
  ])
  if (!response.ok) throw new Error('Missing voice data')
  const data = await response.arrayBuffer()
  const module = await init({ getPreloadedPackage: () => data })
  const voice = new module.eSpeakNGWorker()
  if (voice.set_voice('hi') !== 0) throw new Error('Missing Hindi voice')
  voice.set_rate(145)
  return voice
}

export function stopAudio() {
  generation++
  source?.stop()
  source = null
  window.speechSynthesis?.cancel()
}

export function playHindi(text, report) {
  stopAudio()
  const token = generation
  async function offline() {
    if (token !== generation) return
    report('Loading Hindi audio…')
    try {
      context ??= new AudioContext()
      await context.resume()
      engine ??= loadVoice().catch(error => { engine = null; throw error })
      const voice = await engine
      if (token !== generation) return
      const chunks = []
      voice.synthesize(text, samples => { chunks.push(samples) })
      const size = chunks.reduce((sum, chunk) => sum + chunk.length, 0)
      const buffer = context.createBuffer(1, size, voice.get_samplerate())
      const channel = buffer.getChannelData(0)
      let offset = 0
      for (const chunk of chunks) {
        for (const sample of chunk) channel[offset++] = sample / 32768
      }
      source = context.createBufferSource()
      source.buffer = buffer
      source.connect(context.destination)
      source.start()
      report('')
    } catch {
      if (token === generation) report('Could not play Hindi audio. Allow sound for this site and try again.')
    }
  }
  const synth = window.speechSynthesis
  const voice = synth?.getVoices().find(v => /^hi(-|_|$)/i.test(v.lang))
  if (!voice) return offline()
  const speech = new SpeechSynthesisUtterance(text)
  speech.lang = 'hi-IN'
  speech.voice = voice
  speech.rate = 0.8
  speech.onerror = offline
  synth.speak(speech)
}
