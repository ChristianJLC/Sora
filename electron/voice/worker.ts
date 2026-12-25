// Proceso aparte (utilityProcess) que escucha. Recibe el audio del micrófono en tramos de
// 80 ms, corta cada frase que alguien dice (detector de voz Silero) y la pasa a texto con
// Whisper. Si en la frase la llamas ("Sora" / "Oye Sora", ver name.ts), es para Sora:
//   · "Sora, abre Spotify"  → la orden va directa.
//   · "Oye Sora" (y nada más) → Sora se pone a escuchar y la siguiente frase es la orden.
// Todo ocurre en este equipo: el audio no sale de aquí ni se guarda.
//
// Entrada (del proceso principal): { type: 'audio', data: Int16Array(1280) } | { type: 'listen-now' }
// Salida: VoiceEvent (src/shared/ipc.ts) y { type: 'log', text } para la terminal.
import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';
import path from 'node:path';
import type { VoiceEvent } from '../../src/shared/ipc';
import { afterCall, forSora, tidy } from './name';
import { CHUNK, SAMPLE_RATE, Segmenter, SileroVad, normalizeLevel } from './vad';

const port = process.parentPort;

const VOICE_DIR = process.env.ISLA_VOICE_DIR ?? '';
const WHISPER = process.env.ISLA_WHISPER_MODEL ?? 'onnx-community/whisper-small';
/** Tras "Oye Sora" (o el atajo), cuánto espera a que empieces la orden. */
const AWAIT_MS = 6000;
/** Lo que se muestra como frase de activación. */
const PHRASE = 'Oye Sora';

env.cacheDir = process.env.ISLA_MODELS_CACHE ?? env.cacheDir;
env.allowLocalModels = false;

// ── Mensajes ───────────────────────────────────────────────────────────

const say = (text: string) => port.postMessage({ type: 'log', text });

function send(event: VoiceEvent) {
  report(event);
  port.postMessage(event);
}

/** Cada evento, contado en palabras en la terminal (npm run dev). */
function report(event: VoiceEvent) {
  switch (event.type) {
    case 'ready':
      say(`Escuchando. Di "Sora, …" (p. ej. "Sora, abre Spotify"), "${PHRASE}" o pulsa Ctrl+Alt+S.`);
      break;
    case 'wake':
      say(event.by === 'phrase' ? '¡Te oí!' : 'Atajo pulsado. Dime tu orden…');
      break;
    case 'speaking':
      say('Grabando lo que dices…');
      break;
    case 'transcribing':
      say('Pasándolo a texto…');
      break;
    case 'transcript':
      say(`Orden: «${event.text}»`);
      break;
    case 'nothing':
      say('No oí ninguna orden.');
      break;
    case 'model':
      if (event.status === 'downloading' && (event.progress ?? 0) % 10 === 0)
        say(`Cargando el modelo de voz a texto (la primera vez se descarga)… ${event.progress} %`);
      if (event.status === 'ready') say('Modelo de voz a texto listo.');
      if (event.status === 'failed') say('No se pudo cargar el modelo de voz a texto.');
      break;
    case 'error':
      say(`Error: ${event.message}`);
      break;
  }
}

// ── Whisper ────────────────────────────────────────────────────────────

let asr: Promise<AutomaticSpeechRecognitionPipeline> | null = null;

/**
 * Se carga al arrancar, en segundo plano. La primera vez se descarga (~240 MB) y se guarda.
 * Todo va en la tarjeta gráfica (DirectML): ~0,25 s menos por frase que con la parte de escribir
 * el texto en el procesador, a cambio de más memoria (hasta ~1 GB más reservado). El usuario
 * prefirió la rapidez (2026-12-25). Si no hay gráfica, todo en el procesador.
 */
