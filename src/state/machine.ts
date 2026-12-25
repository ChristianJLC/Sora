// Máquina de estados única de la isla. Todo lo visible (forma, contenido, posición del
// personaje, expresión, tinte) se deriva de IslandState: nada de booleanos sueltos.

import type { Dock } from '../shared/ipc';
import { ISLAND, type IslandShape } from '../tokens';

/**
 * Cómo está la isla físicamente. 'dozing' es la isla compacta a punto de dormirse: el
 * personaje en el centro y sin cuadrícula (escena H), justo antes de ocultarse.
 */
export type Mode = 'hidden' | 'dozing' | 'compact' | 'open';

/** Qué vista muestra cuando está abierta. */
export type Panel =
  | 'home'
  | 'chat'
  | 'drop'
  | 'greeting'
  | 'permission'
  | 'done'
  | 'upload'
  | 'ready'
  /** Escena G: "Demasiados golpes." (sin barra superior). */
  | 'dizzy'
  | 'settings'
  /** Te está escuchando por voz: isla algo más grande que la compacta, con tres pastillas verdes. */
  | 'voice'
  /** Cosas que hace sola, sin barra superior: pelota, carrera y siesta (isla mediana). */
  | 'play'
  | 'run'
  | 'nap';

/** Pestañas de la barra superior. */
export type Tab = 'home' | 'chat' | 'drop';

/** Estado de trabajo (decide tinte e insignia del personaje). */
export type Status = 'idle' | 'working' | 'permission' | 'done' | 'thinking' | 'listening';

/** El parpadeo no es una expresión fija: el personaje lo hace solo cuando está en 'normal'. */
export type Expression = 'normal' | 'happy' | 'content' | 'annoyed' | 'dizzy';

/** Gestos con las manos (solo aparecen al saludar). */
export type Gesture = 'none' | 'wave';

export interface Task {
  name: string;
  /** De dónde viene (en gris junto al nombre). */
  source: string;
  steps: string[];
  /** Índice del paso actual; igual a steps.length cuando ya terminó. */
  current: number;
}

export interface ChatMessage {
  id: number;
  role: 'user' | 'sora';
  text: string;
}

export interface Chat {
  messages: ChatMessage[];
  /** Lo que hay escrito en el campo: si no está vacío, la isla no se cierra sola. */
  draft: string;
  /** Esperando respuesta (tres puntos, personaje lila). */
  waiting: boolean;
  /** La respuesta está llegando palabra por palabra. */
  streaming: boolean;
}

/** Escucha por voz. */
export interface Voice {
  /**
   * off: no escucha · idle: esperando que la llames · listening: oyendo tu orden ·
   * transcribing: pasándola a texto · acting: cumpliéndola (abrir, pausa…).
   */
  phase: 'off' | 'idle' | 'listening' | 'transcribing' | 'acting';
  /**
   * Lo que dice la vista de voz: una pista, lo que oyó, cómo fue (bien o mal), o la respuesta
   * de Claude. `h`: alto de la isla, si el texto ocupa varias líneas.
   */
  view: { text: string; tone: 'hint' | 'heard' | 'ok' | 'fail' | 'reply'; h?: number } | null;
  /** La pregunta dicha pasó al chat: el chat no le quita el teclado a lo que estés usando. */
  toChat: boolean;
  /** La frase que la activa (null: solo el atajo de teclado). */
  phrase: string | null;
  /** El modelo de voz a texto: % de descarga mientras se baja la primera vez. */
  model: { status: 'loading' | 'downloading' | 'ready' | 'failed'; progress?: number } | null;
  /** Algo impide escuchar (micrófono bloqueado o ausente). */
  problem: string | null;
}

export interface Permission {
  /** 'command': una tarea quiere ejecutar un comando · 'screen': Sora quiere ver tu pantalla. */
  kind: 'command' | 'screen';
  command: string;
  /** Vista a la que vuelve al contestar (p. ej. el chat que esperaba la respuesta). */
  returnTo: Panel | null;
}

