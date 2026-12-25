import { useEffect } from 'react';
import { AnimatePresence, animate, motion, useMotionValue, type MotionValue } from 'motion/react';
import { cheek, eyeShape, eyeX, EYE_Y, spiralPath, type Side } from './geometry';
import { CHEEK, COLOR, LIFE } from '../../tokens';
import type { Expression } from '../../state/machine';

const SIDES: Side[] = [-1, 1];
// Un poco más separadas que los ojos normales: son más grandes.
const SPIRALS = SIDES.map((s) => spiralPath(eyeX(s) + s * 0.9, EYE_Y));
const random = ([min, max]: readonly [number, number]) => min + Math.random() * (max - min);
/** Centra las transformaciones de un grupo SVG en su propia caja. */
const ownBox = { transformBox: 'fill-box', transformOrigin: '50% 50%' } as const;

/** Parpadeo automático: solo con la expresión normal, cada 2.5 a 5 s al azar. */
function useBlink(expression: Expression) {
  const blink = useMotionValue(1);
  useEffect(() => {
    if (expression !== 'normal') {
      blink.set(1);
      return;
    }
    let timer: number;
    const schedule = () => {
      timer = window.setTimeout(() => {
        animate(blink, [1, 0.1, 1], { duration: LIFE.blinkS, times: [0, 0.5, 1], ease: 'easeInOut' });
        schedule();
      }, random(LIFE.blinkEveryMs));
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, [expression, blink]);
  return blink;
}

export function Eyes({
  expression,
  gazeX,
  gazeY,
}: {
  expression: Expression;
  gazeX: MotionValue<number>;
  gazeY: MotionValue<number>;
}) {
  const blink = useBlink(expression);
  const dizzy = expression === 'dizzy';
  const t = { duration: LIFE.expressionS, ease: 'easeOut' } as const;

  return (
    <>
      <motion.g style={{ x: gazeX, y: gazeY }}>
        <motion.g style={{ ...ownBox, scaleY: blink }}>
          {SIDES.map((side) => {
            const shape = eyeShape(expression, side);
            return (
              <motion.path
                key={side}
                fill="none"
                stroke={COLOR.eye}
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={false}
                animate={{ d: shape.d, strokeWidth: shape.strokeWidth, opacity: shape.opacity }}
                transition={t}
              />
            );
          })}
        </motion.g>
      </motion.g>

      <AnimatePresence>
        {dizzy && (
          <motion.g key="dizzy" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={t}>
            {SIDES.map((side, i) => (
              <motion.path
                key={side}
                d={SPIRALS[i]}
                fill="none"
                stroke={COLOR.eye}
                strokeWidth={1.3}
                strokeLinecap="round"
                style={ownBox}
                animate={{ rotate: 360 }}
                transition={{ duration: LIFE.spiralTurnS, ease: 'linear', repeat: Infinity }}
              />
            ))}
            {SIDES.map((side) => (
              <ellipse key={`c${side}`} {...cheek(side)} fill={CHEEK} opacity={0.75} />
            ))}
          </motion.g>
        )}
      </AnimatePresence>
    </>
  );
}
