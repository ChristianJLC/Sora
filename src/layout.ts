// Coordenadas compartidas. Todo se mide desde el centro superior de la isla:
// x = desplazamiento horizontal desde el centro, y = distancia desde el borde superior.

import { BALL, CHARACTER, ISLAND, LAYOUT, MINI } from './tokens';
import type { Dock } from './shared/ipc';
import type { IslandState } from './state/machine';

export interface CharacterTarget {
  x: number;
  y: number;
  size: number;
}

const HALF = ISLAND.expanded.w / 2;
const compactHalf = ISLAND.compact.w / 2;

export const COMPACT_GRID = (() => {
  const w = LAYOUT.miniSize * 2 + LAYOUT.miniGap;
  const h = LAYOUT.miniSize * MINI.aspect * 2 + LAYOUT.miniGap;
  return { w, h, cx: compactHalf - LAYOUT.compactInset - w / 2, cy: ISLAND.compact.h / 2 };
})();

/** La misma cuadrícula con la isla a un lado: abajo del todo. */
export const SIDE_COMPACT_GRID = {
  ...COMPACT_GRID,
  cx: 0,
  cy: ISLAND.sideCompact.h - LAYOUT.compactInset - COMPACT_GRID.h / 2,
};

export const HOME = {
  leftCard: { x: -HALF + LAYOUT.pad, y: LAYOUT.toolbarH, w: LAYOUT.leftCardW, h: LAYOUT.cardH },
  rightCard: {
    x: -HALF + LAYOUT.pad + LAYOUT.leftCardW + LAYOUT.gap,
    y: LAYOUT.toolbarH,
    w: LAYOUT.rightCardW,
    h: LAYOUT.cardH,
  },
} as const;

/** Sitio del personaje dentro de la tarjeta izquierda (Inicio, permiso, terminado). */
export const CARD_SPOT: CharacterTarget = {
  x: HOME.leftCard.x + 16 + CHARACTER.size.expanded / 2,
  y: HOME.leftCard.y + HOME.leftCard.h / 2,
  size: CHARACTER.size.expanded,
};

/** Saludo: solo, en el centro de la isla. */
export const GREETING_SPOT: CharacterTarget = { x: 0, y: 92, size: CHARACTER.size.expanded };

/** Pasa de coordenadas de la isla (x desde el centro) a las del marco de contenido (x desde la izquierda). */
export const toFrame = (p: { x: number; y: number }) => ({ x: p.x + HALF, y: p.y });

/** Zona de soltar (pestaña "+"): recuadro punteado bajo la barra. */
export const DROP_ZONE = { x: -HALF + LAYOUT.pad, y: LAYOUT.toolbarH + 2, w: ISLAND.expanded.w - LAYOUT.pad * 2, h: LAYOUT.cardH - 2 };

/** Reposo en la zona de soltar: a la izquierda del texto. De aquí sale a perseguir el archivo. */
export const DROP_REST: CharacterTarget = { x: -150, y: 98, size: CHARACTER.size.expanded };

/** Hasta dónde puede perseguir el archivo en horizontal (desde el centro). */
export const CHASE_LIMIT = HALF - LAYOUT.pad - CHARACTER.size.expanded / 2 - 10;

/** Barra de progreso de la subida. */
export const UPLOAD_BAR = { x0: -HALF + 28, x1: HALF - 28, y: 112 };

/** Chat: abajo a la izquierda, junto al campo de texto. */
export const CHAT_CARD = { x: -HALF + LAYOUT.pad, y: LAYOUT.toolbarH, w: ISLAND.chat.w - LAYOUT.pad * 2, h: ISLAND.chat.h - LAYOUT.toolbarH - LAYOUT.pad };
export const CHAT_INPUT = { y: CHAT_CARD.y + CHAT_CARD.h - 8 - 30, h: 30 };
export const CHAT_SPOT: CharacterTarget = {
  x: -HALF + LAYOUT.pad + 10 + CHARACTER.size.chat / 2,
  y: CHAT_INPUT.y + CHAT_INPUT.h / 2,
  size: CHARACTER.size.chat,
};

/** Vista de voz: dónde empieza el texto (desde el borde de la isla) y su ancho en las respuestas. */
export const VOICE_TEXT = { x: 12 + CHARACTER.size.voice + 12, replyW: ISLAND.voice.w - (12 + CHARACTER.size.voice + 12) - 16 };

