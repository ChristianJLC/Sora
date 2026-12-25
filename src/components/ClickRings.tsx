import { motion } from 'motion/react';
import { TIMING } from '../tokens';

export interface Ring {
  id: number;
  /** Punto del clic en CSS, medido desde lo que no se mueve al crecer la isla (depende del borde). */
  left: string;
  top: string;
}

const SIZE = 34;

/** Aro blanco fino que nace en el punto del clic y se desvanece en 400 ms. */
export function ClickRings({ rings, onDone }: { rings: Ring[]; onDone: (id: number) => void }) {
  return (
    <>
      {rings.map((r) => (
        <motion.div
          key={r.id}
          className="click-ring"
          style={{ left: r.left, top: r.top, marginLeft: -SIZE / 2, marginTop: -SIZE / 2, width: SIZE, height: SIZE }}
          initial={{ scale: 0.25, opacity: 0.7 }}
          animate={{ scale: 1, opacity: 0 }}
          transition={{ duration: TIMING.ring, ease: [0.2, 0.6, 0.3, 1] }}
          onAnimationComplete={() => onDone(r.id)}
        />
      ))}
    </>
  );
}
