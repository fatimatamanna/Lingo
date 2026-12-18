import { useEffect, useRef, useState } from 'react'
import { transcribe } from './transcribe.js'
import { blobToWav } from './wav.js'

// Records from the microphone and shows what whisper.cpp heard.
//
// States: idle -> requesting -> recording -> processing -> result
//                     |                          |
//                   denied                     error
//
// Props:
//   expected   Devanagari text to score against (optional). The result then
//              includes `evaluation` from Diya's PronunciationEvaluator.
//   onResult   called with the /api/transcribe response
//   maxSeconds recording stops by itself after this long
export default function MicRecorder({ expected, onStart, onResult, maxSeconds = 15 }) {
  const [status, setStatus] = useState('idle')
  const [elapsed, setElapsed] = useState(0)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const session = useRef(null)

  // Release the microphone and cancel any request if the page changes mid-recording.
  useEffect(() => () => session.current?.dispose(), [])

  async function start() {
    onStart?.()
    setError('')
    setResult(null)
    setElapsed(0)

    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setError('Recording needs a recent browser, opened on localhost or HTTPS.')
      setStatus('error')
      return
    }

    setStatus('requesting')
    let stream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (failure) {
      if (failure.name === 'NotAllowedError' || failure.name === 'SecurityError') {
        setStatus('denied')
      } else if (failure.name === 'NotFoundError') {
        setError('No microphone was found. Plug one in and try again.')
        setStatus('error')
      } else {
        setError('Could not start the microphone. Try again.')
        setStatus('error')
      }
      return
    }

    const recorder = new MediaRecorder(stream)
    const chunks = []
    const controller = new AbortController()
    const startedAt = performance.now()
    const tick = setInterval(() => {
      const seconds = (performance.now() - startedAt) / 1000
      setElapsed(seconds)
      if (seconds >= maxSeconds && recorder.state === 'recording') recorder.stop()
    }, 200)

    const release = () => {
      clearInterval(tick)
      stream.getTracks().forEach((track) => track.stop())
    }
    const current = {
      stop: () => recorder.state === 'recording' && recorder.stop(),
      dispose: () => {
        controller.abort()
        recorder.onstop = null
        if (recorder.state === 'recording') recorder.stop()
        release()
      },
    }
    session.current = current

    recorder.ondataavailable = (event) => event.data.size && chunks.push(event.data)
    recorder.onerror = () => {
      release()
      session.current = null
      setError('The recording stopped unexpectedly. Try again.')
      setStatus('error')
    }
    recorder.onstop = async () => {
      release()
      setStatus('processing')
      try {
        const wav = await blobToWav(new Blob(chunks, { type: recorder.mimeType }))
        const data = await transcribe(wav, { expected, signal: controller.signal })
        if (controller.signal.aborted) return
        setResult(data)
        setStatus('result')
        onResult?.(data)
      } catch (failure) {
        if (controller.signal.aborted) return
        setError(failure.message)
        setStatus('error')
      } finally {
        if (session.current === current) session.current = null
      }
    }

    recorder.start()
    setStatus('recording')
  }

  const busy = status === 'requesting' || status === 'processing'
  const seconds = Math.min(elapsed, maxSeconds)

  return (
    <div className="text-center" data-mic-status={status}>
      {status === 'recording' ? (
        <button
          type="button"
          onClick={() => session.current?.stop()}
          className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-red-600 text-2xl text-white ring-4 ring-red-200 animate-pulse focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
          aria-label="Stop recording"
        >
          ■
        </button>
      ) : (
        <button
          type="button"
          onClick={start}
          disabled={busy}
          className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-violet-600 text-2xl text-white hover:bg-violet-700 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600"
          aria-label={status === 'result' ? 'Record again' : 'Start recording'}
        >
          🎙
        </button>
      )}

      <div className="mt-3 min-h-12" aria-live="polite">
        {status === 'idle' && (
          <>
            <p className="font-medium">Tap the mic and speak in Hindi</p>
            <p className="mt-1 text-sm text-gray-500">Tap again to stop. Up to {maxSeconds} seconds.</p>
          </>
        )}

        {status === 'requesting' && <p className="text-gray-500">Waiting for microphone permission…</p>}

        {status === 'recording' && (
          <>
            <p className="flex items-center justify-center gap-2 font-medium text-red-700">
              <span className="inline-block h-2 w-2 rounded-full bg-red-600" aria-hidden="true" />
              Recording <span className="tabular-nums">{formatTime(seconds)}</span>
              <span className="text-gray-400">/ {formatTime(maxSeconds)}</span>
            </p>
            <div className="mx-auto mt-2 h-1.5 max-w-xs rounded-full bg-red-100">
              <div className="h-1.5 rounded-full bg-red-500" style={{ width: `${(seconds / maxSeconds) * 100}%` }} />
            </div>
          </>
        )}

        {status === 'processing' && (
          <p className="flex items-center justify-center gap-2 text-gray-600">
            <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-violet-200 border-t-violet-600" aria-hidden="true" />
            Listening to your recording…
          </p>
        )}

        {status === 'denied' && (
          <div className="mx-auto max-w-sm rounded-xl bg-red-50 px-4 py-3 text-left text-sm text-red-800" role="alert">
            <p className="font-semibold">Microphone access is blocked.</p>
            <p className="mt-1">
              Click the icon at the left of the address bar, allow the microphone for this site, then press the mic button again.
            </p>
          </div>
        )}

        {status === 'error' && (
          <p className="mx-auto max-w-sm rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
            {error}
          </p>
        )}
      </div>

      {status === 'result' && result && <Transcript result={result} />}
    </div>
  )
}

function Transcript({ result }) {
  const heard = result.transcript?.trim()
  return (
    <div className="mt-4 rounded-2xl bg-violet-50 p-6">
      <p className="text-sm text-gray-500">LINGO HEARD</p>
      {heard ? (
        <>
          <p className="mt-2 break-words text-3xl font-bold text-violet-950" lang="hi" data-testid="transcript">
            {heard}
          </p>
          {result.romanized && (
            <p className="mt-2 text-lg text-violet-800" lang="hi-Latn">{result.romanized}</p>
          )}
        </>
      ) : (
        <p className="mt-2 text-gray-600">No speech was heard. Move closer to the mic and try again.</p>
      )}
      <p className="mt-3 text-xs text-gray-400">
        {result.durationSeconds?.toFixed(1)}s · {result.model}
      </p>
    </div>
  )
}

function formatTime(seconds) {
  const s = Math.floor(seconds)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
