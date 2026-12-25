import { useEffect } from 'react';
import { animate, motion, useMotionValue, useSpring, useTransform, useVelocity, type MotionValue } from 'motion/react';
import { Badge } from './Badge';
import { Eyes } from './Eyes';
import { Hands, waveTilt } from './Hands';
import { useSettings, reducedMotion } from '../../settings';
import type { MotionProps } from 'motion/react';
import { BH, BW } from './geometry';
import { squirclePath } from '../shape';
import { cursorX, cursorY, lookX, lookY } from '../../cursor';
import { originX, originY } from '../../dock';
import { characterFx } from '../../fx';
import { characterAt, chaseTarget, mouthOpen } from '../../drop';
import { COLOR, HITS, LIFE, SPRING, STATUS_COLOR } from '../../tokens';
import type { CharacterTarget } from '../../layout';
import type { Expression, Gesture, Status } from '../../state/machine';

const BODY = squirclePath(BW, BH);
const TINTED = Object.keys(STATUS_COLOR) as (keyof typeof STATUS_COLOR)[];
/** Distancia mínima entre el personaje y el borde de la isla. */
const EDGE = 5;

/** Hacia dónde miran los ojos: hacia el cursor, hasta 4 px, menos cuanto más cerca está. */
function gaze(cursorAtX: number, cursorAtY: number, px: number, py: number, on: number): [number, number] {
  // Si está pendiente de algo (la pelota), mira eso.
  const look = Number.isFinite(lookX.get());
  const cx = look ? originX.get() + lookX.get() : cursorAtX;
  const cy = look ? originY.get() + lookY.get() : cursorAtY;
  if (!on || !Number.isFinite(cx)) return [0, 0];
  const dx = cx - (originX.get() + px);
  const dy = cy - (originY.get() + py);
  const d = Math.hypot(dx, dy);
  if (d < 1) return [0, 0];
  const k = Math.min(1, d / LIFE.gazeReach) * LIFE.gazeMax;
  const gy = (dy / d) * k;
  return [(dx / d) * k, Math.max(-LIFE.gazeMaxY, Math.min(LIFE.gazeMaxY, gy))];
}

/** Marca de enojo estilo manga: cuatro trazos curvos en cruz. */
function AngerMark() {
  const arc = 'M2.2 6.4 Q6 6 6.4 2.2';
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      {[0, 90, 180, 270].map((deg) => (
        <path
          key={deg}
          d={arc}
          transform={`rotate(${deg} 8 8)`}
          stroke={HITS.anger}
          strokeWidth="2.2"
          strokeLinecap="round"
          fill="none"
        />
      ))}
    </svg>
  );
}

/** Inclinación del cuerpo: al saludar (±3°), mareado (se tambalea ±6°) o escuchando (ladea la cabeza). */
function poseMotion(gesture: Gesture, expression: Expression, reduced: boolean, listening: boolean): Pick<MotionProps, 'animate' | 'transition'> {
  if (listening && !reduced && gesture === 'none' && expression !== 'dizzy') {
    return { animate: { rotate: LIFE.listenTiltDeg }, transition: SPRING.hands };
  }
  if (expression === 'dizzy' && !reduced) {
    const d = LIFE.wobbleDeg;
    return {
      animate: { rotate: [0, -d, d, -d, d, -d, d, -d, d, 0] },
      transition: { duration: LIFE.wobbleS * 9, ease: 'easeInOut' },
    };
  }
  return reduced ? { animate: { rotate: 0 }, transition: SPRING.hands } : waveTilt(gesture);
}

/**
 * Animaciones de un instante (caer, saltar con giro). Se deforma solo un momento y
 * siempre termina en escala 1 y giro 0: vuelve a su forma exacta.
 */
