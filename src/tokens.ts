// Valores de diseño: resortes, tiempos, colores y tamaños.
// Este archivo no depende del DOM: también lo importa el proceso principal.

/** Tamaños de la isla. w/h en px (DIP), r = radio de las esquinas inferiores. */
export const ISLAND = {
  hidden: { w: 190, h: 0, r: 10 },
  compact: { w: 280, h: 30, r: 10 },
  expanded: { w: 640, h: 155, r: 22 },
  chat: { w: 640, h: 235, r: 22 },
  /** Escuchando por voz: un poco más grande que la compacta. */
  voice: { w: 340, h: 50, r: 20 },
  /** Las travesuras de Sora (pelota, carrera, siesta): algo mayor que la compacta, para que se vean sin tapar. */
  antics: { w: 380, h: 50, r: 18 },
  /** Enganchada a un lado de la pantalla: cerrada es vertical y se esconde hacia el borde. */
  sideCompact: { w: 36, h: 170, r: 12 },
  sideHidden: { w: 0, h: 170, r: 12 },
} as const;

export type IslandShape = { w: number; h: number; r: number };

/** Las tres pastillas verdes de "te escucho" (vista de voz), al estilo del iPhone. */
export const VOICE_BARS = {
  color: '#30D158',
  /** Ancho de cada pastilla y separación entre ellas. */
  w: 6,
  gap: 4,
  /** Alto en reposo y alto máximo (voz fuerte). */
  min: 11,
  max: 28,
  /** Margen desde el borde derecho de la isla. */
  inset: 16,
} as const;

/** Respuestas de Claude a lo que dices por voz: caben en la isla pequeña; si no, se abre el chat. */
export const VOICE_REPLY = {
  maxChars: 170,
  /** Espacio arriba y abajo del texto. */
  padY: 15,
  /** Cuánto se queda a la vista, según lo larga que sea. */
  minMs: 2500,
  perWordMs: 320,
  maxMs: 14_000,
} as const;

/** Margen alrededor del tamaño máximo para que la sombra no se recorte. */
export const SHADOW_MARGIN = { x: 48, bottom: 64 } as const;

/** La ventana de Electron tiene SIEMPRE este tamaño. Nunca se anima. */
export const WINDOW = {
  width: ISLAND.chat.w + SHADOW_MARGIN.x * 2,
  height: ISLAND.chat.h + SHADOW_MARGIN.bottom,
} as const;

/**
 * En los lados, altura del centro de la isla dentro de la ventana: deja sitio a la sombra
 * por arriba y por abajo con la isla más alta (el chat).
 */
export const SIDE_CENTER_Y = 139;

/** Rejilla interna de la isla expandida. */
export const LAYOUT = {
  pad: 8,
  toolbarH: 36,
  gap: 8,
  leftCardW: 316,
  get rightCardW() {
    return ISLAND.expanded.w - this.pad * 2 - this.gap - this.leftCardW;
  },
  get cardH() {
    return ISLAND.expanded.h - this.toolbarH - this.pad;
  },
  compactInset: 10,
  /** Mini personajes: 13 px de ancho, como en la referencia. */
  miniSize: 13,
  miniGap: 2,
} as const;

export const SPRING = {
  /** Isla: rápida, casi sin rebote (~350 ms). */
  island: { type: 'spring', stiffness: 380, damping: 32 },
  /** Personaje: rebote leve. */
  character: { type: 'spring', stiffness: 420, damping: 24 },
  /** Píldora de la pestaña activa. */
  pill: { type: 'spring', stiffness: 520, damping: 40 },
  /** Pulsación de botones. */
  press: { type: 'spring', stiffness: 700, damping: 30 },
  /** Insignia: entra de escala 0 a 1 con rebote. */
  badge: { type: 'spring', stiffness: 600, damping: 14 },
  /** Manos al salir y esconderse detrás del cuerpo. */
  hands: { type: 'spring', stiffness: 520, damping: 26 },
} as const;

/** Tiempos en segundos (salvo los que terminan en Ms). */
export const TIMING = {
  contentIn: 0.18,
  contentOut: 0.1,
  /** Espera antes de mostrar el contenido al abrir (la isla casi llegó). */
  contentDelay: 0.2,
  /** Espera al cambiar de vista con la isla ya abierta. */
  swapDelay: 0.06,
  stagger: 0.04,
  /** La isla espera a que el contenido se vaya antes de contraerse. */
  closeDelay: 0.07,
  /** La cuadrícula 2x2 aparece al final del cierre. */
  gridDelay: 0.22,
  ring: 0.4,
  hoverLeaveCloseMs: 1500,
  /** Jugando sola: cierra ella al terminar; pasar el ratón por encima no la corta. Esto es solo de respaldo. */
  playLeaveCloseMs: 120_000,
  /** En el chat se espera más: lo justo para leer la última respuesta con calma. */
  chatLeaveClose: { minMs: 8000, perWordMs: 300, maxMs: 30_000 },
} as const;

