import { motion } from 'motion/react';
import { MiniFace } from './MiniFace';
import { COMPACT_GRID, SIDE_COMPACT_GRID } from '../layout';
import { COLOR, LAYOUT, TIMING } from '../tokens';

const ORDER = [COLOR.mini.orange, COLOR.mini.purple, COLOR.mini.red, COLOR.mini.blue];

/** Cuadrícula 2x2 de mini personajes de la isla compacta. Aparece al final del cierre. */
export function CompactGrid({ side }: { side: boolean }) {
  const { w, h, cx, cy } = side ? SIDE_COMPACT_GRID : COMPACT_GRID;
  return (
    <motion.div
      className="compact-grid"
      style={{
        left: `calc(50% + ${cx - w / 2}px)`,
        top: cy - h / 2,
        width: w,
        height: h,
        gap: LAYOUT.miniGap,
      }}
      initial={{ opacity: 0, scale: 0.7 }}
      animate={{ opacity: 1, scale: 1, transition: { delay: TIMING.gridDelay, duration: 0.18, ease: 'easeOut' } }}
      exit={{ opacity: 0, scale: 0.7, transition: { duration: 0.08 } }}
    >
      {ORDER.map((c) => (
        <MiniFace key={c} color={c} size={LAYOUT.miniSize} />
      ))}
    </motion.div>
  );
}