function useCharacterFx() {
  const jumpY = useMotionValue(0);
  const spin = useMotionValue(0);
  const sx = useMotionValue(1);
  const sy = useMotionValue(1);
  const halo = useMotionValue(0);
  const angerScale = useMotionValue(0);
  const angerOpacity = useMotionValue(0);

  useEffect(
    () =>
      characterFx.on((kind) => {
        // Lo que no mueve (halo, marca de enojo) se ve siempre; lo que mueve, no con animaciones reducidas.
        if (kind === 'hit') {
          animate(halo, [0, 1, 0], { duration: 0.7, times: [0, 0.12, 1], ease: 'easeOut' });
        }
        if (kind === 'anger') {
          const t = { duration: HITS.annoyedMs / 1000 + 0.3, times: [0, 0.1, 0.18, 0.85, 1] };
          animate(angerScale, [0, 1.3, 1, 1, 0.8], t);
          animate(angerOpacity, [1, 1, 1, 1, 0], t);
        }
        if (reducedMotion()) return;
        if (kind === 'hit') {
          // Se aplasta (1.2 x 0.7) en 80 ms y rebota.
          const t = { duration: 0.5, times: [0, 0.16, 0.42, 0.7, 1], ease: 'easeOut' as const };
          animate(sx, [1, 1.2, 0.92, 1.04, 1], t);
          animate(sy, [1, 0.7, 1.1, 0.97, 1], t);
        }
        if (kind === 'drop') {
          // Cae estirado, se aplasta al tocar fondo, rebota y se asienta.
          const t = { duration: 0.8, times: [0, 0.3, 0.46, 0.66, 1], ease: 'easeOut' as const };
          animate(sx, [0.9, 0.92, 1.1, 0.98, 1], t);
          animate(sy, [1.14, 1.12, 0.88, 1.03, 1], t);
        }
        if (kind === 'spin') {
          // Se agacha, salta girando 360° y aterriza aplastándose un poco.
          spin.set(0);
          void animate(spin, 360, { duration: LIFE.spinS, ease: [0.4, 0, 0.2, 1], delay: 0.08 }).then(() => spin.set(0));
          animate(jumpY, [0, 0, -LIFE.spinJump, 0], { duration: LIFE.spinS + 0.08, times: [0, 0.12, 0.5, 1], ease: ['linear', 'easeOut', 'easeIn'] });
          const t = { duration: LIFE.spinS + 0.3, times: [0, 0.1, 0.25, 0.72, 0.84, 1] };
          animate(sx, [1, 1.08, 0.94, 1, 1.1, 1], t);
          animate(sy, [1, 0.9, 1.08, 1, 0.9, 1], t);
        }
        if (kind === 'hop') {
          // Se agacha un instante, salta y aterriza.
          animate(jumpY, [0, 1, -LIFE.hopJump, 0], { duration: LIFE.hopS, times: [0, 0.15, 0.5, 1], ease: ['linear', 'easeOut', 'easeIn'] });
          const t = { duration: LIFE.hopS + 0.14, times: [0, 0.12, 0.35, 0.72, 1] };
          animate(sx, [1, 1.07, 0.95, 1.07, 1], t);
          animate(sy, [1, 0.9, 1.07, 0.92, 1], t);
        }
        if (kind === 'step') {
          animate(jumpY, [0, -5, 0], { duration: 0.14, ease: ['easeOut', 'easeIn'] });
          animate(sy, [1, 0.95, 1], { duration: 0.14 });
        }
        if (kind === 'brake-right' || kind === 'brake-left') {
          const back = kind === 'brake-right' ? -14 : 14;
          animate(spin, [0, back, back, 0], { duration: 0.6, times: [0, 0.15, 0.55, 1], ease: 'easeOut' });
          animate(sx, [1, 1.08, 1.08, 0.97, 1], { duration: 0.6 });
        }
        if (kind === 'shiver') {
          animate(spin, [0, -4, 4, -4, 4, 0], { duration: 0.3, ease: 'linear' });
        }
        if (kind === 'stretch') {
          const t = { duration: 1.2, times: [0, 0.45, 0.65, 0.85, 1], ease: 'easeInOut' as const };
          animate(sx, [1, 0.9, 0.9, 1.05, 1], t);
          animate(sy, [1, 1.2, 1.2, 0.94, 1], t);
        }
        if (kind === 'gulp') {
          // Se aplasta (1.12 x 0.88), rebota y vuelve a su forma.
          const t = { duration: 0.45, times: [0, 0.25, 0.6, 1], ease: 'easeOut' as const };
          animate(sx, [1, 1.12, 0.97, 1], t);
          animate(sy, [1, 0.88, 1.03, 1], t);
        }
        if (kind === 'chew') {
          // Dos mordiscos.
          const t = { duration: 0.6, times: [0, 0.2, 0.45, 0.7, 1], ease: 'easeInOut' as const };
          animate(sx, [1, 1.05, 1, 1.05, 1], t);
          animate(sy, [1, 0.93, 1, 0.93, 1], t);
        }
      }),
    [jumpY, spin, sx, sy, halo, angerScale, angerOpacity],
  );

  return { jumpY, spin, sx, sy, halo, angerScale, angerOpacity };
}