export const BLUR_IN = 6;
export const RISE_IN = 4;
export const EASE_OUT = [0.2, 0, 0, 1] as const;

export const COLOR = {
  island: '#000000',
  card: '#121217',
  cardBorder: 'rgba(255,255,255,.05)',
  pill: '#1C1C22',
  text: '#FFFFFF',
  textMuted: '#8A8A93',
  bodyTop: '#FFFFFF',
  bodyBottom: '#E9E9F0',
  eye: '#000000',
  mini: {
    orange: '#F09A37',
    purple: '#7257F5',
    red: '#E5484D',
    blue: '#2F6FED',
  },
} as const;

export const CHARACTER = {
  /** Cuadrado redondeado, más ancho que alto (como la referencia). Tamaño base del SVG. */
  base: { w: 64, h: 50 },
  /**
   * Anchos por vista; el alto sale de la proporción. Se logran con escala, no redibujando.
   * Medidos sobre la referencia (a escala 1:1 con la isla): ~74 px abierto y ~46 en el chat.
   */
  size: { expanded: 74, chat: 46, compact: 22, knob: 20, voice: 36, play: 27, run: 36, nap: 36 },
  /** Ojos: óvalos verticales (cápsulas), algo por debajo del centro y bastante juntos. */
  eyes: { dx: 5.6, cy: 28, width: 4.6, length: 2.6 },
  /** Grosor de los ojos cuando son trazos (arcos, rayitas). */
  eyeStroke: 1.9,
  /** Insignia: 16 px con borde negro de 2 px, arriba a la izquierda. */
  badge: { size: 16, border: 2, x: -3, y: -3 },
} as const;

/** Mini personajes: misma forma que el personaje, en pequeño. */
export const MINI = { aspect: 0.8 } as const;

/** Estados de trabajo: tinte del tercio inferior e insignia. */
export const STATUS_COLOR = {
  working: { tint: '#A9C8F5', badge: '#3B8EF0' },
  permission: { tint: '#F3C27A', badge: '#F0982C' },
  done: { tint: '#A5E3CC', badge: '#2FC48D' },
  thinking: { tint: '#C9B8F7', badge: '#7257F5' },
  listening: { tint: '#B4F0C6', badge: '#30D158' },
} as const;

export const CHEEK = '#FF8FA8';

/** Vida del personaje. */
export const LIFE = {
  /** Cambio de expresión. */
  expressionS: 0.12,
  /** Parpadeo: duración y pausa aleatoria entre parpadeos. */
  blinkS: 0.14,
  blinkEveryMs: [2500, 5000] as const,
  /** Respiración: escala máxima y ciclo. */
  breathScale: 1.02,
  breathS: 3,
  /** Mirada: desplazamiento máximo de los ojos (px a tamaño completo). */
  gazeMax: 4,
  gazeMaxY: 2.6,
  /** Distancia del cursor a la que la mirada llega al máximo. */
  gazeReach: 140,
  gazeSpring: { stiffness: 140, damping: 18 },
  /** Mini personajes: cada cuánto miran a otro lado y parpadean. */
  // Más espaciados que el parpadeo de Sora: la isla compacta debe gastar casi nada.
  miniLookMs: [3500, 8000] as const,
  miniBlinkMs: [4000, 9000] as const,
  /** Espirales del mareo: una vuelta cada… */
  spiralTurnS: 1.1,
  /** Saludo: la mano rota ±20° tres veces; el cuerpo se inclina ±3°. */
  waveDeg: 20,
  waveTiltDeg: 3,
  /** Escuchando: ladea la cabeza con curiosidad (grados; negativo = hacia la izquierda). */
  listenTiltDeg: -7,
  waveS: 1.2,
  /** Terminado: salto con giro completo. */
  spinS: 0.6,
  spinJump: 18,
  /** Saltito. */
  hopS: 0.32,
  hopJump: 9,
  /** Comer: persigue al archivo con retraso y se inclina hasta 10° hacia donde va. */
  chaseSpring: { stiffness: 110, damping: 17 },
  chaseTiltMax: 10,
  /** Px/s de velocidad que equivalen a 1° de inclinación. */
  chaseTiltPerSpeed: 45,
  /** La boca empieza a abrirse a eatNear + eatReach px y está abierta del todo a eatNear. */
  eatNear: 22,
  eatReach: 120,
  /** Ojos: cuánto bajan con la boca abierta. */
  mouthEyeDrop: 3,
  /** Mareado: se tambalea ±6°. */
  wobbleDeg: 6,
  wobbleS: 0.45,
} as const;

