// Geometría del personaje (en unidades del SVG base, 64 x 50).
//
// Todos los ojos que no son espirales comparten la misma plantilla de trazo
// "M x0 y0 Q cx cy x1 y1" con puntas redondeadas. Por eso motion puede interpolar
// entre normal, feliz, satisfecho y molesto sin saltos: solo cambian los números.
// El ojo "normal" es ese mismo trazo, corto, vertical y muy grueso: un óvalo vertical.

import { CHARACTER } from '../../tokens';
import type { Expression } from '../../state/machine';

export const BW = CHARACTER.base.w;
export const BH = CHARACTER.base.h;
const E = CHARACTER.eyes;

export type Side = -1 | 1;

export interface EyeShape {
  d: string;
  strokeWidth: number;
  opacity: number;
}

const f = (n: number) => n.toFixed(2);
const quad = (x0: number, y0: number, cx: number, cy: number, x1: number, y1: number) =>
  `M${f(x0)} ${f(y0)}Q${f(cx)} ${f(cy)} ${f(x1)} ${f(y1)}`;

export const eyeX = (side: Side) => BW / 2 + side * E.dx;
export const EYE_Y = E.cy;

export function eyeShape(expression: Expression, side: Side): EyeShape {
  const x = eyeX(side);
  const y = EYE_Y;
  const s = CHARACTER.eyeStroke;
  switch (expression) {
    case 'normal':
    case 'dizzy': {
      const half = E.length / 2;
      return { d: quad(x, y - half, x, y, x, y + half), strokeWidth: E.width, opacity: expression === 'dizzy' ? 0 : 1 };
    }
    case 'happy': // ^ ^
      return { d: quad(x - 3, y + 1, x, y - 3.4, x + 3, y + 1), strokeWidth: s, opacity: 1 };
    case 'content': // ‿ ‿
      return { d: quad(x - 3, y - 0.8, x, y + 3.4, x + 3, y - 0.8), strokeWidth: s, opacity: 1 };
    case 'annoyed': {
      // \ /  — la punta exterior arriba, la interior abajo (hacia el centro).
      const [x0, y0, x1, y1] =
        side === -1 ? [x - 3, y - 1.9, x + 2.6, y + 0.7] : [x - 2.6, y + 0.7, x + 3, y - 1.9];
      return { d: quad(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2, x1, y1), strokeWidth: s, opacity: 1 };
    }
  }
}

/** Espiral de Arquímedes centrada en (cx, cy), para los ojos mareados. */
export function spiralPath(cx: number, cy: number, turns = 1.6, rMax = 4.4): string {
  const total = turns * Math.PI * 2;
  const pts: string[] = [];
  for (let t = 0; t <= total; t += 0.15) {
    const r = (rMax * t) / total;
    pts.push(`${f(cx + r * Math.cos(t))} ${f(cy + r * Math.sin(t))}`);
  }
  return `M${pts.join('L')}`;
}

/** Mejillas rosadas (solo mareado): abajo y por fuera de cada ojo. */
export const cheek = (side: Side) => ({ cx: eyeX(side) + side * 6.4, cy: EYE_Y + 5.6, rx: 3, ry: 1.7 });
