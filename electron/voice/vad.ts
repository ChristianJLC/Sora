// Detector de voz (Silero VAD) y cortador de frases: separa del audio continuo del
// micrófono cada frase que alguien dice, aunque haya ruido de fondo (ventilador, música
// suave). Cada frase terminada se entrega entera para pasarla a texto.
import * as ort from 'onnxruntime-node';

export const SAMPLE_RATE = 16_000;
/** Tramos que llegan de la interfaz: 1280 muestras = 80 ms. */
export const CHUNK = 1280;

/** Silero trabaja con ventanas de 512 muestras (32 ms) y 64 de contexto de la anterior. */
const WINDOW = 512;
const CONTEXT = 64;
const WINDOW_MS = (WINDOW / SAMPLE_RATE) * 1000;

/** Probabilidad de voz para empezar una frase y (más baja) para seguir dentro de ella. */
const START_PROB = 0.35;
const KEEP_PROB = 0.25;
/** Ventanas seguidas con voz para darla por empezada (~64 ms: un golpe suelto no cuenta). */
const START_WINDOWS = 2;
/** Silencio que cierra la frase. */
const END_SILENCE_MS = 650;
/** Audio de antes del arranque que se añade (para no comerse la primera sílaba). */
const PRE_ROLL_MS = 250;
/** Frases más cortas que esto se ignoran (toses, golpes). */
const MIN_SPEECH_MS = 250;
/** Una frase no dura más que esto: se corta y se entrega. */
const MAX_UTTERANCE_MS = 12_000;

export class SileroVad {
  private state: ort.Tensor = new ort.Tensor('float32', new Float32Array(2 * 1 * 128), [2, 1, 128]);
  private context = new Float32Array(CONTEXT);
  private readonly sr = new ort.Tensor('int64', BigInt64Array.from([BigInt(SAMPLE_RATE)]), []);

  private constructor(private session: ort.InferenceSession) {}

  static async create(file: string) {
    const session = await ort.InferenceSession.create(file, {
      intraOpNumThreads: 1,
      interOpNumThreads: 1,
      graphOptimizationLevel: 'all',
    });
    return new SileroVad(session);
  }

  /** Probabilidad (0–1) de que en estos 32 ms haya voz. */
  async process(window: Float32Array) {
    const input = new Float32Array(CONTEXT + WINDOW);
    input.set(this.context, 0);
    input.set(window, CONTEXT);
    this.context = window.slice(WINDOW - CONTEXT);
    const out = await this.session.run({
      input: new ort.Tensor('float32', input, [1, CONTEXT + WINDOW]),
      state: this.state,
      sr: this.sr,
    });
    this.state = out.stateN as ort.Tensor;
    return (out.output.data as Float32Array)[0];
  }
}

export interface SegmenterEvents {
  /** Alguien empezó a hablar. */
  onStart(): void;
  /** Terminó una frase (audio −1…1 a 16 kHz). */
  onUtterance(audio: Float32Array): void;
}

/** Corta el audio continuo en frases usando el detector de voz. */
export class Segmenter {
  private pending = new Float32Array(0);
  private preRoll: Float32Array[] = [];
  private speech: Float32Array[] = [];
  private speaking = false;
  private loud = 0;
  private silenceMs = 0;
  private speechMs = 0;
  /** Para el medidor de la terminal: la probabilidad más alta desde la última lectura. */
  peakProb = 0;

  constructor(private vad: SileroVad, private events: SegmenterEvents) {}

  /** Mete un tramo de 80 ms (enteros de 16 bits). */
  async push(chunk: Int16Array) {
    const samples = new Float32Array(this.pending.length + chunk.length);
    samples.set(this.pending, 0);
    for (let i = 0; i < chunk.length; i++) samples[this.pending.length + i] = chunk[i] / 32768;
    let at = 0;
    for (; at + WINDOW <= samples.length; at += WINDOW) await this.window(samples.slice(at, at + WINDOW));
    this.pending = samples.slice(at);
  }

  private async window(win: Float32Array) {
    const prob = await this.vad.process(win);
    this.peakProb = Math.max(this.peakProb, prob);

    if (!this.speaking) {
      this.preRoll.push(win);
      if (this.preRoll.length * WINDOW_MS > PRE_ROLL_MS) this.preRoll.shift();
      this.loud = prob >= START_PROB ? this.loud + 1 : 0;
      if (this.loud < START_WINDOWS) return;
      this.speaking = true;
      this.speech = [...this.preRoll];
      this.preRoll = [];
      this.silenceMs = 0;
      this.speechMs = this.loud * WINDOW_MS;
      this.events.onStart();
      return;
    }

    this.speech.push(win);
    if (prob >= KEEP_PROB) {
      this.silenceMs = 0;
      this.speechMs += WINDOW_MS;
    } else {
      this.silenceMs += WINDOW_MS;
    }
    const total = this.speech.length * WINDOW_MS;
    if (this.silenceMs >= END_SILENCE_MS || total >= MAX_UTTERANCE_MS) this.finish();
  }

  private finish() {
    const parts = this.speech;
    const enough = this.speechMs >= MIN_SPEECH_MS;
    this.speaking = false;
    this.speech = [];
    this.loud = 0;
    if (!enough) return;
    const audio = new Float32Array(parts.length * WINDOW);
    parts.forEach((p, i) => audio.set(p, i * WINDOW));
    this.events.onUtterance(audio);
  }

  /** Si está a mitad de una frase. */
  get busy() {
    return this.speaking;
  }
}

/** Nivel medio al que se lleva la voz antes de pasarla a texto (0 a 1). */
const TARGET_LEVEL = 0.12;
/** Cuánto se puede subir como mucho: más, y lo que se sube es sobre todo ruido. */
const MAX_GAIN = 40;
/** Tramos de 20 ms en los que se mide el nivel. */
const LEVEL_FRAME = 320;
/** Desde aquí los picos se redondean en vez de cortarse. */
const KNEE = 0.7;

/**
 * Sube el volumen de una frase dicha bajito o desde lejos para que Whisper la entienda. Se
 * mide el nivel de la voz, no el pico: así un golpe o el roce de la ropa no la dejan baja.
 * Nunca se baja.
 */
export function normalizeLevel(audio: Float32Array): Float32Array {
  const levels: number[] = [];
  for (let i = 0; i + LEVEL_FRAME <= audio.length; i += LEVEL_FRAME) {
    let sum = 0;
    for (let j = i; j < i + LEVEL_FRAME; j++) sum += audio[j] * audio[j];
    levels.push(Math.sqrt(sum / LEVEL_FRAME));
  }
  levels.sort((a, b) => a - b);
  const level = levels[Math.floor(levels.length * 0.8)] ?? 0;
  if (level <= 0) return audio;
  const gain = Math.min(MAX_GAIN, TARGET_LEVEL / level);
  if (gain <= 1.05) return audio;
  return Float32Array.from(audio, (s) => {
    const x = s * gain;
    const size = Math.abs(x);
    return size <= KNEE ? x : Math.sign(x) * (KNEE + (1 - KNEE) * Math.tanh((size - KNEE) / (1 - KNEE)));
  });
}
