import { useEffect, useRef, useState } from 'react'

async function toPcm(chunks, rate) {
  const frames = chunks.reduce((total, chunk) => total + chunk.length, 0)
  if (frames < rate / 4) throw new Error('Recording too short. Say the full word before stopping.')
  const resampler = new OfflineAudioContext(1, Math.min(128000, Math.ceil(frames * 16000 / rate)), 16000)
  const source = resampler.createBufferSource()
  source.buffer = resampler.createBuffer(1, frames, rate)
  let offset = 0
  for (const chunk of chunks) {
    source.buffer.copyToChannel(chunk, 0, offset)
    offset += chunk.length
  }
  source.connect(resampler.destination)
  source.start()
  const samples = (await resampler.startRendering()).getChannelData(0)
  const pcm = new DataView(new ArrayBuffer(samples.length * 2))
  samples.forEach((sample, index) => {
    pcm.setInt16(index * 2, Math.max(-1, Math.min(1, sample)) * 32767, true)
  })
  return pcm.buffer
}

export default function PronunciationPractice({ word, busy, onRecording, sentence = false, feedback, learning = false, onFlip }) {
  const [status, setStatus] = useState('idle')
  const [message, setMessage] = useState('')
  const recording = useRef(null)
  const mounted = useRef(false)

  useEffect(() => {
    if (!learning) return
    window.speechSynthesis?.getVoices()
    return () => window.speechSynthesis?.cancel()
  }, [learning])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      recording.current?.dispose()
    }
  }, [])

  function listen() {
    const speech = window.speechSynthesis
    if (!speech) {
      setMessage('Pronunciation playback needs a browser with speech synthesis.')
      return
    }
    const voice = speech.getVoices().find(({ lang }) => /^hi(?:[-_]|$)/i.test(lang))
    if (!voice) {
      setMessage('Enable a Hindi text-to-speech voice on this device, then try Listen again.')
      return
    }
    const utterance = new SpeechSynthesisUtterance(word.hindi)
    utterance.lang = voice.lang
    utterance.voice = voice
    utterance.rate = 0.85
    utterance.onerror = ({ error }) => {
      if (mounted.current && error !== 'canceled' && error !== 'interrupted') {
        setMessage('Hindi playback is unavailable. Enable a Hindi voice on this device and try again.')
      }
    }
    speech.cancel()
    setMessage('')
    speech.speak(utterance)
  }

  async function start() {
    setMessage('')
    setStatus('requesting')
    let stream, context, recorder, timer
    const dispose = () => {
      clearTimeout(timer)
      recorder?.port.close()
      recorder?.disconnect()
      stream?.getTracks().forEach((track) => track.stop())
      if (context && context.state !== 'closed') void context.close()
      recording.current = null
    }
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode) {
        throw new Error('Recording needs a supported browser on localhost or HTTPS.')
      }
      context = new AudioContext()
      recording.current = { dispose }
      await context.resume()
      if (!mounted.current) return
      await context.audioWorklet.addModule(new URL('./microphone.js', import.meta.url))
      if (!mounted.current) return
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!mounted.current) {
        dispose()
        return
      }
      const rate = context.sampleRate
      const chunks = []
      recorder = new AudioWorkletNode(context, 'microphone', { channelCount: 1, channelCountMode: 'explicit' })
      recorder.port.onmessage = ({ data }) => chunks.push(data)
      const stop = async () => {
        if (recording.current?.stop !== stop) return
        dispose()
        if (!mounted.current) return
        setStatus('processing')
        try {
          const pcm = await toPcm(chunks, rate)
          if (mounted.current) await onRecording(pcm)
        } catch (error) {
          if (mounted.current) setMessage(error.message)
        } finally {
          if (mounted.current) setStatus('idle')
        }
      }
      recording.current = { stop, dispose }
      recorder.onprocessorerror = () => {
        dispose()
        if (mounted.current) {
          setMessage('The microphone stopped working. Try again.')
          setStatus('idle')
        }
      }
      stream.getAudioTracks()[0].onended = stop
      context.createMediaStreamSource(stream).connect(recorder)
      recorder.connect(context.destination)
      timer = setTimeout(stop, 7500)
      setStatus('recording')
    } catch (error) {
      dispose()
      if (mounted.current) {
        setMessage(error.name === 'NotAllowedError' ? 'Allow microphone access to say the word.' : error.message)
        setStatus('idle')
      }
    }
  }

  return (
    <article className="practice-card w-full">
      <h3 className={sentence ? 'text-2xl leading-relaxed font-semibold text-violet-950' : 'break-words text-4xl leading-snug font-bold text-violet-950 sm:text-5xl'} lang="hi">{word.hindi}</h3>
      {learning && (
        <>
          <p className="mt-2 break-words text-2xl font-semibold text-violet-800 sm:text-3xl" lang="hi-Latn">{word.romanized}</p>
          <p className="mx-auto mt-3 max-w-md text-slate-700">{word.english}</p>
        </>
      )}
      {feedback && status === 'idle' && !message && (
        <div role="status" className="mx-auto mt-4 max-w-md space-y-2 rounded-xl bg-white p-4 text-slate-700">
          <p className="font-semibold text-violet-950">{feedback.title}</p>
          {feedback.heard && <p>Heard <strong lang="hi">{feedback.heard}</strong> · Target <strong lang="hi">{word.hindi}</strong></p>}
          <p className="text-sm leading-relaxed">{feedback.tip}</p>
        </div>
      )}
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {learning ? (
          <button className="primary" type="button" onClick={listen} disabled={busy}>Listen</button>
        ) : status === 'recording' ? (
          <button className="primary" type="button" onClick={() => recording.current?.stop()}>Stop and check</button>
        ) : (
          <button className="primary" type="button" onClick={start} disabled={busy || status !== 'idle'}>{sentence ? 'Say the sentence' : feedback ? 'Try again' : 'Say the word'}</button>
        )}
        {!sentence && (
          <button type="button" disabled={busy || status !== 'idle'} onClick={onFlip}>
            {learning ? 'Flip to speak' : 'Flip back to practice'}
          </button>
        )}
      </div>
      {status === 'requesting' && <p role="status">Waiting for microphone access…</p>}
      {status === 'recording' && <p role="status">Recording…</p>}
      {status === 'processing' && <p role="status">Checking pronunciation…</p>}
      {message && <p role="status" className="mt-3">{message}</p>}
    </article>
  )
}
