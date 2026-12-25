import { motion, useTransform } from 'motion/react';
import { originX, originY } from '../dock';
import { fileOpacity, fileScale, fileX, fileY } from '../drop';

const W = 26;
const H = 32;

/** Dibujo de un documento: hoja blanca con la esquina doblada y una franja roja. */
export function DocGlyph({ width = W }: { width?: number }) {
  return (
    <svg width={width} height={(width * H) / W} viewBox={`0 0 ${W} ${H}`} aria-hidden style={{ display: 'block' }}>
      <path d="M4 1h12l9 9v18a3 3 0 0 1-3 3H4a3 3 0 0 1-3-3V4a3 3 0 0 1 3-3Z" fill="#F4F4F7" />
      <path d="M16 1v6a3 3 0 0 0 3 3h6" fill="#D9D9E0" />
      <rect x="6" y="18" width="14" height="4" rx="2" fill="#E5484D" />
    </svg>
  );
}

/**
 * Nuestro propio icono del archivo. Solo se ve en la demo (simula el arrastre) y al caer
 * en la boca tras soltarlo: durante un arrastre real, Windows ya dibuja el suyo.
 * Vive fuera de la isla para poder verse también por debajo de ella.
 */
export function FileIcon() {
  const sum = ([a, b]: number[]) => a + b;
  const x = useTransform([fileX, originX], sum);
  const y = useTransform([fileY, originY], sum);
  return (
    <motion.div
      className="file-icon"
      style={{ x, y, opacity: fileOpacity, scale: fileScale, marginLeft: -W / 2, marginTop: -H / 2 }}
    >
      <DocGlyph />
    </motion.div>
  );
}
