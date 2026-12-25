// Efectos de sonido cortos y suaves, generados con Web Audio (sin archivos).
// El icono de volumen de la barra y los ajustes los silencian.
import { settings } from './settings';

export type Sound = 'open' | 'listen' | 'click' | 'hit' | 'gulp' | 'done';

/** Volumen general: bajito, es un adorno. */
const MASTER = 0.35;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let idleTimer: number | undefined;
/** Un AudioContext despierto gasta CPU aunque no suene nada: se duerme al acabar el último sonido. */
const IDLE_SUSPEND_MS = 1500;

function audio() {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = MASTER;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return { ctx, out: master! };
}

/** Un tono con envolvente: ataque corto y caída exponencial. Opcionalmente desliza de frecuencia. */
function tone(opts: {
  at?: number;
  freq: number;
  to?: number;
  dur: number;
  gain: number;
  type?: OscillatorType;
  attack?: number;
}) {
  const { ctx, out } = audio();
  const t0 = ctx.currentTime + (opts.at ?? 0);
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = opts.type ?? 'sine';
  osc.frequency.setValueAtTime(opts.freq, t0);
  if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to, t0 + opts.dur);
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.exponentialRampToValueAtTime(opts.gain, t0 + (opts.attack ?? 0.006));
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.dur);
  osc.connect(env).connect(out);
  osc.start(t0);
  osc.stop(t0 + opts.dur + 0.02);
}

/** Un golpecito de ruido filtrado (para el impacto). */
function thud(gain: number, dur: number) {
  const { ctx, out } = audio();
  const t0 = ctx.currentTime;
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 900;
  const env = ctx.createGain();
  env.gain.value = gain;
  src.connect(filter).connect(env).connect(out);
  src.start(t0);
}

const SOUNDS: Record<Sound, () => void> = {
  // Dos notas que suben, muy suaves.
  open: () => {
    tone({ freq: 620, dur: 0.12, gain: 0.07 });
    tone({ at: 0.06, freq: 930, dur: 0.16, gain: 0.06 });
  },
  // "Te escucho, habla": dos notas que suben, más fuertes que el resto para oírse desde lejos.
  // Dura menos que LISTEN_SOUND_MS (electron/voice.ts), que es cuando baja el volumen.
  listen: () => {
    tone({ freq: 784, dur: 0.14, gain: 0.8, type: 'triangle' });
    tone({ at: 0.1, freq: 1175, dur: 0.26, gain: 0.8, type: 'triangle' });
  },
  // Un "tic" corto.
  click: () => tone({ freq: 1400, to: 900, dur: 0.045, gain: 0.05, type: 'triangle', attack: 0.002 }),
  // Golpe sordo que cae de tono.
  hit: () => {
    tone({ freq: 210, to: 70, dur: 0.16, gain: 0.3, attack: 0.002 });
    thud(0.25, 0.07);
  },
  // "Glup": baja y vuelve a subir un poco.
  gulp: () => {
    tone({ freq: 520, to: 190, dur: 0.11, gain: 0.16 });
    tone({ at: 0.1, freq: 260, to: 360, dur: 0.07, gain: 0.08 });
  },
  // Campanita de dos notas.
  done: () => {
    tone({ freq: 1046.5, dur: 0.5, gain: 0.08, type: 'triangle' });
    tone({ at: 0.11, freq: 1568, dur: 0.7, gain: 0.07, type: 'triangle' });
  },
};

export function play(sound: Sound) {
  if (!settings.get().sound) return;
  try {
    SOUNDS[sound]();
  } catch {
    // Sin dispositivo de audio: no pasa nada.
  }
  window.clearTimeout(idleTimer);
  idleTimer = window.setTimeout(() => void ctx?.suspend(), IDLE_SUSPEND_MS);
}
