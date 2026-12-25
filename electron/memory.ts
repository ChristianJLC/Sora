// Memoria a largo plazo de Sora: una nota corta con lo importante del usuario (nombre, gustos,
// cosas a medias) que acompaña a TODAS las preguntas, aunque lo dijera hace cientos de mensajes.
//
// Cada intercambio del chat se apunta como "pendiente". Cuando hay MEMORY_EVERY mensajes
// pendientes, Claude relee la nota y esos mensajes y escribe la nota nueva. Se guarda en la
// carpeta de datos de la app (sora-memory.json), junto al historial.
import type Anthropic from '@anthropic-ai/sdk';
import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { ChatTurn } from '../src/shared/ipc';
import { nowText } from './clock';
import { loadHistory } from './history';
import { getSettings } from './settings';

/** Cada cuántos mensajes (pregunta + respuesta = 2) se actualiza la nota. */
export const MEMORY_EVERY = 20;
/** Si la actualización falla una y otra vez (sin internet…), no se acumulan sin fin. */
const MAX_PENDING = 200;
const MAX_NOTES = 2000;

interface MemoryFile {
  /** La nota: una línea por dato, empezando con "- ". */
  notes: string;
  /** Mensajes que la nota aún no ha leído. */
  pending: ChatTurn[];
  updatedAt: string | null;
}

const file = () => path.join(app.getPath('userData'), 'sora-memory.json');

let state: MemoryFile | null = null;
let updating = false;
/** Sube al borrar: una actualización que estaba en marcha ya no debe escribir nada. */
let generation = 0;

function isTurn(t: ChatTurn) {
  return !!t && (t.role === 'user' || t.role === 'assistant') && typeof t.text === 'string';
}

function load(): MemoryFile {
  if (state) return state;
  try {
    const raw = JSON.parse(fs.readFileSync(file(), 'utf8')) as MemoryFile;
    state = {
      notes: typeof raw.notes === 'string' ? raw.notes.slice(0, MAX_NOTES) : '',
      pending: Array.isArray(raw.pending) ? raw.pending.filter(isTurn).slice(-MAX_PENDING) : [],
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
    };
  } catch {
    // Primera vez: lo que ya hubiera en el historial guardado es lo primero que leerá.
    state = { notes: '', pending: loadHistory().slice(-MAX_PENDING), updatedAt: null };
  }
  return state;
}

function persist() {
  if (!state) return;
  try {
    fs.mkdirSync(path.dirname(file()), { recursive: true });
    const tmp = file() + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(state));
    fs.renameSync(tmp, file());
  } catch (error) {
    console.warn('[isla] no se pudo guardar la memoria', error);
  }
}

/** La nota para el sistema de cada pregunta ('' si no hay o si no se recuerda nada). */
export function memoryNotes(): string {
  if (!getSettings().rememberChat) return '';
  return load().notes;
}

const UPDATE_SYSTEM = `Mantienes la memoria a largo plazo de Sora, la mascota de un asistente de escritorio que charla con su usuario. Recibes la nota actual y los mensajes nuevos de la conversación, y devuelves la nota actualizada.

La nota acompaña a Sora en todas sus respuestas futuras, así que guarda solo lo que siga siendo útil más adelante:
- Quién es el usuario: nombre, cómo quiere que le hablen, idioma.
- Gustos, preferencias y datos personales que haya contado él mismo.
- Proyectos y cosas pendientes, y en qué quedaron (quita lo que ya se resolvió).
Descarta charla trivial, preguntas sueltas ya respondidas y cualquier dato que el usuario pida olvidar. Nunca guardes claves, contraseñas ni números de tarjetas.

Los mensajes del usuario pueden empezar con [fecha y hora] de cuándo los escribió. En planes, citas y apuntes guarda la fecha concreta ("el 26 de diciembre de 2026"), nunca "hoy" o "mañana".

Formato: solo la nota, sin introducción. Una línea por dato, empezando con "- ", frases cortas, en español. Máximo unas 15 líneas. Si no hay nada nuevo que valga la pena, devuelve la nota actual tal cual (o nada si está vacía). No inventes nada que no esté en los mensajes.`;

function transcript(turns: ChatTurn[]) {
  return turns.map((t) => `${t.role === 'user' ? 'Usuario' : 'Sora'}: ${t.text}`).join('\n\n');
}

async function update(getClient: () => Anthropic | null, model: string) {
  const anthropic = getClient();
  const s = load();
  if (!anthropic || updating) return;
  updating = true;
  const gen = generation;
  const batch = s.pending.slice();
  try {
    const res = await anthropic.beta.messages.create({
      model,
      max_tokens: 4000,
      output_config: { effort: 'low' },
      system: UPDATE_SYSTEM,
      messages: [
        {
          role: 'user',
          content: `<nota_actual>\n${s.notes || '(vacía)'}\n</nota_actual>\n\n<mensajes_nuevos>\n${transcript(batch)}\n</mensajes_nuevos>`,
        },
      ],
    });
    if (gen !== generation || res.stop_reason === 'refusal' || res.stop_reason === 'max_tokens') return;
    const notes = res.content
      .flatMap((b) => (b.type === 'text' ? [b.text] : []))
      .join('')
      .trim();
    const current = load();
    current.notes = notes === '(vacía)' ? '' : notes.slice(0, MAX_NOTES);
    current.pending = current.pending.slice(batch.length); // lo que llegó mientras tanto sigue pendiente
    current.updatedAt = new Date().toISOString();
    persist();
  } catch (error) {
    // Sin internet o sin saldo: los mensajes siguen pendientes y se reintenta en el próximo turno.
    console.warn('[isla] no se pudo actualizar la memoria:', error instanceof Error ? error.message : error);
  } finally {
    updating = false;
  }
}

/** Apunta un intercambio terminado. Si ya hay bastantes pendientes, actualiza la nota en segundo plano. */
export function rememberExchange(question: string, reply: string, getClient: () => Anthropic | null, model: string) {
  if (!getSettings().rememberChat || !reply.trim()) return;
  const s = load();
  s.pending.push({ role: 'user', text: `[${nowText()}] ${question}` }, { role: 'assistant', text: reply });
  if (s.pending.length > MAX_PENDING) s.pending = s.pending.slice(-MAX_PENDING);
  persist();
  if (s.pending.length >= MEMORY_EVERY) void update(getClient, model);
}

/** Borrar el historial o dejar de recordar: la nota también se olvida. */
export function clearMemory() {
  generation++;
  state = { notes: '', pending: [], updatedAt: null };
  try {
    fs.rmSync(file(), { force: true });
  } catch (error) {
    console.warn('[isla] no se pudo borrar la memoria', error);
  }
}