export interface IslandState {
  mode: Mode;
  panel: Panel;
  status: Status;
  expression: Expression;
  gesture: Gesture;
  task: Task | null;
  /** Permiso pendiente: mientras exista, la isla no se cierra sola. */
  permission: Permission | null;
  /** Resumen de la última tarea terminada. */
  result: { summary: string } | null;
  /** Último archivo recibido (se muestra como etiqueta en el chat). */
  file: { name: string } | null;
  /** Subida en curso, de 0 a 1. */
  upload: { name: string; progress: number } | null;
  chat: Chat;
  voice: Voice;
}

export type IslandEvent =
  | { type: 'SHOW' }
  | { type: 'HIDE' }
  /** Escena H: se desliza al centro de la isla compacta antes de ocultarse. */
  | { type: 'DOZE' }
  | { type: 'OPEN'; panel?: Panel }
  | { type: 'CLOSE' }
  | { type: 'SELECT_TAB'; tab: Tab }
  | { type: 'SET_STATUS'; status: Status }
  | { type: 'SET_EXPRESSION'; expression: Expression }
  | { type: 'SET_GESTURE'; gesture: Gesture }
  | { type: 'SET_TASK'; task: Task }
  | { type: 'UPDATE_STEP'; index: number }
  | { type: 'REQUEST_PERMISSION'; command: string; kind?: Permission['kind'] }
  | { type: 'RESOLVE_PERMISSION' }
  | { type: 'FINISH'; summary: string }
  // Escena E: comer un archivo
  | { type: 'DRAG_OVER' }
  | { type: 'UPLOAD_START'; name: string }
  | { type: 'UPLOAD_PROGRESS'; progress: number }
  | { type: 'FILE_READY' }
  | { type: 'DISCARD_FILE' }
  // Escena F: chat
  | { type: 'OPEN_CHAT'; file?: string }
  | { type: 'CHAT_DRAFT'; text: string }
  | { type: 'CHAT_SEND' }
  | { type: 'REPLY_START' }
  | { type: 'REPLY_CHUNK'; text: string }
  | { type: 'REPLY_END' }
  /** Conversación guardada en disco, al arrancar. */
  | { type: 'CHAT_RESTORE'; messages: { role: ChatMessage['role']; text: string }[] }
  /** Borrar el historial (no mientras Sora está respondiendo). */
  | { type: 'CHAT_CLEAR' }
  | { type: 'VOICE'; voice: Partial<Voice> };

export const initialState: IslandState = {
  mode: 'hidden',
  panel: 'home',
  status: 'idle',
  expression: 'normal',
  gesture: 'none',
  task: null,
  permission: null,
  result: null,
  file: null,
  upload: null,
  chat: { messages: [], draft: '', waiting: false, streaming: false },
  voice: { phase: 'off', phrase: null, model: null, problem: null, view: null, toChat: false },
};

let messageSeq = 0;

/** Estado de trabajo cuando no pasa nada especial. */
const restingStatus = (state: IslandState): Status =>
  state.permission ? 'permission' : state.task && state.task.current < state.task.steps.length ? 'working' : 'idle';

/** La vista "Inicio" real: si hay un permiso pendiente, es la del permiso. */
const homePanel = (state: IslandState): Panel => (state.permission ? 'permission' : 'home');

