// Historial del chat en disco (carpeta de datos de la app, junto a settings.json).
// Solo texto: de los archivos que Sora se come no se guarda nada.
import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { HISTORY_LIMIT, type ChatTurn } from '../src/shared/ipc';
import { getSettings } from './settings';

const file = () => path.join(app.getPath('userData'), 'chat-history.json');
const MAX_TEXT = 20_000;
/** Se escribe un momento después del último cambio, no en cada mensaje. */
const SAVE_DELAY_MS = 400;

function clean(value: unknown): ChatTurn[] | null {
  if (!Array.isArray(value)) return null;
  const turns: ChatTurn[] = [];
  for (const v of value) {
    const t = v as ChatTurn;
    if (!t || (t.role !== 'user' && t.role !== 'assistant') || typeof t.text !== 'string') return null;
    turns.push({ role: t.role, text: t.text.slice(0, MAX_TEXT) });
  }
  return turns.slice(-HISTORY_LIMIT);
}

export function loadHistory(): ChatTurn[] {
  if (!getSettings().rememberChat) return [];
  try {
    return clean(JSON.parse(fs.readFileSync(file(), 'utf8'))) ?? [];
  } catch {
    return []; // primera vez, o archivo dañado
  }
}

let pending: ChatTurn[] | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

function write() {
  timer = undefined;
  if (!pending) return;
  const turns = pending;
  pending = null;
  try {
    fs.mkdirSync(path.dirname(file()), { recursive: true });
    // Primero a un archivo temporal y luego se renombra: si se apaga a mitad, no queda medio escrito.
    const tmp = file() + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(turns));
    fs.renameSync(tmp, file());
  } catch (error) {
    console.warn('[isla] no se pudo guardar el historial', error);
  }
}

export function saveHistory(value: unknown) {
  if (!getSettings().rememberChat) return;
  const turns = clean(value);
  if (!turns) return;
  pending = turns;
  if (timer) clearTimeout(timer);
  timer = setTimeout(write, SAVE_DELAY_MS);
}

export function clearHistory() {
  pending = null;
  if (timer) clearTimeout(timer);
  timer = undefined;
  try {
    fs.rmSync(file(), { force: true });
  } catch (error) {
    console.warn('[isla] no se pudo borrar el historial', error);
  }
}

/** Al salir, lo que quedara por escribir se escribe ya. */
export function flushHistory() {
  if (timer) clearTimeout(timer);
  write();
}
