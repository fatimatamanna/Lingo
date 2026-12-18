/* global AudioWorkletProcessor, registerProcessor */
class Microphone extends AudioWorkletProcessor {
  process(inputs) {
    const mono = inputs[0]?.[0]
    // Leave the output silent so the microphone never plays through the speakers.
    if (mono) this.port.postMessage(mono)
    return true
  }
}

registerProcessor('microphone', Microphone)
