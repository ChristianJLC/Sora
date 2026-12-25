// Contrato entre el proceso principal, el preload y la interfaz.

export const IPC = {
  hitRect: 'isla:hit-rect',
  cursor: 'isla:cursor',
  command: 'isla:command',
  focus: 'isla:focus',
  settingsGet: 'isla:settings-get',
  settingsSet: 'isla:settings-set',
  settings: 'isla:settings',
  chatAsk: 'isla:chat-ask',
  chatEvent: 'isla:chat-event',
  historyGet: 'isla:history-get',
  historySet: 'isla:history-set',
  historyClear: 'isla:history-clear',
  shortcut: 'isla:shortcut',
  voiceAudio: 'isla:voice-audio',
  voiceEvent: 'isla:voice-event',
  /** La interfaz empezó a escuchar los eventos de voz: que le repitan el estado actual. */
  voiceHello: 'isla:voice-hello',
  /** Una orden dicha en voz alta: si es simple (abrir, pausa, volumen…) se cumple al momento. */
  voiceCommand: 'isla:voice-command',
  /** Claude quiere ver la pantalla: la isla pregunta "¿Permitir?" (lleva un id). */
  screenAsk: 'isla:screen-ask',
  /** La respuesta del usuario: { id, allow }. */
  screenAnswer: 'isla:screen-answer',
  /** Se acabó el tiempo o se canceló: quitar la pregunta de la isla (id). */
  screenCancel: 'isla:screen-cancel',
  /** Spotify (cuenta Premium por su API): estado, conectar, desconectar y avisos de cambio. */
  spotifyGet: 'isla:spotify-get',
  spotifyConnect: 'isla:spotify-connect',
  spotifyDisconnect: 'isla:spotify-disconnect',
  spotifyStatus: 'isla:spotify-status',
  /** Arrastrar la isla: empieza el arrastre; borde donde quedó; la interfaz ya la dibujó ahí. */
  moveStart: 'isla:move-start',
  dock: 'isla:dock',
  dockGet: 'isla:dock-get',
  dockReady: 'isla:dock-ready',
  /** ¿Buen momento para que Sora juegue sola? (nada a pantalla completa y estás delante). */
  canPlay: 'isla:can-play',
} as const;

/** Borde de la pantalla al que está enganchada la isla (centrada en él). */
export type Dock = 'top' | 'left' | 'right';

/** Spotify conectado o no (para los ajustes). */
export interface SpotifyStatus {
  /** Hay SPOTIFY_CLIENT_ID en el .env. */
  configured: boolean;
  connected: boolean;
  /** Nombre de la cuenta conectada. */
  user: string | null;
  /** Esperando a que des permiso en el navegador. */
  connecting: boolean;
}

/** Zona activa de la isla, en coordenadas de la ventana (DIP). */
export interface HitRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Posición del cursor relativa a la ventana, y si está sobre la isla. */
export interface CursorInfo {
  x: number;
  y: number;
  inside: boolean;
}

/** Órdenes que el proceso principal envía a la interfaz. */
export type MainCommand =
  /** Abrir la isla (bandeja, segunda instancia). Si estaba dormida, despierta y saluda antes. */
  | 'open'
  /** Abrir los ajustes (bandeja). */
  | 'open-settings'
  /** Pausar: se duerme y desaparece. */
  | 'sleep'
  /** Reanudar: vuelve y saluda. */
  | 'wake'
  /** Se soltó el botón del ratón tras un arrastre que pasó por la ventana. */
  | 'drag-end';

/** Ajustes guardados en disco (los guarda el proceso principal). */
export interface Settings {
  launchAtLogin: boolean;
  sound: boolean;
  reducedMotion: boolean;
  /** Guardar la conversación en disco para que siga ahí al volver a abrir la app. */
  rememberChat: boolean;
  /** Escuchar el micrófono para "Oye Sora" (todo en este equipo). Apagado hasta que el usuario lo encienda. */
  listen: boolean;
  /** Cuando le apetece, Sora se mueve y juega sola. */
  playAlone: boolean;
}

export const DEFAULT_SETTINGS: Settings = { launchAtLogin: false, sound: true, reducedMotion: false, rememberChat: true, listen: false, playAlone: true };

/** Valida un cambio parcial de ajustes que llega de fuera (la interfaz o el disco). */
export function cleanSettingsPatch(value: unknown): Partial<Settings> {
  if (!value || typeof value !== 'object') return {};
  const v = value as Record<string, unknown>;
  const out: Partial<Settings> = {};
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    if (typeof v[key] === 'boolean') out[key] = v[key];
  }
  return out;
}

/** Tramos de audio del micrófono: 80 ms a 16 kHz, 16 bits. */
export const VOICE_CHUNK = 1280;

/** Lo que cuenta el proceso que escucha. */
export type VoiceEvent =
  /** Escuchando. `phrase`: la frase que lo activa (null si aún no hay modelo: solo el atajo). */
  | { type: 'ready'; phrase: string | null }
  /** Ha dejado de escuchar (ajuste apagado, pausa o fallo). */
  | { type: 'stopped' }
  /** Ha oído la frase (o el atajo de teclado): ahora graba la orden. */
  | { type: 'wake'; by: 'phrase' | 'shortcut' }
  /** Empezaste a hablar. */
  | { type: 'speaking' }
  /** Pasando la voz a texto. */
  | { type: 'transcribing' }
  | { type: 'transcript'; text: string }
  /** No se oyó ninguna orden. */
  | { type: 'nothing' }
  /** El modelo de voz a texto (Whisper): se descarga una vez y se carga en cada arranque. */
  | { type: 'model'; status: 'loading' | 'downloading' | 'ready' | 'failed'; progress?: number }
  | { type: 'error'; message: string };

