import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { cardStyle } from './common';
import { contentIn, contentOut } from '../presets';
import { NAP_SPOT, PLAY_AREA, toFrame } from '../../layout';
import { TIMING } from '../../tokens';

const C = toFrame(NAP_SPOT);
/** Estrellas: posición en el marco, tamaño y desfase del parpadeo. */
const STARS = [
  [146, 14, 1.6, 0], [163, 33, 1.2, 1.2], [184, 11, 1.2, 2.1], [205, 26, 1.7, 0.6], [226, 9, 1.1, 1.7], [152, 41, 1.2, 2.6],
  [398, 12, 1.3, 0.9], [416, 34, 1.6, 2.3], [438, 17, 1.2, 0.3], [452, 39, 1.3, 1.5], [382, 40, 1.1, 0.2], [500, 11, 1.2, 2.8],
] as const;

/** El cielo de la siesta: luna, estrellas, nubes que pasan y la almohada. Va detrás de Sora. */
export function NapPanel({ delay }: { delay: number }) {
  return (
    <motion.div {...contentIn(delay)}>
      <div className="card nap-sky" style={cardStyle(PLAY_AREA)}>
        <svg className="nap-moon" width="28" height="28" viewBox="0 0 46 46" aria-hidden>
          <path d="M30 4 A20 20 0 1 0 42 31 A16.5 16.5 0 0 1 30 4Z" fill="#FFE9B0" />
          <circle cx="16" cy="27" r="2.6" fill="#F3D68C" />
          <circle cx="24" cy="36" r="1.8" fill="#F3D68C" />
          <circle cx="13" cy="17" r="1.5" fill="#F3D68C" />
        </svg>
        <span className="nap-cloud" style={{ top: 12, animationDuration: '46s', animationDelay: '-12s' }} />
        <span className="nap-cloud is-small" style={{ top: 29, animationDuration: '62s', animationDelay: '-40s' }} />
      </div>
      {STARS.map(([x, y, size, wait]) => (
        <span key={`${x}-${y}`} className="nap-star" style={{ left: x, top: y, width: size, height: size, animationDelay: `-${wait}s` }} />
      ))}
      <svg className="nap-pillow" width="66" height="31" viewBox="0 0 132 62" style={{ left: C.x - 33, top: C.y - 15 }} aria-hidden>
        <path d="M10 9 Q66 -3 122 9 Q132 11 128 24 Q124 34 128 47 Q130 58 118 57 Q66 63 14 57 Q2 58 4 47 Q8 34 4 24 Q0 11 10 9Z" fill="#CFC8F4" />
        <path d="M18 15 Q66 5 114 15" stroke="#E6E1FF" strokeWidth="3" strokeLinecap="round" fill="none" opacity="0.8" />
      </svg>
    </motion.div>
  );
}

const DREAMS = ['pelota', 'nota', 'corazón', 'pez'] as const;

function Dream({ kind }: { kind: (typeof DREAMS)[number] }) {
  switch (kind) {
    case 'pelota':
      return (
        <>
          <circle cx="12" cy="12" r="8" fill="#F09A37" />
          <path d="M5 9 Q12 13 19 9 M5 15 Q12 11 19 15" stroke="#FFE0B0" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        </>
      );
    case 'nota':
      return (
        <g fill="#30B566">
          <path d="M8 6.2 L20 3.4 V7.4 L8 10.2Z" />
          <path d="M8 6.2 H10 V18 H8Z M18 3.9 H20 V15.6 H18Z" />
          <ellipse cx="6.9" cy="18" rx="3.3" ry="2.6" transform="rotate(-18 6.9 18)" />
          <ellipse cx="16.9" cy="15.6" rx="3.3" ry="2.6" transform="rotate(-18 16.9 15.6)" />
        </g>
      );
    case 'corazón':
      return <path d="M12 19.5 C2 12.5 4.5 5 9 5 C10.8 5 12 6.4 12 7.4 C12 6.4 13.2 5 15 5 C19.5 5 22 12.5 12 19.5Z" fill="#E5608A" />;
    case 'pez':
      return (
        <>
          <path d="M3 12 Q10 4 17 12 Q10 20 3 12Z M16 12 L22 7.5 V16.5Z" fill="#2F6FED" />
          <circle cx="7.6" cy="11" r="1.1" fill="#fff" />
        </>
      );
  }
}

