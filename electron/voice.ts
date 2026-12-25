// Voz: el proceso principal arranca y para el proceso que escucha (voice-worker), le pasa el
// audio que captura la interfaz y le reenvía a la interfaz lo que oye.
import { app, globalShortcut, ipcMain, utilityProcess, type UtilityProcess, type WebContents } from 'electron';
import path from 'node:path';
import { IPC, VOICE_CHUNK, type VoiceCommandResult, type VoiceEvent } from '../src/shared/ipc';
import { warmUpActions } from './actions';
import { duck, unduck } from './ducking';
import { getSettings } from './settings';
import { runSimpleCommand } from './intents';

/** Hablarle a Sora sin decir la frase. */
export const TALK_SHORTCUT = 'CommandOrControl+Alt+S';

/** La música baja cuando ya sonó el aviso de "te escucho": si bajara antes, casi no se oiría. */
const LISTEN_SOUND_MS = 500;

/** Carpeta con el detector de voz (Silero VAD). En desarrollo, resources/voice del proyecto. */
function voiceDir() {
  return app.isPackaged ? path.join(process.resourcesPath, 'voice') : path.join(app.getAppPath(), 'resources', 'voice');
}

export function registerVoice(owner: () => WebContents | null) {
  let child: UtilityProcess | null = null;
  let wanted = false;
  /** Último "listo": se repite si la interfaz se recarga, para que vuelva a abrir el micrófono. */
  let ready: VoiceEvent | null = null;

  let duckTimer: ReturnType<typeof setTimeout> | undefined;
  const duckSoon = () => {
    clearTimeout(duckTimer);
    duckTimer = setTimeout(duck, getSettings().sound ? LISTEN_SOUND_MS : 0);
  };
  const restore = () => {
    clearTimeout(duckTimer);
    unduck();
  };

  const emit = (event: VoiceEvent) => {
    const contents = owner();
    if (contents && !contents.isDestroyed()) contents.send(IPC.voiceEvent, event);
  };

  function start() {
    if (child) return;
    warmUpActions(); // la lista de programas, para que "abre…" responda al momento
    child = utilityProcess.fork(path.join(__dirname, 'voice-worker.cjs'), [], {
      serviceName: 'Sora: escucha',
      stdio: 'inherit',
      env: {
        ...process.env,
        ISLA_VOICE_DIR: voiceDir(),
        ISLA_MODELS_CACHE: path.join(app.getPath('userData'), 'models'),
      },
    });
    const me = child;
    me.on('message', (event: VoiceEvent | { type: 'log'; text: string }) => {
      if (event.type === 'log') return console.log(`[voz] ${event.text}`);
      if (event.type === 'ready') ready = event;
      // La música baja mientras te escucha y vuelve antes de cumplir la orden ("sube el volumen" parte del de antes).
      if (event.type === 'wake') duckSoon();
      else if (event.type === 'transcript' || event.type === 'nothing' || event.type === 'error') restore();
      emit(event);
    });
    me.on('exit', (code) => {
      if (child !== me) return;
      child = null;
      ready = null;
      restore();
      emit({ type: 'stopped' });
      // Si se cayó solo (no porque lo apagáramos), se vuelve a intentar una vez al rato.
      if (wanted && code !== 0) setTimeout(() => wanted && start(), 3000);
    });
    globalShortcut.register(TALK_SHORTCUT, () => child?.postMessage({ type: 'listen-now' }));
  }

  function stop() {
    if (globalShortcut.isRegistered(TALK_SHORTCUT)) globalShortcut.unregister(TALK_SHORTCUT);
    if (!child) return;
    const old = child;
    child = null;
    ready = null;
    old.kill();
    restore();
    emit({ type: 'stopped' });
  }

  ipcMain.on(IPC.voiceAudio, (event, chunk: unknown) => {
    const contents = owner();
    if (!child || !contents || event.sender !== contents) return;
    if (!(chunk instanceof Int16Array) || chunk.length !== VOICE_CHUNK) return;
    child.postMessage({ type: 'audio', data: chunk });
  });

  ipcMain.handle(IPC.voiceCommand, async (event, text: unknown): Promise<VoiceCommandResult> => {
    if (event.sender !== owner() || typeof text !== 'string' || text.length > 500) return { handled: false };
    try {
      const done = await runSimpleCommand(text);
      return done ? { handled: true, ...done } : { handled: false };
    } catch (error) {
      console.warn('[isla] orden de voz:', error instanceof Error ? error.message : error);
      return { handled: false };
    }
  });

  ipcMain.on(IPC.voiceHello, (event) => {
    if (event.sender === owner() && child && ready) emit(ready);
  });

  app.on('will-quit', stop);

  return {
    /** Escuchar sí o no (ajuste encendido y la isla no está en pausa). */
    set(on: boolean) {
      wanted = on;
      if (on) start();
      else stop();
    },
  };
}