/** Cómo fue una orden de voz: hecha al momento (y qué decir), o no era simple (que conteste Claude). */
export type VoiceCommandResult = { handled: false } | { handled: true; ok: boolean; say: string };

/** Accesos rápidos del inicio. La interfaz solo puede pedir uno de estos: qué abre cada uno lo decide el proceso principal. */
export const SHORTCUT_IDS = ['spotify', 'youtube', 'chrome', 'archivos'] as const;
export type ShortcutId = (typeof SHORTCUT_IDS)[number];

/** Cómo fue: abierto tal cual, abierto de otra forma (p. ej. sin Chrome, en el navegador por defecto) o no se pudo. */
export type ShortcutResult = 'ok' | 'fallback' | 'failed';

/** Un mensaje de la conversación, tal como se le manda a Claude. */
export interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

/** El archivo que Sora se comió: se lo leemos a Claude junto con la conversación. */
export interface ChatAttachment {
  name: string;
  /** Tipo MIME que dio el sistema (puede venir vacío). */
  mediaType: string;
  data: Uint8Array;
}

/** Mensajes que se guardan como mucho en el historial (los más recientes; unos 200 KB). */
export const HISTORY_LIMIT = 500;

/** Tope de tamaño del archivo adjunto (lo comprueban la interfaz y el proceso principal). */
export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;

export interface ChatRequest {
  /** Identifica la respuesta: los eventos de vuelta llevan el mismo id. */
  id: number;
  /** Toda la conversación; el último mensaje es la pregunta del usuario. */
  turns: ChatTurn[];
  /** Archivo sobre el que se habla y en qué mensaje del usuario se adjuntó. */
  attachment: { file: ChatAttachment; turn: number } | null;
  /** Nombre del archivo cuando no tenemos su contenido (solo se menciona). */
  fileName: string | null;
}

/** Por qué no hubo respuesta. La interfaz lo traduce a una frase de Sora. */
export type ChatErrorCode =
  | 'no-key'
  | 'bad-key'
  | 'rate-limit'
  | 'overloaded'
  | 'offline'
  | 'bad-request'
  | 'unknown';

export type ChatEvent =
  | { id: number; type: 'delta'; text: string }
  | { id: number; type: 'end'; stopReason: string | null }
  | { id: number; type: 'error'; code: ChatErrorCode };

export interface IslaBridge {
  setHitRect(rect: HitRect): void;
  onCursor(cb: (info: CursorInfo) => void): () => void;
  onCommand(cb: (cmd: MainCommand) => void): () => void;
  /** Pide el foco del teclado (solo para escribir en el chat). */
  requestFocus(): void;
  /** La isla sigue al ratón hasta que se suelte el botón; el resultado llega por onDock. */
  startMove(): void;
  getDock(): Promise<Dock>;
  onDock(cb: (dock: Dock) => void): () => void;
  /** La isla ya está dibujada en su borde nuevo: la ventana puede aparecer allí. */
  dockReady(): void;
  getSettings(): Promise<Settings>;
  setSettings(patch: Partial<Settings>): void;
  onSettings(cb: (settings: Settings) => void): () => void;
  /** Pregunta a Claude (en el proceso principal). La respuesta llega por onChatEvent. */
  chatAsk(request: ChatRequest): void;
  onChatEvent(cb: (event: ChatEvent) => void): () => void;
  /** Conversación guardada (vacía si "Recordar conversaciones" está apagado). */
  getHistory(): Promise<ChatTurn[]>;
  saveHistory(turns: ChatTurn[]): void;
  clearHistory(): void;
  /** Abre un acceso rápido (Spotify, YouTube…). */
  openShortcut(id: ShortcutId): Promise<ShortcutResult>;
  /** Un tramo de audio del micrófono para el proceso que escucha. */
  sendVoiceAudio(chunk: Int16Array): void;
  onVoiceEvent(cb: (event: VoiceEvent) => void): () => void;
  /** Cumple una orden de voz simple (abrir un programa, pausa, volumen…). */
  runVoiceCommand(text: string): Promise<VoiceCommandResult>;
  /** Claude pide ver la pantalla (id de la pregunta). */
  onScreenAsk(cb: (id: number) => void): () => void;
  /** La pregunta ya no vale (tiempo agotado o respuesta cancelada). */
  onScreenCancel(cb: (id: number) => void): () => void;
  answerScreen(id: number, allow: boolean): void;
  getSpotify(): Promise<SpotifyStatus>;
  /** Abre el navegador para dar permiso; se resuelve al terminar. */
  connectSpotify(): Promise<{ ok: boolean; message: string }>;
  disconnectSpotify(): void;
  onSpotify(cb: (status: SpotifyStatus) => void): () => void;
  canPlay(): Promise<boolean>;
}
