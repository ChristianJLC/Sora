import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useTransform } from 'motion/react';
import { contentIn } from '../presets';
import { MiniFace } from '../MiniFace';
import { characterAt } from '../../drop';
import { runFx } from '../../fx';
import { RUN_FLOOR, RUN_GRID, RUN_SPOT, toFrame } from '../../layout';
import { COLOR, MINI } from '../../tokens';

const ORDER = [COLOR.mini.orange, COLOR.mini.purple, COLOR.mini.red, COLOR.mini.blue];
/** Cómo sale volando cada acceso (el de cada esquina, a su manera). */
const FALLS = [
  { x: -16, up: -10, rotate: -160 },
  { x: 20, up: -16, rotate: 220 },
  { x: -6, up: -4, rotate: -110 },
  { x: 14, up: -7, rotate: 150 },
];

interface Puff {
  id: number;
  x: number;
  dir: 1 | -1;
  big: boolean;
  lift: number;
}

/** Sora corre por la isla: el suelo, los accesos que puede tirar, el humo y la gota de sudor. */
export function RunPanel({ delay }: { delay: number }) {
  const [fallen, setFallen] = useState(false);
  const [sweat, setSweat] = useState(false);
  const [puffs, setPuffs] = useState<Puff[]>([]);
  const seq = useRef(0);
  useEffect(
    () =>
      runFx.on((e) => {
        if (e.kind === 'crash') setFallen(true);
        if (e.kind === 'restore') setFallen(false);
        if (e.kind === 'sweat') setSweat(e.on);
        if (e.kind === 'puff') {
          const puff = { id: ++seq.current, x: e.x, dir: e.dir, big: e.big, lift: 3 + Math.random() * 7 };
          setPuffs((p) => [...p.slice(-18), puff]);
        }
      }),
    [],
  );
  const sweatX = useTransform(characterAt.x, (x) => toFrame({ x, y: 0 }).x + 21);
  const cell = { w: RUN_GRID.size, h: RUN_GRID.size * MINI.aspect };
  const grid = toFrame({ x: RUN_GRID.x, y: RUN_GRID.y });

  return (
    <motion.div className="run-panel" {...contentIn(delay)}>
      {ORDER.map((color, i) => {
        const f = FALLS[i];
        return (
          <motion.div
            key={color}
            className="run-mini"
            style={{ left: grid.x + (i % 2) * (cell.w + RUN_GRID.gap), top: grid.y + Math.floor(i / 2) * (cell.h + RUN_GRID.gap) }}
            initial={false}
            animate={
              fallen
                ? { x: [0, f.x * 0.6, f.x], y: [0, f.up, 60], rotate: [0, f.rotate * 0.4, f.rotate], scale: 1, opacity: [1, 1, 1] }
                : { x: 0, y: 0, rotate: 0, scale: [0, 1.25, 1], opacity: 1 }
            }
            transition={
              fallen
                ? { duration: 0.75, delay: i * 0.05, times: [0, 0.3, 1], ease: ['easeOut', 'easeIn'] }
                : { x: { duration: 0 }, y: { duration: 0 }, rotate: { duration: 0 }, opacity: { duration: 0 }, scale: { duration: 0.35, delay: i * 0.12 } }
            }
          >
            <MiniFace color={color} size={cell.w} />
          </motion.div>
        );
      })}

      {puffs.map((p) => {
        const size = p.big ? 13 : 8;
        return (
          <motion.span
            key={p.id}
            className="run-puff"
            style={{ left: toFrame({ x: p.x, y: 0 }).x - size / 2, top: RUN_FLOOR - size + 1, width: size, height: size }}
            initial={{ opacity: p.big ? 0.9 : 0.6, scale: 0.5, x: 0, y: 0 }}
            animate={{ opacity: 0, scale: p.big ? 1.9 : 1.4, x: p.dir * (p.big ? 12 : 8), y: -p.lift * (p.big ? 1.8 : 1) }}
            transition={{ duration: p.big ? 0.8 : 0.5, ease: 'easeOut' }}
            onAnimationComplete={() => setPuffs((all) => all.filter((q) => q.id !== p.id))}
          />
        );
      })}

      <AnimatePresence>
        {sweat && (
          <motion.svg
            className="run-sweat"
            width="7"
            height="10"
            viewBox="0 0 7 10"
            style={{ x: sweatX, top: RUN_SPOT.y - 17 }}
            initial={{ opacity: 0, scale: 0 }}
            animate={{ opacity: 1, scale: [0, 1.2, 1], y: [0, 0, 3, 0] }}
            exit={{ opacity: 0, scale: 0 }}
            transition={{ duration: 0.4, y: { duration: 1.1, repeat: Infinity } }}
            aria-hidden
          >
            <path d="M3.5 0.4 C4.6 3 6.6 4.6 6.6 6.6 A3.1 3.1 0 0 1 0.4 6.6 C0.4 4.6 2.4 3 3.5 0.4Z" fill="#7CC4FF" />
          </motion.svg>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
