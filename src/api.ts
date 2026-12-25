// API interna tipada: así se maneja a Sora (el chat, Claude; las tareas, la demo de momento).
// Cada llamada se traduce en eventos de la máquina de estados y, si toca, en una escena.

import { cancelScene } from './scenes/runner';
import { celebrateFinish, flashExpression } from './scenes/scenes';
import { island } from './state/store';
import { askClaude } from './claude';
import { mockAnswer } from './demo/mockChat';
import { CHAT } from './tokens';

export interface TaskInput {
  name: string;
  source: string;
  steps: string[];
  /** Paso actual (por defecto, el primero). */
  current?: number;
}

export type PermissionDecision = 'allow' | 'deny';

export interface PermissionRequest {
  /** El comando que se quiere ejecutar; se muestra tal cual en monoespaciada. */
  command: string;
  /** 'screen': Sora pide ver la pantalla (otra tarjeta, sin comando). */
  kind?: 'command' | 'screen';
}

interface Pending {
  request: PermissionRequest;
  resolve: (decision: PermissionDecision) => void;
}

// Si llegan varias peticiones, se muestran de una en una.
const queue: Pending[] = [];

function present(p: Pending) {
  cancelScene();
  island.send({ type: 'SET_GESTURE', gesture: 'none' });
  island.send({ type: 'REQUEST_PERMISSION', command: p.request.command, kind: p.request.kind });
}

/** Retira una petición que ya no vale (se acabó el tiempo): cuenta como "denegar". */
export function withdrawPermission(request: PermissionRequest) {
  const at = queue.findIndex((p) => p.request === request);
  if (at < 0) return;
  if (at === 0) return answerPermission('deny', { quiet: true });
  queue.splice(at, 1)[0].resolve('deny');
}

export const sora = {
  /** Empieza (o reemplaza) la tarea en curso. Tinte azul de "trabajando". */
  setTask(task: TaskInput) {
    island.send({
      type: 'SET_TASK',
      task: { name: task.name, source: task.source, steps: task.steps, current: task.current ?? 0 },
    });
  },

  /** Marca el paso `index` como el actual (los anteriores quedan hechos). */
  updateStep(index: number) {
    island.send({ type: 'UPDATE_STEP', index });
  },

  /** Pide permiso: la isla se abre sola y espera. Se resuelve con la decisión del usuario. */
  requestPermission(request: PermissionRequest): Promise<PermissionDecision> {
    return new Promise((resolve) => {
      const pending = { request, resolve };
      queue.push(pending);
      if (queue.length === 1) present(pending);
    });
  },

  /** La tarea terminó: salto con giro, chispitas y vista "terminado". */
  finish(result?: { summary?: string }) {
    const task = island.getState().task;
    const summary = result?.summary ?? task?.steps[task.steps.length - 1] ?? 'Listo';
    celebrateFinish(summary);
  },

  /** Abre el chat (la isla crece en alto). Con `file`, el chat queda sobre ese archivo. */
  openChat(options?: { file?: string }) {
    cancelScene();
    island.send({ type: 'OPEN_CHAT', file: options?.file });
  },

  /**
   * Muestra la respuesta de Sora palabra por palabra, con ojos felices mientras habla.
   * Acepta el texto entero o trozos que van llegando (p. ej. de la IA en streaming).
   */
  async streamReply(reply: string | AsyncIterable<string>) {
    island.send({ type: 'REPLY_START' });
    island.send({ type: 'SET_EXPRESSION', expression: 'happy' });
    try {
      if (typeof reply === 'string') {
        for (const word of reply.match(/\S+\s*/g) ?? []) {
          island.send({ type: 'REPLY_CHUNK', text: word });
          await sleep(CHAT.wordMs);
        }
      } else {
        for await (const chunk of reply) island.send({ type: 'REPLY_CHUNK', text: chunk });
      }
    } finally {
      island.send({ type: 'REPLY_END' });
      island.send({ type: 'SET_EXPRESSION', expression: 'normal' });
    }
  },

  /** Quién responde a las preguntas del chat. Por defecto, Claude (o respuestas de prueba fuera de Electron). */
  onQuestion(handler: QuestionHandler) {
    answer = handler;
  },
};

export type QuestionHandler = (
  question: string,
  context: { file: string | null },
) => Promise<string | AsyncIterable<string>>;

// En Electron responde Claude; en un navegador suelto (sin proceso principal) no hay API: datos de prueba.
let answer: QuestionHandler = window.isla ? askClaude : mockAnswer;

const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

/** El usuario envía lo que escribió: burbuja, tres puntos con Sora en lila, y la respuesta. */
export async function sendChatMessage() {
  const before = island.getState().chat.messages.length;
  island.send({ type: 'CHAT_SEND' });
  const state = island.getState();
  if (state.chat.messages.length === before) return; // vacío o ya esperando
  const question = state.chat.messages[state.chat.messages.length - 1].text;
  try {
    const reply = await answer(question, { file: state.file?.name ?? null });
    await sora.streamReply(reply);
  } catch (error) {
    console.error('[isla] la respuesta falló', error);
    await sora.streamReply('Ups, algo falló al responder. Prueba otra vez.');
  }
}

/** La interfaz responde a la petición de permiso que está a la vista (botones o teclas N / Y). */
export function answerPermission(decision: PermissionDecision, options?: { quiet?: boolean }) {
  const pending = queue.shift();
  if (!pending) return;
  island.send({ type: 'RESOLVE_PERMISSION' });
  if (decision === 'allow') flashExpression('happy', 900);
  else if (!options?.quiet && pending.request.kind === 'screen') flashExpression('content', 900);
  pending.resolve(decision);
  const next = queue[0];
  if (next) window.setTimeout(() => present(next), 700);
}

// Solo desarrollo: manejar a Sora desde la consola o pruebas automáticas.
if (import.meta.env.DEV) (window as unknown as { __sora: typeof sora }).__sora = sora;
