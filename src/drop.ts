// Valores que cambian a cada cuadro durante la escena E (comer un archivo). No pasan por
// la máquina de estados (serían 60 eventos por segundo): son valores de movimiento que
// el personaje y el icono del archivo leen directamente.
import { motionValue } from 'motion/react';

/** Posición del archivo arrastrado, en coordenadas de la isla (x desde el centro). */
export const fileX = motionValue(Number.NaN);
export const fileY = motionValue(Number.NaN);
/** Dibujamos nuestro propio icono (demo, o al caer en la boca tras soltarlo). 0–1. */
export const fileOpacity = motionValue(0);
export const fileScale = motionValue(1);

/** Cuánto persigue el personaje al archivo: desplazamiento horizontal deseado desde su reposo. */
export const chaseTarget = motionValue(0);
/** Apertura de la boca, 0–1 (crece con la cercanía del archivo). */
export const mouthOpen = motionValue(0);

/** Dónde está el personaje de verdad ahora (lo publica el propio personaje). */
export const characterAt = { x: motionValue(0), y: motionValue(0), scale: motionValue(1) };