/** Lo que va por delante de Sora: el gorro, la manta, las "z" y lo que está soñando. */
export function NapFront() {
  const [dream, setDream] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setDream((d) => (d + 1) % DREAMS.length), 5000);
    return () => window.clearInterval(timer);
  }, []);
  const late = (delay: number) => ({
    initial: { opacity: 0, y: 6 },
    animate: { opacity: 1, y: 0, transition: { delay, duration: 0.35 } },
  });
  return (
    <motion.div className="nap-front" exit={contentOut}>
      <motion.svg className="nap-cap" width="33" height="22" viewBox="0 0 66 44" style={{ left: C.x - 13.5, top: C.y - 28 }} {...late(TIMING.contentDelay + 0.35)} aria-hidden>
        <path d="M7 31 Q14 3 34 5 Q53 7 58 27 Q46 17 45 31 Q26 25 7 31Z" fill="#7257F5" />
        <path d="M21 11 Q30 17 32 27 M37 6 Q42 13 43 23" stroke="#9D8BFA" strokeWidth="2.6" fill="none" strokeLinecap="round" />
        <path d="M6 33 Q26 26 47 33" stroke="#F7B7D0" strokeWidth="7" fill="none" strokeLinecap="round" />
        <circle cx="58" cy="30" r="5.5" fill="#F7B7D0" />
      </motion.svg>

      <motion.div className="nap-blanket" style={{ left: C.x - 37, top: C.y + 6, width: 74, height: PLAY_AREA.y + PLAY_AREA.h - (C.y + 6), overflow: 'hidden' }} {...late(TIMING.contentDelay + 0.1)}>
        <svg width="74" height="23" viewBox="0 0 148 46" aria-hidden>
          <path d="M6 14 Q74 -8 142 14 Q148 16 147 30 V46 H1 V30 Q0 16 6 14Z" fill="#4B3FB5" />
          <path d="M7 15 Q74 -7 141 15" stroke="#EDE9FF" strokeWidth="7" strokeLinecap="round" fill="none" />
          {[[24, 30], [52, 23], [80, 32], [106, 24], [128, 34], [38, 41], [66, 41], [98, 41]].map(([x, y]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r="2" fill="#8F82F0" />
          ))}
        </svg>
      </motion.div>

      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="zzz nap-z"
          style={{ left: C.x - 33 - i * 11, top: C.y - 14 - i * 6, fontSize: 8 + i * 2.5 }}
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, 0.95, 0.95, 0], y: [3, 0, -1, -3], x: [0, -1, 1, 0], rotate: -10 }}
          transition={{ duration: 3, delay: 0.9 + i * 0.5, times: [0, 0.25, 0.7, 1], repeat: Infinity, repeatDelay: 0.6 }}
        >
          z
        </motion.span>
      ))}

      <motion.div className="nap-dream" style={{ left: C.x + 25, top: C.y - 25 }} {...late(1.3)}>
        <svg width="64" height="41" viewBox="0 0 112 72" aria-hidden>
          <circle cx="8" cy="62" r="3" fill="#F1EEFF" opacity="0.9" />
          <circle cx="19" cy="52" r="4.6" fill="#F1EEFF" opacity="0.93" />
          <path d="M40 50 Q26 50 27 38 Q21 27 33 22 Q36 9 50 12 Q60 2 72 11 Q87 8 89 21 Q101 26 95 38 Q95 50 81 49 Q71 57 60 50 Q50 57 40 50Z" fill="#F1EEFF" opacity="0.96" />
        </svg>
        <AnimatePresence mode="wait">
          <motion.svg
            key={DREAMS[dream]}
            className="nap-dream-icon"
            width="17"
            height="17"
            viewBox="0 0 24 24"
            initial={{ opacity: 0, scale: 0.5 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.5 }}
            transition={{ duration: 0.3 }}
            aria-hidden
          >
            <Dream kind={DREAMS[dream]} />
          </motion.svg>
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
}