function loadWhisper() {
  if (asr) return asr;
  let lastPercent = -1;
  send({ type: 'model', status: 'loading' });
  // Sin reservas de memoria por adelantado.
  const session_options = { enableCpuMemArena: false, enableMemPattern: false };
  const load = (device: 'cpu' | 'dml') =>
    pipeline('automatic-speech-recognition', WHISPER, {
      dtype: 'q8',
      device,
      session_options,
      progress_callback: (p) => {
        if (p.status !== 'progress_total') return;
        const percent = Math.floor(p.progress);
        if (percent === lastPercent) return;
        lastPercent = percent;
        send({ type: 'model', status: 'downloading', progress: percent });
      },
    }) as Promise<AutomaticSpeechRecognitionPipeline>;
  asr = load('dml').then(
    (model) => {
      say('Voz a texto en la tarjeta gráfica.');
      return model;
    },
    (error: unknown) => {
      say(`Sin tarjeta gráfica (${error instanceof Error ? error.message.slice(0, 80) : error}); uso el procesador.`);
      return load('cpu');
    },
  );
  // Una pasada de prueba con 1 s de silencio: la primera siempre es lenta (la gráfica
  // "despierta"), y así no le toca a tu primera orden.
  asr = asr.then(async (model) => {
    await model(new Float32Array(SAMPLE_RATE), { language: 'spanish', task: 'transcribe' });
    return model;
  });
  asr.then(
    () => send({ type: 'model', status: 'ready' }),
    (error: unknown) => {
      asr = null; // se reintentará con la próxima frase
      send({ type: 'model', status: 'failed' });
      send({ type: 'error', message: `No se pudo cargar Whisper: ${error instanceof Error ? error.message : error}` });
    },
  );
  return asr;
}

/** Frases que Whisper se inventa con silencio o ruido (sobre todo en español). */
const HALLUCINATIONS = [
  /subt[ií]tulos? (realizados|por)/i,
  /amara\.org/i,
  /gracias por ver/i,
  /suscr[ií]bete/i,
  /^\W*(gracias|m[uú]sica|aplausos)\W*$/i,
];

/**
 * ¿Whisper entró en bucle? ("lo que es lo que es lo que es…"): un trozo de 2 a 6 palabras
 * repetido 4 veces o más seguidas, o una sola palabra 7 veces ("sí sí sí sí" puede ser real).
 */
function looping(text: string) {
  const words = text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  for (let n = 1; n <= 6; n++) {
    const limit = n === 1 ? 7 : 4;
    for (let i = 0; i + n * limit <= words.length; i++) {
      const piece = words.slice(i, i + n).join(' ');
      let times = 1;
      while (words.slice(i + times * n, i + (times + 1) * n).join(' ') === piece) times++;
      if (times >= limit) return true;
    }
  }
  return false;
}

/** Desde cuándo Whisper está con una frase (0: libre). Lo vigila el perro guardián de abajo. */
let transcribingSince = 0;

async function transcribe(audio: Float32Array) {
  const model = await loadWhisper();
  transcribingSince = Date.now();
  try {
    return await transcribeNow(model, audio);
  } finally {
    transcribingSince = 0;
  }
}

async function transcribeNow(model: Awaited<ReturnType<typeof loadWhisper>>, audio: Float32Array) {
  // Tope de palabras según lo que dura el audio (~3 palabras por segundo, con holgura): si
  // Whisper entra en bucle, se corta enseguida en vez de pasarse 40 s inventando.
  const seconds = audio.length / SAMPLE_RATE;
  // Dicho bajito, Whisper lo entiende mal ("Oye Sora" → "Oh, yes, sir"): se sube el volumen.
  const out = await model(normalizeLevel(audio), {
    language: 'spanish',
    task: 'transcribe',
    max_new_tokens: Math.min(160, Math.ceil(16 + seconds * 14)),
    no_repeat_ngram_size: 5,
  }).catch((error: unknown) => {
    // Con algunos ruidos Whisper no escribe nada y la librería falla: es "no oí nada".
    if (error instanceof Error && error.message.includes('token_ids must be a non-empty array')) return { text: '' };
    throw error;
  });
  const text = (Array.isArray(out) ? out.map((o) => o.text).join(' ') : out.text).trim();
  if (looping(text)) {
    say(`Whisper se enredó («${text.slice(0, 60)}…»): lo descarto.`);
    return '';
  }
  return HALLUCINATIONS.some((r) => r.test(text)) ? '' : text;
}

