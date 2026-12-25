import { useSyncExternalStore } from 'react';
import { initialState, transition, type IslandEvent, type IslandState } from './machine';

type Listener = () => void;

function createIslandStore() {
  let state = initialState;
  const listeners = new Set<Listener>();

  return {
    getState: () => state,
    send(event: IslandEvent) {
      const next = transition(state, event);
      if (next === state) return;
      state = next;
      if (import.meta.env.DEV) console.log(`[isla] ${event.type} -> ${next.mode}/${next.panel} ${next.status} ${next.expression} ${next.gesture}`);
      listeners.forEach((l) => l());
    },
    subscribe(listener: Listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export const island = createIslandStore();

// Solo desarrollo: permite manejar la isla desde la consola o desde pruebas automáticas.
if (import.meta.env.DEV) (window as unknown as { __isla: typeof island }).__isla = island;

export function useIsland(): IslandState {
  return useSyncExternalStore(island.subscribe, island.getState);
}
