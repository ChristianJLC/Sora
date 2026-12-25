// Accesos rápidos del inicio. Qué abre cada uno lo decide el proceso principal
// (electron/shortcuts.ts); aquí, su aspecto y la reacción de Sora al pulsarlos.
import { bridge } from './bridge';
import { flashExpression } from './scenes/scenes';
import type { ShortcutId } from './shared/ipc';
import { island } from './state/store';
import { COLOR } from './tokens';

export interface Shortcut {
  id: ShortcutId;
  label: string;
  color: string;
}

export const shortcuts: Shortcut[] = [
  { id: 'spotify', label: 'Spotify', color: COLOR.mini.orange },
  { id: 'youtube', label: 'YouTube', color: COLOR.mini.red },
  { id: 'chrome', label: 'Chrome', color: COLOR.mini.blue },
  { id: 'archivos', label: 'Archivos', color: COLOR.mini.purple },
];

/** Tiempo para ver la cara de Sora antes de que la isla se recoja. */
const CLOSE_AFTER_MS = 450;

let busy = false;

/** Abre el acceso: Sora sonríe y la isla se recoge para dejar sitio a la app. Si falla, pone mala cara. */
export async function openShortcut(id: ShortcutId) {
  if (busy) return; // doble clic: una sola vez
  busy = true;
  try {
    const result = await bridge.openShortcut(id);
    if (result === 'failed') {
      flashExpression('annoyed', 1200);
      return;
    }
    flashExpression('happy', 900);
    window.setTimeout(() => {
      const s = island.getState();
      if (s.mode === 'open' && s.panel === 'home') island.send({ type: 'CLOSE' });
    }, CLOSE_AFTER_MS);
  } finally {
    window.setTimeout(() => (busy = false), 800);
  }
}