// ── Escucha ────────────────────────────────────────────────────────────

/** idle: oye frases y busca su nombre · awaiting: la siguiente frase es la orden. */
let mode: 'idle' | 'awaiting' = 'idle';
let awaitTimer: NodeJS.Timeout | null = null;
let segmenter: Segmenter | null = null;

function awaitCommand(by: 'phrase' | 'shortcut') {
  mode = 'awaiting';
  if (by === 'shortcut') send({ type: 'wake', by });
  armAwaitTimer();
}

/** Si no empiezas a hablar en un rato, no había orden. */
function armAwaitTimer() {
  if (awaitTimer) clearTimeout(awaitTimer);
  awaitTimer = setTimeout(() => {
    awaitTimer = null;
    if (mode !== 'awaiting' || segmenter?.busy || queued > 0) return;
    mode = 'idle';
    send({ type: 'nothing' });
  }, AWAIT_MS);
}

function backToIdle() {
  mode = 'idle';
  if (awaitTimer) clearTimeout(awaitTimer);
  awaitTimer = null;
}

/** Las frases se procesan de una en una y en orden. */
let utterances = Promise.resolve();
/** Frases terminadas que aún no se han procesado. */
let queued = 0;

function onStart() {
  if (mode !== 'awaiting') return;
  if (awaitTimer) clearTimeout(awaitTimer); // ya está hablando: no se corta por tiempo
  awaitTimer = null;
  send({ type: 'speaking' });
}

function onUtterance(audio: Float32Array) {
  queued++;
  // El modo se mira al PROCESARLA: si dices "Oye Sora" y enseguida la orden, la orden
  // puede terminar antes de que Whisper confirme el nombre, y aun así cuenta como orden.
  utterances = utterances
    .then(() => handle(audio, mode === 'awaiting'))
    .catch((error: unknown) => {
      send({ type: 'error', message: `No pude pasar la voz a texto: ${error instanceof Error ? error.message : error}` });
      if (mode === 'awaiting') {
        backToIdle();
        send({ type: 'nothing' });
      }
    })
    .finally(() => queued--);
}

async function handle(audio: Float32Array, awaited: boolean) {
  if (awaited) send({ type: 'transcribing' });
  const seconds = (audio.length / SAMPLE_RATE).toFixed(1);
  const started = Date.now();
  const text = await transcribe(audio);
  const ms = Date.now() - started;

  if (awaited) {
    // Es la orden. Si además repitió "Sora, …", se quita.
    backToIdle();
    const called = afterCall(text);
    say(`Oí (${seconds} s, ${ms} ms): «${text}»`);
    if (called === '') {
      // Solo volviste a llamarla ("¡Oye Sora!" otra vez): sigue escuchando.
      send({ type: 'wake', by: 'phrase' });
      awaitCommand('phrase');
      return;
    }
    const command = called ?? tidy(text);
    send(command ? { type: 'transcript', text: command } : { type: 'nothing' });
    return;
  }

  if (!text) return;
  const command = forSora(text);
  if (command === null) {
    say(`Oí (${seconds} s, ${ms} ms): «${text}» — no era para Sora`);
    return;
  }
  say(`Oí (${seconds} s, ${ms} ms): «${text}»`);
  send({ type: 'wake', by: 'phrase' });
  if (command) {
    // "Sora, abre Spotify": todo de un tirón.
    send({ type: 'transcript', text: command });
    backToIdle();
  } else {
    // Solo "Oye Sora": la siguiente frase es la orden.
    awaitCommand('phrase');
  }
}

// ── Medidor (terminal) ─────────────────────────────────────────────────

/**
 * Cada 3 s: cuánto se oye y si hay voz. El primer minuto siempre (para comprobar que
 * llega audio); después, solo cuando hay voz.
 */
