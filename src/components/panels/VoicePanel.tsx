import { AnimatePresence, motion, useSpring, useTransform, type MotionValue } from 'motion/react';
import { contentIn } from '../presets';
import { toFrame, VOICE_TEXT } from '../../layout';
import { useSettings } from '../../settings';
import { useIsland } from '../../state/store';
import type { Voice } from '../../state/machine';
import { ISLAND, VOICE_BARS } from '../../tokens';
import { micLevel } from '../../voice/level';

const B = VOICE_BARS;
const BARS_W = B.w * 3 + B.gap * 2;
/** Borde izquierdo de la isla de voz, en coordenadas del marco de contenido. */
const LEFT = toFrame({ x: -ISLAND.voice.w / 2, y: 0 }).x;
const TEXT_X = LEFT + VOICE_TEXT.x;
const BARS_X = LEFT + ISLAND.voice.w - B.inset - BARS_W;

/** Cuánto responde cada pastilla a la voz (la del centro, más): así no se mueven iguales. */
const GAIN = [0.8, 1.15, 0.9];

/** Una pastilla que crece con tu voz mientras te escucha. */
function LiveBar({ level, i }: { level: MotionValue<number>; i: number }) {
  const height = useTransform(level, (l) => B.min + (B.max - B.min) * Math.min(1, 0.1 + l * GAIN[i]));
  return <motion.span className="voice-bar" style={{ height, width: B.w, background: B.color }} />;
}

/** Pastillas: con tu voz (escuchando), en ola (pensando) o quietas (resultado). */
function Bars({ phase, tone }: { phase: Voice['phase']; tone: string | undefined }) {
  const { reducedMotion } = useSettings();
  const level = useSpring(micLevel, { stiffness: 420, damping: 26 });
  const busy = phase === 'transcribing' || phase === 'acting';
  const color = tone === 'fail' ? '#6b6b75' : B.color;
  return (
    <div className="voice-bars" style={{ left: BARS_X, top: (ISLAND.voice.h - B.max) / 2, width: BARS_W, height: B.max, gap: B.gap }}>
      {[0, 1, 2].map((i) =>
        phase === 'listening' ? (
          <LiveBar key={`live${i}`} level={level} i={i} />
        ) : (
          <motion.span
            key={`still${i}`}
            className="voice-bar"
            style={{ width: B.w, background: color }}
            initial={{ height: B.min }}
            animate={
              busy && !reducedMotion
                ? { height: [B.min, B.max * 0.62, B.min] }
                : { height: tone === 'ok' ? B.min + 4 : B.min }
            }
            transition={
              busy && !reducedMotion
                ? { duration: 0.75, repeat: Infinity, ease: 'easeInOut', delay: i * 0.13 }
                : { type: 'spring', stiffness: 400, damping: 28 }
            }
          />
        ),
      )}
    </div>
  );
}

const TONE_COLOR = { hint: '#9b9ba6', heard: '#f2f2f5', ok: '#c9f7d6', fail: '#ffb0b2', reply: '#f2f2f5' } as const;

/** Vista de voz: Sora a la izquierda, lo que oyó (o qué hizo) en medio, y las pastillas. */
export function VoicePanel({ delay }: { delay: number }) {
  const { voice } = useIsland();
  const view = voice.view;
  const reply = view?.tone === 'reply';
  return (
    <motion.div className="voice-panel" {...contentIn(delay)}>
      <div
        className={`voice-text${reply ? ' voice-reply' : ''}`}
        style={{ left: TEXT_X, width: reply ? VOICE_TEXT.replyW : BARS_X - TEXT_X - 10, height: view?.h ?? ISLAND.voice.h }}
      >
        <AnimatePresence mode="wait" initial={false}>
          {view && (
            <motion.span
              key={view.text}
              style={{ color: TONE_COLOR[view.tone] }}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
            >
              {view.text}
            </motion.span>
          )}
        </AnimatePresence>
      </div>
      {!reply && <Bars phase={voice.phase} tone={view?.tone} />}
    </motion.div>
  );
}
