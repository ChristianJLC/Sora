// Procesador de audio (corre en el hilo de audio del navegador): junta las muestras del
// micrófono en tramos de 1280 (80 ms a 16 kHz) y las manda como enteros de 16 bits.
// El AudioContext ya está a 16 kHz, así que el navegador hace el cambio de frecuencia.
const CHUNK = 1280;

class CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Int16Array(CHUNK);
    this.filled = 0;
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel) return true;
    for (let i = 0; i < channel.length; i++) {
      const s = Math.max(-1, Math.min(1, channel[i]));
      this.buffer[this.filled++] = s < 0 ? s * 0x8000 : s * 0x7fff;
      if (this.filled === CHUNK) {
        this.port.postMessage(this.buffer, [this.buffer.buffer]);
        this.buffer = new Int16Array(CHUNK);
        this.filled = 0;
      }
    }
    return true;
  }
}

registerProcessor('isla-capture', CaptureProcessor);
