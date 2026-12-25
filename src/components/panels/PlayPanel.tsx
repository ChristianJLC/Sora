import { motion, useTransform } from 'motion/react';
import { cardStyle } from './common';
import { contentIn } from '../presets';
import { ISLAND, BALL, TIMING } from '../../tokens';
import { PLAY_AREA } from '../../layout';
import { ballTurn, ballX, ballY } from '../../play/ball';

const D = BALL.r * 2;
const HALF = ISLAND.expanded.w / 2;

function Ball() {
  const left = useTransform(ballX, (x) => x + HALF - BALL.r);
  const top = useTransform(ballY, (y) => y - BALL.r);
  // Cuanto más alta, más pequeña y tenue la sombra.
  const height = useTransform(ballY, (y) => Math.min(1, Math.max(0, (PLAY_AREA.floor - BALL.r - y) / 24)));
  const shadowScale = useTransform(height, (h) => 1 - 0.5 * h);
  const shadowOpacity = useTransform(height, (h) => 0.75 - 0.55 * h);
  return (
    <>
      <motion.div
        className="ball-shadow"
        style={{ x: left, top: PLAY_AREA.floor - 1, width: D, scale: shadowScale, opacity: shadowOpacity }}
      />
      <motion.div className="play-ball" style={{ x: left, y: top, width: D, height: D }}>
        <motion.svg width={D} height={D} viewBox="0 0 18 18" style={{ rotate: ballTurn }} aria-hidden>
          <circle cx="9" cy="9" r="9" fill={BALL.color} />
          <path d="M1.2 5 Q9 9.5 16.8 5 M1.2 13 Q9 8.5 16.8 13" stroke={BALL.stripe} strokeWidth="1.9" fill="none" strokeLinecap="round" />
          <circle cx="6" cy="4.6" r="1.5" fill="#fff" opacity="0.55" />
        </motion.svg>
      </motion.div>
    </>
  );
}

/** Sora juega a la pelota. Es cosa suya: solo se mira. */
export function PlayPanel({ delay }: { delay: number }) {
  return (
    <>
      <motion.div className="card play-card" style={cardStyle(PLAY_AREA)} {...contentIn(delay)} />
      <motion.div className="play-layer" {...contentIn(delay + TIMING.stagger)}>
        <Ball />
      </motion.div>
    </>
  );
}
