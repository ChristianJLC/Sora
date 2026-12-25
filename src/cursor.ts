import { motionValue } from 'motion/react';
import { bridge } from './bridge';

/**
 * Posición del cursor en coordenadas de la ventana, como valores de movimiento:
 * quien la usa (la mirada) se actualiza sin pasar por React.
 */
export const cursorX = motionValue(Number.NaN);
export const cursorY = motionValue(Number.NaN);

/** Algo que Sora mira en vez del cursor (la pelota), en coordenadas de la isla. NaN: nada. */
export const lookX = motionValue(Number.NaN);
export const lookY = motionValue(Number.NaN);

// Solo desarrollo: permite simular el cursor en pruebas automáticas.
if (import.meta.env.DEV) (window as unknown as { __islaCursor: unknown }).__islaCursor = { x: cursorX, y: cursorY };

let started = false;

/** Una sola suscripción al proceso principal para toda la interfaz. */
export function startCursorFeed() {
  if (started) return;
  started = true;
  bridge.onCursor(({ x, y }) => {
    cursorX.set(x);
    cursorY.set(y);
  });
}
