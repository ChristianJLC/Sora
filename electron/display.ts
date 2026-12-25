// En qué pantalla vive la isla. Se elige por voz ("Sora, pásate a la otra pantalla"), en el
// chat, desde la bandeja o arrastrando la isla, y se recuerda junto con el borde (Dock). Si esa pantalla se desconecta, la isla va a la
// principal y vuelve sola cuando la conectas de nuevo.
import { app, screen, type Display } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { Dock } from '../src/shared/ipc';
import type { ActionResult } from './actions';

export const SCREEN_TARGETS = ['otra', 'principal', 'segunda', 'laptop', 'izquierda', 'derecha'] as const;
export type ScreenTarget = (typeof SCREEN_TARGETS)[number];
export const isScreenTarget = (v: unknown): v is ScreenTarget => SCREEN_TARGETS.includes(v as ScreenTarget);

/** Windows puede cambiar el id al reconectar: el nombre y el tamaño sirven de respaldo. */
interface Saved {
  id: number;
  label: string;
  width: number;
  height: number;
  dock?: Dock;
}

const file = () => path.join(app.getPath('userData'), 'display.json');
let saved: Saved | null = null;
let dock: Dock = 'top';
let onChange: () => void = () => {};

/** Lee la pantalla guardada. `changed` se llama cada vez que se elige otra. */
export function initDisplay(changed: () => void) {
  onChange = changed;
  try {
    const v = JSON.parse(fs.readFileSync(file(), 'utf8')) as Partial<Saved> | null;
    if (v && typeof v.id === 'number')
      saved = { id: v.id, label: String(v.label ?? ''), width: Number(v.width), height: Number(v.height) };
    if (v?.dock === 'left' || v?.dock === 'right') dock = v.dock;
  } catch {
    saved = null; // nunca se eligió: la principal
  }
}

/** La pantalla donde va la isla ahora mismo. */
export function islandDisplay(): Display {
  const s = saved;
  if (s) {
    const all = screen.getAllDisplays();
    const found =
      all.find((d) => d.id === s.id) ??
      all.find((d) => s.label && d.label === s.label && d.bounds.width === s.width && d.bounds.height === s.height);
    if (found) return found;
  }
  return screen.getPrimaryDisplay();
}

export const islandDock = () => dock;

/** El borde más cercano a donde se soltó la isla (abajo no hay: gana el lado o arriba). */
export function nearestDock(p: { x: number; y: number }, b: { x: number; y: number; width: number; height: number }): Dock {
  const left = (p.x - b.x) / b.width;
  const top = (p.y - b.y) / b.height;
  if (top <= Math.min(left, 1 - left)) return 'top';
  return left < 0.5 ? 'left' : 'right';
}

export function chooseDisplay(display: Display, edge: Dock = dock) {
  dock = edge;
  saved = { id: display.id, label: display.label, width: display.bounds.width, height: display.bounds.height, dock };
  try {
    fs.mkdirSync(path.dirname(file()), { recursive: true });
    fs.writeFileSync(file(), JSON.stringify(saved, null, 2));
  } catch (error) {
    console.warn('[isla] no se pudo guardar la pantalla elegida', error);
  }
  onChange();
}

/** De izquierda a derecha, como están colocadas en Windows. */
export const displays = () => screen.getAllDisplays().sort((a, b) => a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y);

export function displayName(d: Display) {
  const name = d.internal ? 'Laptop' : d.label || 'Monitor';
  return d.id === screen.getPrimaryDisplay().id ? `${name} (principal)` : name;
}

function resolve(target: ScreenTarget): Display | undefined {
  const all = displays();
  const primary = screen.getPrimaryDisplay();
  switch (target) {
    case 'principal':
      return primary;
    case 'laptop':
      return all.find((d) => d.internal) ?? primary;
    case 'segunda':
      return all.find((d) => d.id !== primary.id);
    case 'izquierda':
      return all[0];
    case 'derecha':
      return all[all.length - 1];
    case 'otra':
      return all[(all.findIndex((d) => d.id === islandDisplay().id) + 1) % all.length];
  }
}

export function moveToScreen(target: ScreenTarget): ActionResult {
  if (screen.getAllDisplays().length < 2) return { ok: false, say: 'Solo veo una pantalla' };
  const display = resolve(target);
  if (!display) return { ok: false, say: 'No encuentro esa pantalla' };
  if (display.id === islandDisplay().id) return { ok: true, say: 'Ya estoy en esa pantalla' };
  chooseDisplay(display);
  return { ok: true, say: '¡Listo, ya me pasé!' };
}

const MOVE = String.raw`(?:pasa(?:te)?|mueve(?:te)?|muevase|cambia(?:te)?|ve(?:te)?|anda|salta|vuelve(?:te)?|regresa(?:te)?|ponte)`;
const PLACE = new RegExp(String.raw`^(?:${MOVE} )?(?:de |a |al |en )?(?:la |el |mi )?(.+)$`);

/** "pásate a la otra pantalla", "vuelve a la laptop"… Recibe el texto ya normalizado (norm). */
export function screenOrder(t: string): ScreenTarget | null {
  if (new RegExp(`^${MOVE} de (?:pantalla|monitor)$`).test(t)) return 'otra';
  if (!new RegExp(`^${MOVE} `).test(t)) return null;
  const where = PLACE.exec(t)?.[1] ?? '';
  if (/^(?:pantalla (?:de )?(?:la |mi )?)?(?:laptop|lap|portatil)$/.test(where)) return 'laptop';
  const m =
    /^(otr[ao]|segund[ao]|primer[ao]?|principal) (?:pantalla|monitor)$/.exec(where) ??
    /^(?:pantalla|monitor) (?:de (?:la )?|a la |numero )?(principal|izquierd[ao]|derech[ao]|uno|dos|1|2|extern[ao]|secundari[ao])$/.exec(where);
  if (!m) return null;
  const w = m[1];
  if (w.startsWith('otr')) return 'otra';
  if (w.startsWith('izq')) return 'izquierda';
  if (w.startsWith('der')) return 'derecha';
  return /^(?:prim|prin|uno|1)/.test(w) ? 'principal' : 'segunda';
}
