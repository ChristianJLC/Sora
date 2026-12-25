// Solo desarrollo: al guardar este archivo con una acción, Sora la hace al momento en la app
// abierta (Vite vuelve a ejecutar solo este módulo, sin recargar la isla).
const action = ''; // 'run' | 'crash' | 'nap' | 'play'

const bored = (window as unknown as { __islaBored?: { run(crash: boolean): void; nap(): void; play(): void } }).__islaBored;
const actions: Record<string, () => void> = {
  run: () => bored?.run(false),
  crash: () => bored?.run(true),
  nap: () => bored?.nap(),
  play: () => bored?.play(),
};
actions[action]?.();

import.meta.hot?.accept();

export {};
