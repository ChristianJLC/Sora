// Volumen del micrófono en vivo (0 = silencio, 1 = voz fuerte), para que las ondas de
// "escuchando" se muevan con tu voz. Es un valor de motion: cambiarlo no repinta React.
import { motionValue } from 'motion/react';

export const micLevel = motionValue(0);

/** Calcula el nivel de un tramo de 80 ms (enteros de 16 bits). */
export function setMicLevel(chunk: Int16Array) {
  let sum = 0;
  for (let i = 0; i < chunk.length; i++) sum += chunk[i] * chunk[i];
  const rms = Math.sqrt(sum / chunk.length);
  // Escala logarítmica, como el oído: ~200 (habitación) → 0, ~5000 (voz cerca) → 1.
  micLevel.set(Math.min(1, Math.max(0, (Math.log10(rms + 1) - 2.3) / 1.4)));
}
