import { motion, type MotionProps } from 'motion/react';
import { BH, BW } from './geometry';
import { LIFE, SPRING } from '../../tokens';
import type { Gesture } from '../../state/machine';

const REST_DEG = -28;
const W = LIFE.waveDeg;
/** ±20° alrededor del reposo, 3 veces. */
const WAVE_KEYS = [REST_DEG, REST_DEG - W, REST_DEG + W, REST_DEG - W, REST_DEG + W, REST_DEG - W, REST_DEG + W, REST_DEG];

/**
 * Manos: solo aparecen al saludar. Izquierda, una bolita; derecha, una cápsula inclinada.
 * Viven DETRÁS del cuerpo: al esconderse se meten debajo de él.
 */
export function Hands({ gesture }: { gesture: Gesture }) {
  const out = gesture !== 'none';
  const waving = gesture === 'wave';

  return (
    <>
      <motion.div
        className="hand hand-left"
        style={{ width: 9, height: 9, left: -6, top: BH * 0.66 }}
        initial={false}
        animate={out ? { x: 0, scale: 1, opacity: 1 } : { x: 14, scale: 0.6, opacity: 0 }}
        transition={{ ...SPRING.hands, opacity: { duration: out ? 0.05 : 0.15, delay: out ? 0 : 0.1 } }}
      />
      <motion.div
        className="hand hand-right"
        style={{ width: 14, height: 7, left: BW - 4, top: BH * 0.4, originX: 0, originY: 0.5 }}
        initial={false}
        animate={
          out
            ? { x: 0, scale: 1, opacity: 1, rotate: waving ? WAVE_KEYS : REST_DEG }
            : { x: -14, scale: 0.6, opacity: 0, rotate: 0 }
        }
        transition={{
          ...SPRING.hands,
          opacity: { duration: out ? 0.05 : 0.15, delay: out ? 0 : 0.1 },
          rotate: waving
            ? { duration: LIFE.waveS, ease: 'easeInOut', delay: 0.15 }
            : SPRING.hands,
        }}
      />
    </>
  );
}

/** Inclinación del cuerpo mientras saluda: ±3°, al compás de la mano. */
export function waveTilt(gesture: Gesture): Pick<MotionProps, 'animate' | 'transition'> {
  const t = LIFE.waveTiltDeg;
  return gesture === 'wave'
    ? {
        animate: { rotate: [0, -t, t, -t, t, -t, t, 0] },
        transition: { duration: LIFE.waveS, ease: 'easeInOut', delay: 0.15 },
      }
    : { animate: { rotate: 0 }, transition: SPRING.hands };
}
