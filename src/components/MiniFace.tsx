import { useEffect } from 'react';
import { animate, motion, useMotionValue } from 'motion/react';
import { squirclePath } from './shape';
import { LIFE, MINI } from '../tokens';

const VW = 10;
const VH = VW * MINI.aspect;
const BODY = squirclePath(VW, VH, 4);
const EYE_Y = VH * 0.56;
const random = ([min, max]: readonly [number, number]) => min + Math.random() * (max - min);
const ownBox = { transformBox: 'fill-box', transformOrigin: '50% 50%' } as const;

/**
 * Cada mini personaje tiene su propio ritmo: de vez en cuando mira a otro lado
 * (o vuelve al frente) y parpadea. Solo temporizadores; entre gesto y gesto no gasta nada.
 */
function useMiniLife(alive: boolean) {
  const lookX = useMotionValue(0);
  const lookY = useMotionValue(0);
  const blink = useMotionValue(1);

  useEffect(() => {
    if (!alive) return;
    const timers: number[] = [];
    const look = () => {
      const center = Math.random() < 0.35;
      const a = Math.random() * Math.PI * 2;
      // Rápido y sin rebote largo: cuanto antes se asienta, antes deja de redibujar.
      const spring = { type: 'spring', stiffness: 420, damping: 34, restDelta: 0.02, restSpeed: 0.5 } as const;
      animate(lookX, center ? 0 : Math.cos(a) * 1.1, spring);
      animate(lookY, center ? 0 : Math.sin(a) * 0.55, spring);
      timers.push(window.setTimeout(look, random(LIFE.miniLookMs)));
    };
    const doBlink = () => {
      animate(blink, [1, 0.1, 1], { duration: LIFE.blinkS, times: [0, 0.5, 1] });
      timers.push(window.setTimeout(doBlink, random(LIFE.miniBlinkMs)));
    };
    // Arranques desfasados para que no se muevan todos a la vez.
    timers.push(window.setTimeout(look, random([300, 2500])));
    timers.push(window.setTimeout(doBlink, random([800, 4000])));
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [alive, lookX, lookY, blink]);

  return { lookX, lookY, blink };
}

/** Mini personaje de color (misma forma que el personaje) con sus dos ojitos. `size` es el ancho. */
export function MiniFace({ color, size = 10, alive = true }: { color: string; size?: number; alive?: boolean }) {
  const { lookX, lookY, blink } = useMiniLife(alive);
  return (
    <svg width={size} height={size * MINI.aspect} viewBox={`0 0 ${VW} ${VH}`} aria-hidden style={{ display: 'block', flex: 'none' }}>
      <path d={BODY} fill={color} />
      <motion.g style={{ x: lookX, y: lookY }}>
        <motion.g style={{ ...ownBox, scaleY: blink }}>
          <ellipse cx="3.9" cy={EYE_Y} rx="0.7" ry="1.05" fill="#0B0B10" />
          <ellipse cx="6.1" cy={EYE_Y} rx="0.7" ry="1.05" fill="#0B0B10" />
        </motion.g>
      </motion.g>
    </svg>
  );
}
