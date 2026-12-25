// Efectos puntuales: no son estado (no "están", ocurren). Las escenas los disparan y
// los componentes que los dibujan escuchan.

type Listener<T> = (event: T) => void;

function emitter<T>() {
  const listeners = new Set<Listener<T>>();
  return {
    emit(event: T) {
      listeners.forEach((l) => l(event));
    },
    on(listener: Listener<T>) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** Animaciones de un instante del personaje. Siempre vuelven a la forma exacta. */
export type CharacterFx =
  /** Cae estirado y se asienta aplastándose un poco (saludo). */
  | 'drop'
  /** Salto con giro completo de 360° (terminado). */
  | 'spin'
  /** Se traga algo: se aplasta (1.12 x 0.88) y rebota. */
  | 'gulp'
  /** Mastica dos veces. */
  | 'chew'
  /** Golpe: se aplasta (1.2 x 0.7) en 80 ms, rebota, y un halo morado se enciende detrás. */
  | 'hit'
  /** Marca roja de enojo (estilo manga) arriba a la derecha, un momento. */
  | 'anger'
  /** Saltito. */
  | 'hop'
  /** Un paso (corriendo o andando). */
  | 'step'
  /** Frena en seco yendo a un lado: se echa hacia atrás. */
  | 'brake-right'
  | 'brake-left'
  /** Tiembla de los nervios. */
  | 'shiver'
  /** Se estira hacia arriba, despacio (bostezo). */
  | 'stretch'
  /** Unas "z" que suben mientras duerme la siesta. */
  | 'zzz';

export const characterFx = emitter<CharacterFx>();

/** Ráfagas de partículas, en coordenadas del marco de contenido (640 de ancho, desde arriba a la izquierda). */
export interface Burst {
  kind: 'rings' | 'sparks';
  x: number;
  y: number;
}

export const particleFx = emitter<Burst>();

/** Lo que pasa a su alrededor cuando corre (lo dibuja RunPanel). x: desde el centro de la isla. */
export type RunFx =
  | { kind: 'puff'; x: number; dir: 1 | -1; big: boolean }
  | { kind: 'crash' }
  | { kind: 'restore' }
  | { kind: 'sweat'; on: boolean };
export const runFx = emitter<RunFx>();

/** Efectos de toda la isla. */
export type IslandFx = 'shake';
export const islandFx = emitter<IslandFx>();