const METER_FRAMES = 37; // ~3 s
const meter = { frames: 0, peak: 0, since: 0, lastAudio: 0, quiet: 0 };

function meterTick(chunk: Int16Array) {
  let sum = 0;
  for (let i = 0; i < chunk.length; i++) sum += chunk[i] * chunk[i];
  const level = Math.sqrt(sum / chunk.length);
  if (!meter.since) meter.since = Date.now();
  meter.lastAudio = Date.now();
  meter.peak = Math.max(meter.peak, level);
  if (++meter.frames < METER_FRAMES) return;
  const voice = (segmenter?.peakProb ?? 0) >= 0.5;
  // Además, cada ~30 s aunque no haya voz: así se ve en el registro que sigue vivo y oyendo.
  if (Date.now() - meter.since < 60_000 || voice || ++meter.quiet % 10 === 0) {
    const bars = Math.min(10, Math.round(Math.log10(1 + meter.peak) * 2.5));
    say(`micrófono ${'█'.repeat(bars)}${'░'.repeat(10 - bars)} ${voice ? '(oigo voz)' : '(sin voz)'}`);
  }
  meter.frames = 0;
  meter.peak = 0;
  if (segmenter) segmenter.peakProb = 0;
}

// Si tras arrancar no llega audio, que se note (micrófono bloqueado o sin abrir).
setInterval(() => {
  if (meter.lastAudio && Date.now() - meter.lastAudio < 5000) return;
  say('No me llega audio del micrófono. ¿Está encendido "Escuchar" y permitido el micrófono en Windows?');
}, 15_000);

// ── Entrada ────────────────────────────────────────────────────────────

let audioQueue = Promise.resolve();
/** Tramos de audio esperando al detector de voz, y cuándo terminó el último. */
const vad = { waiting: 0, lastDone: Date.now() };

// Perro guardián: si el detector de voz deja de avanzar o Whisper se queda pegado con una
// frase, este proceso se cierra y el principal lo vuelve a arrancar a los 3 s (sin esto,
// Sora se queda sorda hasta reiniciar la app).
const VAD_STALL_MS = 8_000;
const WHISPER_STALL_MS = 30_000;
setInterval(() => {
  const now = Date.now();
  const vadStuck = vad.waiting > 0 && now - vad.lastDone > VAD_STALL_MS;
  const whisperStuck = transcribingSince > 0 && now - transcribingSince > WHISPER_STALL_MS;
  if (!vadStuck && !whisperStuck) return;
  say(vadStuck ? 'El detector de voz se trabó: me reinicio.' : 'Whisper se quedó pegado: me reinicio.');
  setTimeout(() => process.exit(1), 100);
}, 2_000);
port.on('message', (e: Electron.MessageEvent) => {
  const msg = e.data as { type: string; data?: Int16Array };
  if (msg.type === 'audio' && msg.data instanceof Int16Array && msg.data.length === CHUNK) {
    const chunk = msg.data;
    meterTick(chunk);
    if (!segmenter) return;
    const seg = segmenter;
    vad.waiting++;
    audioQueue = audioQueue
      .then(() => seg.push(chunk))
      .catch((error: unknown) => {
        send({ type: 'error', message: `Fallo al procesar audio: ${error instanceof Error ? error.message : error}` });
      })
      .finally(() => {
        vad.waiting--;
        vad.lastDone = Date.now();
      });
  } else if (msg.type === 'listen-now') {
    awaitCommand('shortcut');
  }
});

(async () => {
  try {
    const vad = await SileroVad.create(path.join(VOICE_DIR, 'silero_vad.onnx'));
    segmenter = new Segmenter(vad, { onStart, onUtterance });
    send({ type: 'ready', phrase: PHRASE });
  } catch (error) {
    // Sin detector de voz solo queda el atajo (y aun así, sin cortar frases no hay orden).
    send({ type: 'error', message: `Sin detector de voz: ${error instanceof Error ? error.message : error}` });
    send({ type: 'ready', phrase: null });
  }
  void loadWhisper();
})();
