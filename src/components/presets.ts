import type { MotionProps } from 'motion/react';
import { BLUR_IN, EASE_OUT, RISE_IN, TIMING } from '../tokens';

/** Entrada del contenido: opacidad 0→1, desenfoque 6→0 px y 4 px de desplazamiento. */
export function contentIn(delay = 0): MotionProps {
  return {
    initial: { opacity: 0, filter: `blur(${BLUR_IN}px)`, y: RISE_IN },
    animate: {
      opacity: 1,
      filter: 'blur(0px)',
      y: 0,
      transition: { duration: TIMING.contentIn, ease: EASE_OUT, delay },
    },
  };
}

/** Salida del contenido: se funde a negro con desenfoque. */
export const contentOut: MotionProps['exit'] = {
  opacity: 0,
  filter: `blur(${BLUR_IN}px)`,
  transition: { duration: TIMING.contentOut, ease: 'easeIn' },
};
