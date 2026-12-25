// A qué borde de la pantalla está enganchada la isla: arriba, izquierda o derecha. Se cambia
// arrastrándola con el ratón. El proceso principal mueve la ventana y decide el borde al
// soltar; aquí se dibuja la isla pegada a ese borde.
import { useSyncExternalStore } from 'react';
import { motionValue } from 'motion/react';
import { bridge } from './bridge';
import type { Dock } from './shared/ipc';
import { SIDE_CENTER_Y } from './tokens';

export interface DockState {
  dock: Dock;
  /** La estás arrastrando: flota, con las cuatro esquinas redondas. */
  dragging: boolean;
  /** Sube cada vez que se engancha, aunque sea al mismo borde: la isla vuelve a asomar. */
  seq: number;
}

let current: DockState = { dock: 'top', dragging: false, seq: 0 };
const listeners = new Set<() => void>();
const set = (next: DockState) => {
  current = next;
  listeners.forEach((l) => l());
};

export const dock = {
  get: () => current,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  /** Empieza el arrastre: desde aquí la ventana sigue al ratón hasta que sueltes. */
  grab() {
    if (current.dragging) return;
    set({ ...current, dragging: true });
    bridge.startMove();
  },
};

export const useDock = () => useSyncExternalStore(dock.subscribe, dock.get);

bridge.onDock((d) => set({ dock: d, dragging: false, seq: current.seq + 1 }));
void bridge.getDock().then((d) => d && d !== current.dock && set({ ...current, dock: d }));

// Solo desarrollo: enganchar sin arrastrar en las pruebas automáticas.
if (import.meta.env.DEV)
  (window as unknown as { __islaDock: unknown }).__islaDock = (d: Dock, dragging = false) =>
    set({ dock: d, dragging, seq: current.seq + (dragging ? 0 : 1) });

/** Centro superior de la isla dentro de la ventana: el (0, 0) de las coordenadas de layout.ts. */
export const originX = motionValue(typeof window === 'undefined' ? 0 : window.innerWidth / 2);
export const originY = motionValue(0);

export function placeOrigin(d: Dock, w: number, h: number) {
  originX.set(d === 'left' ? w / 2 : d === 'right' ? window.innerWidth - w / 2 : window.innerWidth / 2);
  originY.set(d === 'top' ? 0 : SIDE_CENTER_Y - h / 2);
}
