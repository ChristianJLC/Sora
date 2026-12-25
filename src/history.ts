// Recordar la conversación entre sesiones: al arrancar se pide la guardada y, cada vez que
// cambia (y Sora no está a mitad de respuesta), se manda al proceso principal para guardarla.
import { bridge } from './bridge';
import { settings } from './settings';
import type { ChatTurn } from './shared/ipc';
import type { ChatMessage } from './state/machine';
import { island } from './state/store';

const toTurns = (messages: ChatMessage[]): ChatTurn[] =>
  messages.filter((m) => m.text.trim()).map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', text: m.text }));

/** Empieza a recordar. Devuelve cómo parar (para el efecto de React). */
export function startHistory() {
  let stopped = false;
  void bridge.getHistory().then((turns) => {
    if (stopped || !turns?.length) return;
    island.send({
      type: 'CHAT_RESTORE',
      messages: turns.map((t) => ({ role: t.role === 'user' ? 'user' : 'sora', text: t.text })),
    });
  });

  let last = island.getState().chat.messages;
  const off = island.subscribe(() => {
    const { messages, streaming } = island.getState().chat;
    if (messages === last || streaming) return; // a mitad de respuesta, se guarda al terminar
    last = messages;
    if (settings.get().rememberChat) bridge.saveHistory(toTurns(messages));
  });

  return () => {
    stopped = true;
    off();
  };
}

/** ¿Hay algo que borrar ahora mismo? (no mientras Sora responde). */
export function canClearHistory() {
  const { messages, waiting, streaming } = island.getState().chat;
  return messages.length > 0 && !waiting && !streaming;
}

/** Vacía el chat y borra lo guardado en disco. */
export function clearChatHistory() {
  if (!canClearHistory()) return;
  island.send({ type: 'CHAT_CLEAR' });
  bridge.clearHistory();
}
