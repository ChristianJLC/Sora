import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import { contentIn } from '../presets';
import { CARD_SPOT, HOME } from '../../layout';
import { CHARACTER, GLOW, ISLAND, LAYOUT, SPRING, TIMING } from '../../tokens';

const toFrameX = (x: number) => x + ISLAND.expanded.w / 2;

export function cardStyle(c: { x: number; y: number; w: number; h: number }) {
  return { left: toFrameX(c.x), top: c.y, width: c.w, height: c.h };
}

/** Tarjeta que ocupa todo el ancho (permiso, terminado). */
export const WIDE_CARD = {
  x: HOME.leftCard.x,
  y: HOME.leftCard.y,
  w: ISLAND.expanded.w - LAYOUT.pad * 2,
  h: HOME.leftCard.h,
};

/** Hueco que deja el texto para el personaje (vive a la izquierda de la tarjeta). */
export const CHARACTER_GUTTER = CARD_SPOT.x - HOME.leftCard.x + CHARACTER.size.expanded / 2 + 12;

/** Resplandor de color que nace del borde inferior de la tarjeta y entra en 300 ms. */
export function Glow({ color, delay = 0, at = '32% 125%' }: { color: string; delay?: number; at?: string }) {
  return (
    <motion.div
      className="card-glow"
      style={{ background: `radial-gradient(120% 95% at ${at}, ${color} 0%, transparent 70%)` }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: GLOW.enterS, ease: 'easeOut', delay }}
    />
  );
}

/** Tarjeta ancha con resplandor y contenido a la derecha del personaje. */
export function WideCard({
  delay,
  glow,
  glowAt,
  children,
}: {
  delay: number;
  glow: string;
  /** Centro del resplandor (por defecto, abajo a la izquierda, bajo el personaje). */
  glowAt?: string;
  children: ReactNode;
}) {
  return (
    <motion.div className="card" style={cardStyle(WIDE_CARD)} {...contentIn(delay + TIMING.stagger)}>
      <Glow color={glow} delay={delay} at={glowAt} />
      <div className="alert" style={{ paddingLeft: CHARACTER_GUTTER }}>
        {children}
      </div>
    </motion.div>
  );
}

export function Button({
  variant,
  onClick,
  children,
  shortcut,
}: {
  variant: 'white' | 'gray';
  onClick: () => void;
  children: ReactNode;
  shortcut?: string;
}) {
  return (
    <motion.button
      type="button"
      className={`btn btn-${variant}`}
      onClick={onClick}
      whileTap={{ scale: 0.96 }}
      transition={SPRING.press}
    >
      {children}
      {shortcut && <kbd className="kbd">{shortcut}</kbd>}
    </motion.button>
  );
}
