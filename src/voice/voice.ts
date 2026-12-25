// Voz en la interfaz: abre el micrófono cuando el proceso que escucha está listo, le manda el
// audio y convierte lo que oye en reacciones de Sora y en mensajes del chat.
import { bridge } from '../bridge';
import { sendChatMessage, sora } from '../api';
import { cancelScene } from '../scenes/runner';
import { flashExpression } from '../scenes/scenes';
import type { VoiceEvent } from '../shared/ipc';
import { island } from '../state/store';
import workletUrl from './capture-worklet.js?url';
import { play } from '../sound';
import { VOICE_REPLY } from '../tokens';
import { micLevel, setMicLevel } from './level';
import { nothingToDo, replyHeight, viewMs } from './reply';

interface Mic {
  ctx: AudioContext;
  stream: MediaStream;
  /** Lo creamos nosotros (getUserMedia): al parar se apaga. Uno de prueba no se toca. */
  own: boolean;
}

let mic: Mic | null = null;
let starting: Promise<void> | null = null;

async function openMic(custom?: MediaStream) {
  const stream =
    custom ??
    (await navigator.mediaDevices.getUserMedia({
      // 'all': quita también lo que suena en el PC (música, vídeos), no solo lo de esta página.
      // TypeScript aún no conoce ese valor; si el equipo no lo admite, se usa el normal.
      audio: { channelCount: 1, echoCancellation: { ideal: 'all' } as unknown as boolean, noiseSuppression: true, autoGainControl: true },
    }));
  if (import.meta.env.DEV) console.log('[isla] micrófono, cancelación de eco:', stream.getAudioTracks()[0]?.getSettings().echoCancellation);
  // A 16 kHz: el navegador convierte la frecuencia del micrófono a la de los modelos.
  const ctx = new AudioContext({ sampleRate: 16_000, latencyHint: 'playback' });
  await ctx.audioWorklet.addModule(workletUrl);
  const source = ctx.createMediaStreamSource(stream);
  const capture = new AudioWorkletNode(ctx, 'isla-capture', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 });
  capture.port.onmessage = (e: MessageEvent<Int16Array>) => {
    setMicLevel(e.data);
    bridge.sendVoiceAudio(e.data);
  };
  // Conectado a la salida (en silencio) para que el navegador lo procese; no se oye nada.
  const mute = ctx.createGain();
  mute.gain.value = 0;
  source.connect(capture).connect(mute).connect(ctx.destination);
  mic = { ctx, stream, own: !custom };
}

function startMic(custom?: MediaStream) {
  if (mic || starting) return;
  starting = openMic(custom)
    .then(() => island.send({ type: 'VOICE', voice: { problem: null } }))
    .catch((error: unknown) => {
      console.warn('[isla] micrófono:', error);
      const denied = error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'SecurityError');
      island.send({
        type: 'VOICE',
        voice: {
          phase: 'off',
          problem: denied
            ? 'Micrófono bloqueado'
            : error instanceof DOMException && error.name === 'NotFoundError'
              ? 'No hay micrófono'
              : 'Micrófono no disponible',
        },
      });
    })
    .finally(() => (starting = null));
}

function stopMic() {
  const m = mic;
  mic = null;
  if (!m) return;
  if (m.own) m.stream.getTracks().forEach((t) => t.stop());
  micLevel.set(0);
  void m.ctx.close();
}

let closeTimer = 0;

/**
 * Red de seguridad: si se queda "entendiendo" o "haciendo" demasiado (algo se colgó), vuelve
 * a escuchar y lo dice, en vez de quedarse trabada.
 */
const STUCK_MS = 20_000;
let stuckTimer = 0;

function watchStuck() {
  window.clearTimeout(stuckTimer);
  const phase = island.getState().voice.phase;
  if (phase !== 'transcribing' && phase !== 'acting') return;
  stuckTimer = window.setTimeout(() => {
    const { voice, chat } = island.getState();
    if (voice.phase !== phase) return;
    if (chat.waiting || chat.streaming) return watchStuck(); // Claude sigue en ello: no está trabada
    console.warn('[isla] voz: se quedó en', phase, '— reinicio la vista');
    island.send({ type: 'VOICE', voice: { phase: 'idle', view: { text: 'Me enredé, dímelo otra vez', tone: 'fail' } } });
    flashExpression('dizzy', 700);
    closeSoon(1800);
  }, STUCK_MS);
}

/** El sonido de "te escucho", a punto de sonar. */
let chime = 0;

/** El ratón está sobre la isla. */
let cursorInside = false;
/** Estabas en el chat cuando la llamaste: la respuesta va ahí. */
let fromChat = false;

/** Cierra la vista de voz en un rato, si sigue ahí y sin nada pendiente. */
function closeSoon(ms: number) {
  window.clearTimeout(closeTimer);
  closeTimer = window.setTimeout(() => {
    const { mode, panel, voice } = island.getState();
    if (cursorInside && panel === 'voice') return closeSoon(1000); // la estás leyendo
    if (mode === 'open' && panel === 'voice' && voice.phase === 'idle') island.send({ type: 'CLOSE' });
  }, ms);
}

/**
 * Lo que dijiste. Si es una orden simple (abrir algo, pausa, volumen…), se cumple al
 * momento y la isla dice qué hizo. Si no, contesta Claude (que también puede hacer cosas en
 * Windows con sus herramientas) sin salir de la isla pequeña; ver askFromVoice.
 */
