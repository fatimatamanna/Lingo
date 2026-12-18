// Calls POST /api/transcribe (backend/src/SpeechRoutes.cpp).
// With `expected`, the response also has `evaluation` from Diya's evaluator,
// in the same shape as POST /api/evaluate.
export async function transcribe(wavBlob, { expected, signal } = {}) {
  const form = new FormData()
  form.append('audio', wavBlob, 'recording.wav')
  if (expected) form.append('expected', expected)

  let response
  try {
    response = await fetch('/api/transcribe', { method: 'POST', body: form, signal })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new Error('Could not reach the Lingo backend. Is ./run.sh running?', { cause: error })
  }
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) {
    throw new Error(data?.error || `Speech recognition failed (HTTP ${response.status}).`)
  }
  return data
}
