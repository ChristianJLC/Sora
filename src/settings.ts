// Ajustes del usuario (los guarda el proceso principal). Aquí, una copia para leerlos al
// vuelo desde los componentes y desde el código que no es React (sonidos, efectos).
import { useSyncExternalStore } from 'react';
import { bridge } from './bridge';
import { DEFAULT_SETTINGS, type Settings } from './shared/ipc';

let current: Settings = { ...DEFAULT_SETTINGS };
const listeners = new Set<() => void>();

function set(next: Settings) {
  current = next;
  listeners.forEach((l) => l());
}

void bridge.getSettings().then((s) => s && set({ ...DEFAULT_SETTINGS, ...s }));
bridge.onSettings((s) => set({ ...DEFAULT_SETTINGS, ...s }));

export const settings = {
  get: () => current,
  /** Cambia y guarda. Se aplica al instante; el proceso principal confirma. */
  update(patch: Partial<Settings>) {
    set({ ...current, ...patch });
    bridge.setSettings(patch);
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

export function useSettings() {
  return useSyncExternalStore(settings.subscribe, settings.get);
}

/** ¿Animaciones reducidas? (para efectos disparados fuera de React). */
export const reducedMotion = () => current.reducedMotion;