export function transition(state: IslandState, event: IslandEvent): IslandState {
  switch (event.type) {
    case 'SHOW':
      return state.mode === 'hidden' ? { ...state, mode: 'compact' } : state;

    case 'HIDE':
      return state.mode === 'hidden' ? state : { ...state, mode: 'hidden' };

    case 'DOZE':
      return state.mode === 'hidden' || state.mode === 'dozing' ? state : { ...state, mode: 'dozing' };

    case 'OPEN': {
      const panel = event.panel ?? homePanel(state);
      return state.mode === 'open' && state.panel === panel ? state : { ...state, mode: 'open', panel };
    }

    case 'CLOSE':
      if (state.mode !== 'open') return state;
      // Con un permiso pendiente nunca se cierra: venga de donde venga (fin de una escena,
      // un botón), vuelve a la vista del permiso.
      if (state.permission) return state.panel === 'permission' ? state : { ...state, panel: 'permission' };
      return { ...state, mode: 'compact' };

    case 'SELECT_TAB': {
      if (state.mode !== 'open') return state;
      const panel = event.tab === 'home' ? homePanel(state) : event.tab;
      return state.panel === panel ? state : { ...state, panel };
    }

    case 'SET_STATUS':
      return state.status === event.status ? state : { ...state, status: event.status };

    case 'VOICE': {
      const voice = { ...state.voice, ...event.voice };
      const was = state.voice.phase;
      let status = state.status;
      const busy = (p: Voice['phase']) => p === 'listening' || p === 'transcribing' || p === 'acting';
      if (voice.phase === 'listening') status = 'listening';
      else if (voice.phase === 'transcribing' || voice.phase === 'acting') status = 'thinking';
      else if (busy(was)) status = state.chat.waiting ? 'thinking' : restingStatus(state);
      return { ...state, voice, status };
    }

    case 'SET_EXPRESSION':
      return state.expression === event.expression ? state : { ...state, expression: event.expression };

    case 'SET_GESTURE':
      return state.gesture === event.gesture ? state : { ...state, gesture: event.gesture };

    case 'SET_TASK':
      return { ...state, task: event.task, status: state.permission ? 'permission' : 'working', result: null };

    case 'UPDATE_STEP': {
      if (!state.task) return state;
      const current = Math.max(0, Math.min(event.index, state.task.steps.length));
      return current === state.task.current ? state : { ...state, task: { ...state.task, current } };
    }

    // Se abre sola (también desde oculta) y muestra el permiso.
    case 'REQUEST_PERMISSION':
      return {
        ...state,
        permission: {
          kind: event.kind ?? 'command',
          command: event.command,
          // Si estabas en el chat (Sora esperando para responder), al contestar se vuelve a él.
          returnTo: state.mode === 'open' && (state.panel === 'chat' || state.panel === 'voice') ? state.panel : null,
        },
        status: 'permission',
        expression: 'normal',
        mode: 'open',
        panel: 'permission',
      };

    case 'RESOLVE_PERMISSION':
      if (!state.permission) return state;
      return {
        ...state,
        permission: null,
        status: state.chat.waiting ? 'thinking' : state.task ? 'working' : 'idle',
        panel: state.mode === 'open' && state.panel === 'permission' ? (state.permission.returnTo ?? 'home') : state.panel,
      };

    // Se abre sola en la vista "terminado". El tinte verde se queda hasta la próxima tarea.
    case 'FINISH':
      return {
        ...state,
        status: 'done',
        result: { summary: event.summary },
        task: state.task ? { ...state.task, current: state.task.steps.length } : null,
        mode: 'open',
        panel: 'done',
      };

    // Un archivo arrastrado se acerca: se abre sola en la pestaña "+".
    case 'DRAG_OVER':
      if (state.permission) return state; // un permiso pendiente manda
      return state.mode === 'open' && state.panel === 'drop' ? state : { ...state, mode: 'open', panel: 'drop' };

    case 'UPLOAD_START':
      return { ...state, file: { name: event.name }, upload: { name: event.name, progress: 0 }, mode: 'open', panel: 'upload' };

    case 'UPLOAD_PROGRESS':
      if (!state.upload) return state;
      return { ...state, upload: { ...state.upload, progress: Math.max(0, Math.min(1, event.progress)) } };

    case 'FILE_READY':
      return { ...state, upload: null, panel: state.mode === 'open' ? 'ready' : state.panel };

    case 'DISCARD_FILE':
      return { ...state, file: null, upload: null, status: restingStatus(state), panel: state.panel === 'ready' ? 'home' : state.panel };

    case 'OPEN_CHAT':
      return {
        ...state,
        mode: 'open',
        panel: 'chat',
        file: event.file ? { name: event.file } : state.file,
        status: state.chat.waiting ? 'thinking' : restingStatus(state),
      };

    case 'CHAT_DRAFT':
      return { ...state, chat: { ...state.chat, draft: event.text } };

    case 'CHAT_SEND': {
      const text = state.chat.draft.trim();
      if (!text || state.chat.waiting || state.chat.streaming) return state;
      const message: ChatMessage = { id: ++messageSeq, role: 'user', text };
      return {
        ...state,
        status: 'thinking',
        chat: { ...state.chat, messages: [...state.chat.messages, message], draft: '', waiting: true },
      };
    }

    case 'REPLY_START': {
      const message: ChatMessage = { id: ++messageSeq, role: 'sora', text: '' };
      return {
        ...state,
        status: restingStatus(state),
        chat: { ...state.chat, messages: [...state.chat.messages, message], waiting: false, streaming: true },
      };
    }

    case 'REPLY_CHUNK': {
      const messages = state.chat.messages.slice();
      const last = messages[messages.length - 1];
      if (!last || last.role !== 'sora') return state;
      messages[messages.length - 1] = { ...last, text: last.text + event.text };
      return { ...state, chat: { ...state.chat, messages } };
    }

    case 'REPLY_END':
      return { ...state, chat: { ...state.chat, streaming: false } };

    case 'CHAT_RESTORE': {
      if (state.chat.messages.length || !event.messages.length) return state;
      const messages = event.messages.map((m): ChatMessage => ({ id: ++messageSeq, role: m.role, text: m.text }));
      return { ...state, chat: { ...state.chat, messages } };
    }

    case 'CHAT_CLEAR':
      if (state.chat.waiting || state.chat.streaming || !state.chat.messages.length) return state;
      return { ...state, chat: { ...state.chat, messages: [] } };
  }
}

