// Respuestas de verdad: la pregunta va al proceso principal, que habla con Claude, y la
// respuesta vuelve en trozos que Sora va diciendo a medida que llegan.
import type { QuestionHandler } from './api';
import { bridge } from './bridge';
import { island } from './state/store';
import { MAX_ATTACHMENT_BYTES, type ChatAttachment, type ChatErrorCode, type ChatEvent, type ChatTurn } from './shared/ipc';

// ── El archivo que Sora se comió ───────────────────────────────────────

interface Remembered {
  name: string;
  mediaType: string;
  data: Promise<Uint8Array | null>;
  /** Cuántos mensajes había en el chat al comérselo: va con la siguiente pregunta. */
  fromMessage: number;
}

let remembered: Remembered | null = null;

/** Se llama al soltar un archivo dentro de la isla. Se lee ya, mientras Sora mastica. */
export function rememberFile(file: File) {
  remembered = {
    name: file.name,
    mediaType: file.type,
    data:
      file.size > MAX_ATTACHMENT_BYTES
        ? Promise.resolve(null)
        : file.arrayBuffer().then((b) => new Uint8Array(b), () => null),
    fromMessage: island.getState().chat.messages.length,
  };
}

// ── Mensajes de Sora cuando algo falla ─────────────────────────────────

const ERRORS: Record<ChatErrorCode, string> = {
  'no-key':
    'Aún no tengo clave para hablar con Claude. Ponla en el archivo .env como ANTHROPIC_API_KEY y pregúntame otra vez.',
  'bad-key': 'La clave de la API no funciona. Revisa ANTHROPIC_API_KEY en el archivo .env.',
  'rate-limit': 'Me llegan demasiadas preguntas seguidas. Espera un momento y prueba otra vez.',
  overloaded: 'Claude está muy ocupado ahora mismo. Prueba otra vez en un rato.',
  offline: 'No consigo conectarme. ¿Hay internet?',
  'bad-request': 'No pude procesar eso (quizá el archivo no es válido o es demasiado largo). Prueba otra vez.',
  unknown: 'Ups, algo falló al responder. Prueba otra vez.',
};
const TOO_BIG = 'Ese archivo es demasiado grande para leerlo (máximo 20 MB).';
const REFUSED = 'Prefiero no responder a eso.';
const CUT = ' (Se cortó la respuesta.)';

// ── Respuesta en trozos ────────────────────────────────────────────────

/** Cola de eventos de una respuesta: el chat los consume con `for await`. */
function listen(id: number) {
  const queue: ChatEvent[] = [];
  let wake: (() => void) | null = null;
  const off = bridge.onChatEvent((e) => {
    if (e.id !== id) return;
    queue.push(e);
    wake?.();
  });
  return {
    async next(): Promise<ChatEvent> {
      while (!queue.length) await new Promise<void>((r) => (wake = r));
      wake = null;
      return queue.shift()!;
    },
    off,
  };
}

let seq = 0;

export const askClaude: QuestionHandler = async (_question, { file }) => {
  const state = island.getState();
  const messages = state.chat.messages;
  const turns: ChatTurn[] = messages
    .filter((m) => m.text.trim())
    .map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', text: m.text }));

  // El archivo solo cuenta si sigue siendo el de la isla (no se descartó ni se cambió por otro).
  let attachment: { file: ChatAttachment; turn: number } | null = null;
  if (remembered && file && remembered.name === file) {
    const data = await remembered.data;
    if (!data) return TOO_BIG;
    // Índice, entre los mensajes que se mandan, de la primera pregunta tras comérselo.
    // (Si el historial se borró después, va con la pregunta de ahora.)
    const from = Math.min(remembered.fromMessage, messages.length - 1);
    const before = messages.slice(0, from).filter((m) => m.text.trim()).length;
    attachment = { file: { name: remembered.name, mediaType: remembered.mediaType, data }, turn: before };
  }

  const id = ++seq;
  const events = listen(id);
  bridge.chatAsk({ id, turns, attachment, fileName: file });

  // Los tres puntos siguen hasta que llega el primer trozo (Claude puede pensar un poco antes).
  const first = await events.next();
  if (first.type !== 'delta') {
    events.off();
    if (first.type === 'error') return ERRORS[first.code];
    return first.stopReason === 'refusal' ? REFUSED : ERRORS.unknown;
  }

  return (async function* () {
    try {
      yield first.text;
      for (;;) {
        const e = await events.next();
        if (e.type === 'delta') yield e.text;
        else {
          if (e.type === 'error' || e.stopReason === 'refusal') yield CUT;
          return;
        }
      }
    } finally {
      events.off();
    }
  })();
};
