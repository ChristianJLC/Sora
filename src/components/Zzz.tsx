import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { characterFx } from '../fx';
import { characterAt } from '../drop';

/** Tres "z" que salen de Sora mientras echa la siesta en la isla cerrada. */
export function Zzz({ side }: { side: boolean }) {
  const [burst, setBurst] = useState<{ id: number; x: number; y: number } | null>(null);
  useEffect(
    () =>
      characterFx.on((kind) => {
        if (kind === 'zzz') setBurst((b) => ({ id: (b?.id ?? 0) + 1, x: characterAt.x.get(), y: characterAt.y.get() }));
        else setBurst(null); // se despertó
      }),
    [],
  );
  if (!burst) return null;
  // De lado no caben a su derecha: bajan por la isla.
  const from = side ? { x: burst.x - 3, y: burst.y + 9 } : { x: burst.x + 13, y: burst.y - 3 };
  const step = side ? { x: 2, y: 11 } : { x: 9, y: -3 };
  return (
    <>
      {[0, 1, 2].map((i) => (
        <motion.span
          key={`${burst.id}-${i}`}
          className="zzz"
          style={{ left: `calc(50% + ${from.x + step.x * i}px)`, top: from.y + step.y * i, fontSize: 7 + i * 1.5, lineHeight: 1 }}
          initial={{ opacity: 0, y: 3 }}
          animate={{ opacity: [0, 0.9, 0.9, 0], y: [3, 0, -1, -3] }}
          transition={{ duration: 2.4, delay: i * 0.45, times: [0, 0.25, 0.7, 1] }}
        >
          z
        </motion.span>
      ))}
    </>
  );
}