// ---- Derivados ---------------------------------------------------------------

export function shapeOf(state: IslandState, dock: Dock = 'top'): IslandShape {
  const side = dock !== 'top';
  if (state.mode === 'hidden') return side ? ISLAND.sideHidden : ISLAND.hidden;
  if (state.mode === 'compact' || state.mode === 'dozing') return side ? ISLAND.sideCompact : ISLAND.compact;
  if (state.panel === 'voice') return state.voice.view?.h ? { ...ISLAND.voice, h: state.voice.view.h } : ISLAND.voice;
  if (isAlonePanel(state.panel)) return ISLAND.antics;
  return state.panel === 'chat' ? ISLAND.chat : ISLAND.expanded;
}

/** Qué pestaña se marca en la barra para cada vista (ninguna en los ajustes). */
export function tabOf(panel: Panel): Tab | null {
  if (panel === 'settings' || panel === 'voice') return null;
  if (panel === 'upload') return 'drop';
  return panel === 'chat' || panel === 'drop' ? panel : 'home';
}

/** ¿Lleva barra superior? Las vistas de mareo, de voz y de juego, no. */
export const hasToolbar = (panel: Panel) => panel !== 'dizzy' && panel !== 'voice' && !isAlonePanel(panel);

/** Vistas que abre ella por su cuenta. */
export const isAlonePanel = (panel: Panel) => panel === 'play' || panel === 'run' || panel === 'nap';

/**
 * ¿Puede cerrarse sola (clic fuera, Escape, el cursor se fue)?
 * Nunca con un permiso pendiente, ni con texto escrito en el chat, ni mientras una escena
 * se ocupa de ella (saludo, comer y subir un archivo).
 */
export function canAutoClose(state: IslandState): boolean {
  return (
    state.mode === 'open' &&
    !state.permission &&
    !state.chat.draft.trim() &&
    // Ni mientras te escucha o entiende lo que dijiste.
    (state.voice.phase === 'idle' || state.voice.phase === 'off') &&
    // Ni mientras Sora piensa o escribe la respuesta.
    !(state.panel === 'chat' && (state.chat.waiting || state.chat.streaming)) &&
    state.panel !== 'greeting' &&
    state.panel !== 'dizzy' &&
    state.panel !== 'drop' &&
    state.panel !== 'upload'
  );
}