/** Escena G — Golpes. */
export const HITS = {
  /** Tres golpes dentro de esta ventana lo marean. */
  windowMs: 3000,
  /** Cuánto dura enfadado tras un golpe suelto. */
  annoyedMs: 1300,
  /** Vista "Demasiados golpes": a los 3 s vuelve a Inicio. */
  dizzyMs: 3000,
  /** Temblor de toda la isla. */
  shakePx: 2,
  shakeS: 0.28,
  halo: 'rgba(114, 87, 245, 0.6)',
  anger: '#E5484D',
} as const;

/** Escena H — Dormir. */
export const SLEEP = {
  /** Tiempo dormitando en el centro de la isla compacta antes de subir. */
  dozeMs: 700,
  /** Si estaba abierta: tiempo en compacta (con la cuadrícula) antes de dormitar. */
  compactMs: 800,
} as const;

/** La pelota (medidas en px, tiempos en s salvo los Ms). */
export const BALL = {
  r: 5,
  color: '#F09A37',
  stripe: '#FFE0B0',
  gravity: 400,
  /** Rebote que conserva en paredes y suelo. */
  wall: 0.8,
  floor: 0.62,
  /** Velocidad hacia arriba de cada cabezazo. */
  up: [78, 98] as const,
  /** Velocidad horizontal máxima de sus cabezazos. */
  maxPass: 230,
  /** Distancia a la que llega con la cabeza. */
  reach: 17,
  /** Salta este rato antes de tocarla. */
  hopLead: 0.13,
  missChance: 0.09,
  cheerMs: 750,
} as const;

/** La carrera por la isla. */
export const RUN = {
  /** De punta a punta; la del choque, más rápida; y la vuelta andando. */
  dashS: 0.95,
  crashS: 0.62,
  walkS: 2.6,
  stepMs: 150,
  walkStepMs: 325,
  /** Con qué frecuencia no frena a tiempo. */
  crashChance: 0.4,
} as const;

/** Lo que Sora hace por su cuenta, cuando le apetece. */
export const BORED = {
  tickMs: 10_000,
  /** Le apetece algo (pelota, carrera o siesta; nunca lo mismo dos veces seguidas) cada tanto, sin horario… */
  whimMs: [240_000, 1_500_000] as const,
  /** …y a veces repite al poco rato. */
  encoreChance: 0.15,
  encoreMs: [40_000, 120_000] as const,
  /** Después de que le hagas caso, espera al menos esto. */
  politeMs: 90_000,
  /** Se mueve un poco, sin abrir la isla. */
  fidgetEveryMs: [90_000, 260_000] as const,
  /** Cuánto juega. */
  playMs: [9000, 26_000] as const,
  /** Siesta: cuánto se la ve dormir con la isla mediana, y cuánto sigue luego con la isla cerrada. */
  napShownMs: [60_000, 90_000] as const,
  napMs: [180_000, 480_000] as const,
  /** Si no era buen momento (pantalla completa, no estás), vuelve a probar al rato. */
  retryMs: 60_000,
} as const;

export const PARTICLES = {
  rings: {
    count: 250,
    life: 1.5,
    /** Escala de cada anillo: los exteriores llegan más allá de los bordes. */
    ringScales: [0.38, 0.55, 0.72, 0.9, 1.1],
    startR: 26,
    reachX: 300,
    reachY: 78,
    streakChance: 0.14,
    gold: ['#FFD98A', '#F6C67A', '#FFE8B8'],
  },
  sparks: {
    count: 26,
    life: [0.55, 0.9] as const,
    speed: [80, 190] as const,
    gravity: 420,
    colors: ['#2FC48D', '#A5E3CC', '#6FE0B4', '#FFFFFF'],
  },
} as const;

/** Resplandor de las vistas de alerta: degradado radial desde el borde inferior de la tarjeta. */
export const GLOW = {
  permission: 'rgba(240, 152, 44, 0.56)',
  done: 'rgba(47, 196, 141, 0.62)',
  drop: 'rgba(47, 196, 141, 0.42)',
  ready: 'rgba(47, 196, 141, 0.2)',
  chat: 'rgba(92, 84, 230, 0.42)',
  dizzy: '#6B2E4F',
  settings: 'rgba(255, 255, 255, 0.06)',
  enterS: 0.3,
} as const;

/** Chat. */
export const CHAT = {
  /** Ritmo de la respuesta palabra por palabra. */
  wordMs: 70,
  /** Tiempo "pensando" de las respuestas de prueba. */
  mockThinkMs: 1100,
  /** La burbuja del usuario nace pequeña y crece con este resorte. */
  bubbleSpring: { type: 'spring', stiffness: 520, damping: 26 },
} as const;

/** Halo cálido detrás del personaje durante el saludo. */
export const HALO = 'rgba(236, 232, 245, 0.2)';

export const SHADOW = {
  shown: '0 10px 32px rgba(0,0,0,0.45)',
  hidden: '0 10px 32px rgba(0,0,0,0)',
} as const;