async function carryOut(text: string) {
  const bye = nothingToDo(text);
  if (bye) {
    island.send({ type: 'VOICE', voice: { phase: 'idle', view: { text: bye, tone: 'ok' } } });
    flashExpression('happy', 1000);
    return closeSoon(1500);
  }
  island.send({ type: 'VOICE', voice: { phase: 'acting', view: { text: `«${text}»`, tone: 'heard' } } });
  const result = await bridge.runVoiceCommand(text);
  if (result.handled) {
    island.send({ type: 'VOICE', voice: { phase: 'idle', view: { text: result.say, tone: result.ok ? 'ok' : 'fail' } } });
    flashExpression(result.ok ? 'happy' : 'annoyed', 1200);
    closeSoon(2400);
    return;
  }
  await askFromVoice(text);
}

/** Pasa la pregunta al chat grande. */
function moveToChat() {
  island.send({ type: 'VOICE', voice: { phase: 'idle', toChat: true } });
  sora.openChat();
}

/**
 * Pregunta a Claude y enseña la respuesta en la isla pequeña. Todo queda también en el chat.
 * El chat se abre solo si ya estabas en él, si la respuesta no cabe, o si Sora aún está
 * contestando otra cosa.
 */
async function askFromVoice(text: string) {
  const { chat } = island.getState();
  const busy = chat.waiting || chat.streaming;
  if (fromChat || busy) moveToChat();
  island.send({ type: 'CHAT_DRAFT', text });
  if (busy) return;

  const inVoice = () => {
    const { mode, panel, voice } = island.getState();
    return mode === 'open' && panel === 'voice' && voice.phase === 'acting';
  };
  const reply = () => {
    const { messages } = island.getState().chat;
    const last = messages[messages.length - 1];
    return last?.role === 'sora' ? last.text.trim() : '';
  };
  const off = island.subscribe(() => {
    if (inVoice() && island.getState().chat.streaming && reply().length > VOICE_REPLY.maxChars) moveToChat();
  });
  try {
    await sendChatMessage();
  } finally {
    off();
  }
  if (inVoice()) {
    const said = reply();
    island.send({ type: 'VOICE', voice: { phase: 'idle', view: { text: said, tone: 'reply', h: replyHeight(said) } } });
    closeSoon(viewMs(said));
  } else if (island.getState().voice.phase === 'acting') {
    // Cerraste la vista o te fuiste a otra: la respuesta queda en el chat.
    island.send({ type: 'VOICE', voice: { phase: 'idle' } });
  }
}

function onEvent(e: VoiceEvent) {
  switch (e.type) {
    case 'ready':
      island.send({ type: 'VOICE', voice: { phase: 'idle', phrase: e.phrase } });
      startMic();
      break;
    case 'stopped':
      stopMic();
      island.send({ type: 'VOICE', voice: { phase: 'off' } });
      break;
    case 'model':
      island.send({ type: 'VOICE', voice: { model: { status: e.status, progress: e.progress } } });
      break;
    case 'wake':
      // La isla crece un poco y aparecen las pastillas verdes: te está escuchando.
      window.clearTimeout(closeTimer);
      // Si la orden vino de un tirón ("Sora, abre…"), llega enseguida y no hay que decirte que hables.
      window.clearTimeout(chime);
      chime = window.setTimeout(() => {
        chime = 0;
        play('listen');
      }, 50);
      fromChat = island.getState().mode === 'open' && island.getState().panel === 'chat';
      cancelScene();
      island.send({ type: 'OPEN', panel: 'voice' });
      island.send({ type: 'VOICE', voice: { phase: 'listening', view: { text: 'Te escucho…', tone: 'hint' }, toChat: false } });
      island.send({ type: 'SET_EXPRESSION', expression: 'normal' });
      break;
    case 'speaking':
      break;
    case 'transcribing': {
      const model = island.getState().voice.model;
      const text =
        model?.status === 'downloading' ? `Preparándome (solo la primera vez)… ${model.progress ?? 0} %` : 'Entendiendo…';
      island.send({ type: 'VOICE', voice: { phase: 'transcribing', view: { text, tone: 'hint' } } });
      break;
    }
    case 'transcript':
      if (chime) {
        window.clearTimeout(chime);
        chime = 0;
        play('open');
      }
      void carryOut(e.text);
      break;
    case 'nothing':
      // No oyó nada: un gesto de "¿eh?" y se cierra.
      island.send({ type: 'VOICE', voice: { phase: 'idle', view: { text: 'No te oí', tone: 'fail' } } });
      flashExpression('dizzy', 700);
      closeSoon(1400);
      break;
    case 'error':
      console.warn('[isla] voz:', e.message);
      break;
  }
}

/** Empieza a atender al proceso que escucha. Devuelve cómo parar (para el efecto de React). */
export function startVoice() {
  const off = bridge.onVoiceEvent(onEvent);
  const offCursor = bridge.onCursor((c) => (cursorInside = c.inside));
  let lastPhase = island.getState().voice.phase;
  const offState = island.subscribe(() => {
    const phase = island.getState().voice.phase;
    if (phase !== lastPhase) watchStuck();
    lastPhase = phase;
  });
  return () => {
    off();
    offCursor();
    offState();
    window.clearTimeout(stuckTimer);
    stopMic();
  };
}

// Solo desarrollo: probar con audio grabado en lugar del micrófono (pruebas automáticas).
// __feed(wavEnBase64) reproduce el audio "hacia" Sora, como si sonara en el micrófono.
if (import.meta.env.DEV) {
  const w = window as unknown as { __feed: (base64: string) => Promise<number>; __voice: typeof onEvent };
  w.__voice = onEvent;
  w.__feed = async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const player = new AudioContext();
    const audio = await player.decodeAudioData(bytes.buffer);
    const out = player.createMediaStreamDestination();
    const source = player.createBufferSource();
    source.buffer = audio;
    source.connect(out);
    stopMic();
    startMic(out.stream);
    await starting;
    source.start();
    source.onended = () => void player.close();
    return audio.duration;
  };
}
