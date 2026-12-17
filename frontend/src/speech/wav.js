// MediaRecorder gives WebM/Opus (Chrome, Firefox) or MP4/AAC (Safari), which the
// C++ backend can't decode. The browser decodes it here and sends plain 16-bit
// PCM WAV, already 16 kHz mono: the server caps uploads at 2 MiB (server.cpp),
// and 30 s at 48 kHz would be 2.9 MB. The backend still converts any other WAV
// it gets to 16 kHz mono itself (AudioConverter.cpp).

const TARGET_RATE = 16000

async function toMono16k(buffer) {
  if (buffer.sampleRate === TARGET_RATE && buffer.numberOfChannels === 1) return buffer
  const frames = Math.ceil(buffer.duration * TARGET_RATE)
  const offline = new OfflineAudioContext(1, frames, TARGET_RATE)
  const source = offline.createBufferSource()
  source.buffer = buffer
  source.connect(offline.destination) // a 1-channel destination mixes the channels down
  source.start()
  return offline.startRendering()
}

export async function blobToWav(blob) {
  if (!blob || blob.size === 0) throw new Error('Nothing was recorded. Try again.')
  const Context = window.AudioContext || window.webkitAudioContext
  const context = new Context()
  try {
    let buffer
    try {
      buffer = await context.decodeAudioData(await blob.arrayBuffer())
    } catch {
      throw new Error('Could not read the recording. Try again.')
    }
    if (buffer.duration < 0.3) throw new Error('That was too short. Hold the button a little longer.')
    return encodeWav(await toMono16k(buffer))
  } finally {
    context.close()
  }
}

export function encodeWav(buffer) {
  const { numberOfChannels: channels, sampleRate, length } = buffer
  const dataBytes = length * channels * 2
  const view = new DataView(new ArrayBuffer(44 + dataBytes))
  const text = (offset, value) => [...value].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)))

  text(0, 'RIFF')
  view.setUint32(4, 36 + dataBytes, true)
  text(8, 'WAVEfmt ')
  view.setUint32(16, 16, true) // fmt chunk size
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, channels, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * channels * 2, true)
  view.setUint16(32, channels * 2, true)
  view.setUint16(34, 16, true)
  text(36, 'data')
  view.setUint32(40, dataBytes, true)

  const data = Array.from({ length: channels }, (_, c) => buffer.getChannelData(c))
  let offset = 44
  for (let i = 0; i < length; i++) {
    for (let c = 0; c < channels; c++) {
      const s = Math.max(-1, Math.min(1, data[c][i]))
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true)
      offset += 2
    }
  }
  return new Blob([view], { type: 'audio/wav' })
}