export interface CharacterProps {
  target: CharacterTarget;
  islandW: MotionValue<number>;
  islandH: MotionValue<number>;
  expression: Expression;
  status: Status;
  gesture: Gesture;
  /** Respira solo con la isla abierta (en compacta no se notaría y gastaría CPU). */
  breathing: boolean;
  /** Si se le puede pegar (escena G): entonces el cuerpo recibe clics. */
  onHit?: () => void;
}

/**
 * El personaje. Un único elemento persistente que nunca se desmonta: al cambiar de
 * vista viaja (x, y) y cambia de escala hasta su nuevo sitio.
 *
 * Su posición se limita en cada cuadro al tamaño ACTUAL de la isla: si llega antes que
 * la isla, el borde que crece lo acompaña, y nunca queda recortado.
 */
export function Character({ target, islandW, islandH, expression, status, gesture, breathing, onHit }: CharacterProps) {
  const { reducedMotion: reduced } = useSettings();
  const tx = useMotionValue(target.x);
  const ty = useMotionValue(target.y);
  const scale = useMotionValue(target.size / BW);

  // Una animación nueva interrumpe la anterior y parte de la posición y velocidad actuales.
  useEffect(() => {
    animate(tx, target.x, SPRING.character);
    animate(ty, target.y, SPRING.character);
    animate(scale, target.size / BW, SPRING.character);
  }, [target.x, target.y, target.size, tx, ty, scale]);

  const fx = useCharacterFx();

  // Escena E: persigue al archivo con retraso (resorte blando) y se inclina hacia donde va.
  const chaseX = useSpring(chaseTarget, LIFE.chaseSpring);
  const chaseSpeed = useVelocity(chaseX);
  const tilt = useSpring(
    useTransform(chaseSpeed, (v) =>
      reducedMotion() ? 0 : Math.max(-LIFE.chaseTiltMax, Math.min(LIFE.chaseTiltMax, v / LIFE.chaseTiltPerSpeed)),
    ),
    { stiffness: 300, damping: 30 },
  );
  const turn = useTransform([fx.spin, tilt], ([s, t]: number[]) => s + t);

  const x = useTransform([tx, chaseX, islandW, scale], ([px, cx, w, s]: number[]) => {
    const limit = w / 2 - (BW * s) / 2 - EDGE;
    return limit <= 0 ? 0 : Math.min(Math.max(px + cx, -limit), limit);
  });
  // Solo se limita por abajo: al ocultarse, la isla sube y se lo lleva.
  const y = useTransform([ty, islandH, scale], ([py, h, s]: number[]) => Math.min(py, h - (BH * s) / 2 - EDGE));

  // Publica dónde está de verdad (la escena de comer mide la distancia a la boca).
  useEffect(() => {
    const sync = () => {
      characterAt.x.set(x.get());
      characterAt.y.set(y.get());
      characterAt.scale.set(scale.get());
    };
    sync();
    const offs = [x.on('change', sync), y.on('change', sync), scale.on('change', sync)];
    return () => offs.forEach((off) => off());
  }, [x, y, scale]);

  // Boca en la parte superior: una ranura negra redondeada que crece con la cercanía.
  const mouth = useSpring(mouthOpen, { stiffness: 500, damping: 34 });
  const mouthW = useTransform(mouth, (m) => 8 + 28 * m);
  const mouthH = useTransform(mouth, (m) => 1.5 + 8.5 * m);
  const mouthX = useTransform(mouthW, (w) => BW / 2 - w / 2);
  const mouthR = useTransform(mouthH, (h) => h / 2);
  const mouthOpacity = useTransform(mouth, [0, 0.06], [0, 1]);
  const eyesDown = useTransform(mouth, (m) => m * LIFE.mouthEyeDrop);

  // Mirada. Con espirales no sigue al cursor.
  const gazeOn = useMotionValue(1);
  useEffect(() => gazeOn.set(expression === 'dizzy' ? 0 : 1), [expression, gazeOn]);
  const inputs = [cursorX, cursorY, x, y, gazeOn, originX, originY, lookX, lookY];
  const gx = useSpring(useTransform(inputs, (v: number[]) => gaze(v[0], v[1], v[2], v[3], v[4])[0]), LIFE.gazeSpring);
  const gy = useSpring(useTransform(inputs, (v: number[]) => gaze(v[0], v[1], v[2], v[3], v[4])[1]), LIFE.gazeSpring);
  const eyesY = useTransform([gy, eyesDown], ([g, d]: number[]) => g + d);

  return (
    <motion.div className="character" style={{ width: BW, height: BH, marginLeft: -BW / 2, marginTop: -BH / 2, x, y, scale }}>
      <div className={`breath${breathing && !reduced ? ' is-on' : ''}`}>
        {/* Salto y giro (centro) → aplastar/estirar (desde la base) → inclinación al saludar. */}
        <motion.div className="fx-jump" style={{ y: fx.jumpY, rotate: turn }}>
        <motion.div className="fx-squash" style={{ scaleX: fx.sx, scaleY: fx.sy }}>
        <motion.div className="pose" {...poseMotion(gesture, expression, reduced, status === 'listening')}>
          <motion.div className="hit-halo" style={{ opacity: fx.halo, background: `radial-gradient(closest-side, ${HITS.halo}, transparent)` }} />
          <Hands gesture={gesture} />

          <svg
            className={`body${onHit ? ' is-hittable' : ''}`}
            onClick={onHit}
            width={BW} height={BH} viewBox={`0 0 ${BW} ${BH}`} aria-hidden>
            <defs>
              <linearGradient id="char-body" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor={COLOR.bodyTop} />
                <stop offset="1" stopColor={COLOR.bodyBottom} />
              </linearGradient>
              {TINTED.map((s) => (
                <linearGradient key={s} id={`char-tint-${s}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0.45" stopColor={STATUS_COLOR[s].tint} stopOpacity="0" />
                  <stop offset="1" stopColor={STATUS_COLOR[s].tint} stopOpacity="1" />
                </linearGradient>
              ))}
            </defs>

            <path d={BODY} fill="url(#char-body)" />
            {/* Tinte del tercio inferior: un degradado por estado, se funden entre sí. */}
            {TINTED.map((s) => (
              <motion.path
                key={s}
                d={BODY}
                fill={`url(#char-tint-${s})`}
                initial={false}
                animate={{ opacity: status === s ? 1 : 0 }}
                transition={{ duration: 0.3, ease: 'easeOut' }}
              />
            ))}

            <motion.rect
              x={mouthX}
              y={6}
              width={mouthW}
              height={mouthH}
              rx={mouthR}
              fill={COLOR.eye}
              style={{ opacity: mouthOpacity }}
            />

            <Eyes expression={expression} gazeX={gx} gazeY={eyesY} />
          </svg>

          <Badge status={status} />
          <motion.div className="anger" style={{ scale: fx.angerScale, opacity: fx.angerOpacity }}>
            <AngerMark />
          </motion.div>
        </motion.div>
        </motion.div>
        </motion.div>
      </div>
    </motion.div>
  );
}
