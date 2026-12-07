import { useEffect, useRef, useState } from 'react'

async function toPcm(blob) {
  const sampleRate = 16000
  const context = new AudioContext()
  try {
    const decoded = await context.decodeAudioData(await blob.arrayBuffer())
    if (decoded.duration < 0.25) throw new Error('Speak the full word before stopping the recording.')
    const length = Math.min(sampleRate * 8, Math.ceil(decoded.duration * sampleRate))
    const resampler = new OfflineAudioContext(1, length, sampleRate)
    const source = resampler.createBufferSource()
    source.buffer = decoded
    source.connect(resampler.destination)
    source.start()
    const samples = (await resampler.startRendering()).getChannelData(0)
    const pcm = new DataView(new ArrayBuffer(samples.length * 2))
    samples.forEach((sample, index) => {
      pcm.setInt16(index * 2, Math.max(-1, Math.min(1, sample)) * 32767, true)
    })
    return pcm.buffer
  } finally {
    await context.close()
  }
}

export default function PronunciationPractice({ word, busy, onRecording, learning = false, onFlip, sentence = false }) {
  const [status, setStatus] = useState('idle')
  const [message, setMessage] = useState('')
  const recording = useRef(null)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    window.speechSynthesis?.getVoices()
    return () => {
      mounted.current = false
      window.speechSynthesis?.cancel()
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
    window.speechSynthesis?.cancel()
    setMessage('')
    setStatus('requesting')
    let stream
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
        throw new Error('Recording needs a supported browser on localhost or HTTPS.')
      }
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const release = () => stream.getTracks().forEach((track) => track.stop())
      if (!mounted.current) {
        release()
        return
      }
      const recorder = new MediaRecorder(stream)
      const chunks = []
      let timer
      const stop = () => {
        if (recorder.state === 'recording') recorder.stop()
      }
      const dispose = () => {
        clearTimeout(timer)
        release()
      }
      recording.current = { stop, dispose }
      recorder.ondataavailable = ({ data }) => chunks.push(data)
      recorder.onerror = () => {
        recording.current = null
        dispose()
        if (mounted.current) {
          setMessage('Could not record from the microphone. Try again.')
          setStatus('idle')
        }
      }
      recorder.onstop = async () => {
        if (recording.current?.stop !== stop) return
        recording.current = null
        dispose()
        if (!mounted.current) return
        setStatus('processing')
        try {
          const pcm = await toPcm(new Blob(chunks, { type: recorder.mimeType }))
          if (mounted.current) await onRecording(pcm)
        } catch (error) {
          if (mounted.current) setMessage(error.message)
        } finally {
          if (mounted.current) setStatus('idle')
        }
      }
      recorder.start()
      timer = setTimeout(stop, 7500)
      setStatus('recording')
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop())
      recording.current = null
      if (mounted.current) {
        setMessage(error.name === 'NotAllowedError' ? 'Allow microphone access to say the word.' : error.message)
        setStatus('idle')
      }
    }
  }

  return (
    <article className="practice-card w-full">
      {learning ? (
        <>
          <h3 className="break-words text-4xl font-bold tracking-tight text-violet-950 sm:text-5xl" lang="hi-Latn">{word.romanized}</h3>
          <p className="mx-auto mt-3 max-w-md text-slate-700">{word.english}</p>
        </>
      ) : (
        <h3 className={sentence ? 'text-2xl leading-relaxed font-semibold text-violet-950' : 'break-words text-4xl font-bold text-violet-950 sm:text-5xl'} lang="hi">{word.hindi}</h3>
      )}
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={listen} disabled={busy || status !== 'idle'}>Listen</button>
        {learning ? (
          <button className="primary" type="button" onClick={onFlip} disabled={busy}>Flip to practice</button>
        ) : status === 'recording' ? (
          <button className="primary" type="button" onClick={() => recording.current?.stop()}>Stop and check</button>
        ) : (
          <button className="primary" type="button" onClick={start} disabled={busy || status !== 'idle'}>{sentence ? 'Say the sentence' : 'Say the word'}</button>
        )}
        {!learning && onFlip && (
          <button type="button" onClick={onFlip} disabled={busy || status !== 'idle'}>Back to Roman Hindi</button>
        )}
      </div>
      {status === 'requesting' && <p role="status">Waiting for microphone access…</p>}
      {status === 'recording' && <p role="status">Recording…</p>}
      {status === 'processing' && <p role="status">Checking pronunciation…</p>}
      {message && <p role="status" className="mt-3">{message}</p>}
    </article>
  )
}
