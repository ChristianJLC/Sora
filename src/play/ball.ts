// La pelota de Sora: física sencilla y cómo juega ella, siempre sola y en silencio. Solo corre con la vista 'play' abierta.
// Todo en coordenadas de la isla (x desde el centro, y desde el borde superior).
import { motionValue } from 'motion/react';
import { lookX, lookY } from '../cursor';
import { characterAt, chaseTarget } from '../drop';
import { characterFx } from '../fx';
import { PLAY_AREA, PLAY_HEAD_Y } from '../layout';
import { island } from '../state/store';
import { BALL } from '../tokens';

export const ballX = motionValue(0);
export const ballY = motionValue(0);
export const ballTurn = motionValue(0);

const LEFT = PLAY_AREA.x + BALL.r;
const RIGHT = PLAY_AREA.x + PLAY_AREA.w - BALL.r;
const TOP = PLAY_AREA.y + BALL.r;
const FLOOR = PLAY_AREA.floor - BALL.r;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const between = (a: number, b: number) => a + Math.random() * (b - a);

let x = 0;
let y = 0;
let vx = 0;
let vy = 0;
let frame = 0;
let lastTime = 0;
/** Ya saltó a por esta caída. */
let hopped = false;
/** Hasta cuándo no puede volver a tocarla (y tarda un poco en ir a por ella si se le cae). */
let restUntil = 0;
/** De vez en cuando calcula mal. */
let error = 0;
/** Toques seguidos sin que se le caiga. */
let touches = 0;
let happyTimer = 0;

function cheer() {
  window.clearTimeout(happyTimer);
  island.send({ type: 'SET_EXPRESSION', expression: 'happy' });
  happyTimer = window.setTimeout(() => {
    const s = island.getState();
    if (s.panel === 'play' && s.expression === 'happy') island.send({ type: 'SET_EXPRESSION', expression: 'normal' });
  }, BALL.cheerMs);
}

/** Sora le da con la cabeza (o la levanta del suelo). */
function strike(now: number) {
  vy = -between(BALL.up[0], BALL.up[1]);
  const flight = (2 * -vy) / BALL.gravity;
  // A cualquier lado, sin irse mucho de la mitad.
  const goal = clamp(x + between(-120, 120), -140, 140);
  vx = clamp((goal - x) / flight, -BALL.maxPass, BALL.maxPass);
  hopped = false;
  restUntil = now + 250;
  error = Math.random() < BALL.missChance ? (Math.random() < 0.5 ? -1 : 1) * 30 : 0;
  if (++touches % 5 === 0) cheer();
}

/** Segundos hasta que la pelota baje a la altura de su cabeza (null si ya está por debajo). */
function timeToHead() {
  const d = vy * vy + 2 * BALL.gravity * (PLAY_HEAD_Y - y);
  if (d < 0 || (y > PLAY_HEAD_Y && vy >= 0)) return null;
  return Math.max(0, (-vy + Math.sqrt(d)) / BALL.gravity);
}

/** Dónde estará en `t` segundos, contando los rebotes en las paredes. */
function xIn(t: number) {
  const w = RIGHT - LEFT;
  let p = (x + vx * t - LEFT) % (2 * w);
  if (p < 0) p += 2 * w;
  return LEFT + (p > w ? 2 * w - p : p);
}

function think(now: number) {
  const me = characterAt.x.get();
  const t = timeToHead();
  if (t !== null) {
    const land = xIn(t);
    chaseTarget.set(land + error);
    if (!hopped && vy > 0 && t < BALL.hopLead && Math.abs(land - me) < BALL.reach) {
      hopped = true;
      characterFx.emit('hop');
    }
    return;
  }
  // Por el suelo: va a su lado y la levanta.
  if (now < restUntil) return;
  chaseTarget.set(x + (me < x ? -1 : 1) * 13);
  if (Math.abs(x - me) < BALL.reach + 3 && y > FLOOR - 7) {
    characterFx.emit('hop');
    strike(now);
  }
}

function move(dt: number, now: number) {
  const before = y;
  vy += BALL.gravity * dt;
  x += vx * dt;
  y += vy * dt;
  if (x < LEFT || x > RIGHT) {
    x = clamp(x, LEFT, RIGHT);
    vx = -vx * BALL.wall;
  }
  if (y < TOP) {
    y = TOP;
    vy = Math.abs(vy) * 0.6;
  }
  const falling = vy > 0 && before < PLAY_HEAD_Y && y >= PLAY_HEAD_Y;
  if (falling && now >= restUntil && Math.abs(x - characterAt.x.get()) < BALL.reach) {
    y = PLAY_HEAD_Y;
    strike(now);
  } else if (y > FLOOR) {
    y = FLOOR;
    if (vy > 35) {
      vy = -vy * BALL.floor;
      restUntil = Math.max(restUntil, now + 350);
    } else vy = 0;
    vx *= Math.exp(-2.2 * dt);
    error = 0;
    touches = 0;
  }
  ballTurn.set(ballTurn.get() + ((vx * dt) / BALL.r) * (180 / Math.PI));
}

function loop(now: number) {
  frame = requestAnimationFrame(loop);
  const dt = Math.min(0.033, (now - lastTime) / 1000);
  lastTime = now;
  if (dt <= 0) return;
  move(dt, now);
  think(now);
  ballX.set(x);
  ballY.set(y);
  lookX.set(x);
  lookY.set(y);
}

function start() {
  if (frame) return;
  x = Math.random() < 0.5 ? -70 : 70;
  y = TOP;
  vx = -x * 0.4;
  vy = 0;
  hopped = false;
  error = restUntil = touches = 0;
  ballX.set(x);
  ballY.set(y);
  lastTime = performance.now();
  frame = requestAnimationFrame(loop);
}

function stop() {
  if (!frame) return;
  cancelAnimationFrame(frame);
  frame = 0;
  window.clearTimeout(happyTimer);
  chaseTarget.set(0);
  lookX.set(Number.NaN);
  lookY.set(Number.NaN);
}

/** Arranca y para la pelota con la vista, venga de donde venga el cambio. Devuelve cómo parar. */
export function startBall() {
  const sync = () => {
    const s = island.getState();
    if (s.mode === 'open' && s.panel === 'play') start();
    else stop();
  };
  const offState = island.subscribe(sync);
  sync();
  return () => {
    offState();
    stop();
  };
}