/** Vista de voz: Sora a la izquierda de la isla, centrado en alto. */
export const VOICE_SPOT: CharacterTarget = {
  x: -ISLAND.voice.w / 2 + 12 + CHARACTER.size.voice / 2,
  y: ISLAND.voice.h / 2,
  size: CHARACTER.size.voice,
};

/** Vista de juego: toda la isla mediana, con un margen. `floor`: el suelo. */
export const PLAY_AREA = { x: -ISLAND.antics.w / 2 + 4, y: 3, w: ISLAND.antics.w - 8, h: ISLAND.antics.h - 7, floor: ISLAND.antics.h - 6 };
const PLAY_BODY_H = (CHARACTER.size.play * CHARACTER.base.h) / CHARACTER.base.w;
export const PLAY_SPOT: CharacterTarget = { x: 0, y: PLAY_AREA.floor - PLAY_BODY_H / 2, size: CHARACTER.size.play };
/** Altura del centro de la pelota cuando le da con la cabeza (en pleno saltito). */
export const PLAY_HEAD_Y = PLAY_AREA.floor - PLAY_BODY_H - BALL.r - 1;

/** Carrera: el suelo, los accesos a la derecha (con los que puede chocar) y dónde empieza, frena y choca. */
export const RUN_FLOOR = ISLAND.antics.h - 6;
export const RUN_GRID = (() => {
  const size = 18;
  const gap = 3;
  const w = size * 2 + gap;
  const h = size * MINI.aspect * 2 + gap;
  return { size, gap, w, h, x: ISLAND.antics.w / 2 - 15 - w, y: (ISLAND.antics.h - h) / 2 };
})();
export const RUN_SPOT: CharacterTarget = {
  x: -ISLAND.antics.w / 2 + 14 + CHARACTER.size.run / 2,
  y: RUN_FLOOR - (CHARACTER.size.run * CHARACTER.base.h) / CHARACTER.base.w / 2,
  size: CHARACTER.size.run,
};
export const RUN_STOP_X = RUN_GRID.x - CHARACTER.size.run / 2 - 16;
export const RUN_CRASH_X = RUN_GRID.x - CHARACTER.size.run / 2 + 5;

/** Siesta: en la cama, algo a la izquierda (el sueño va a su derecha). */
export const NAP_SPOT: CharacterTarget = { x: -34, y: 29, size: CHARACTER.size.nap };

/** Dormitando (escena H): solo, en el centro de la isla compacta. */
export const DOZE_SPOT: CharacterTarget = { x: 0, y: ISLAND.compact.h / 2, size: CHARACTER.size.compact };

/** Dónde vive el personaje en cada vista. */
export function characterTarget(state: IslandState, dock: Dock = 'top'): CharacterTarget {
  const { size } = CHARACTER;
  if (dock !== 'top' && state.mode !== 'open') {
    // A un lado y cerrada (vertical): Sora arriba; dormitando u oculta, en el centro.
    const top = LAYOUT.compactInset + size.compact / 2;
    return { x: 0, y: state.mode === 'compact' ? top : ISLAND.sideCompact.h / 2, size: size.compact };
  }
  if (state.mode === 'hidden') {
    return { x: 0, y: -size.compact, size: size.compact };
  }
  if (state.mode === 'dozing') return DOZE_SPOT;
  if (state.mode === 'compact') {
    return { x: -compactHalf + LAYOUT.compactInset + size.compact / 2, y: ISLAND.compact.h / 2, size: size.compact };
  }
  switch (state.panel) {
    // Inicio, permiso y terminado comparten sitio: al pasar de una a otra no se mueve.
    case 'home':
    case 'permission':
    case 'done':
    case 'ready':
    case 'settings':
    case 'dizzy':
      return CARD_SPOT;
    case 'greeting':
      return GREETING_SPOT;
    case 'chat':
      return CHAT_SPOT;
    case 'voice':
      return VOICE_SPOT;
    case 'play':
      return PLAY_SPOT;
    case 'run':
      return RUN_SPOT;
    case 'nap':
      return NAP_SPOT;
    case 'drop':
      return DROP_REST;
    case 'upload': {
      // Es la perilla de la barra: el relleno verde lo empuja.
      const p = state.upload?.progress ?? 0;
      return { x: UPLOAD_BAR.x0 + (UPLOAD_BAR.x1 - UPLOAD_BAR.x0) * p, y: UPLOAD_BAR.y, size: size.knob };
    }
  }
}
