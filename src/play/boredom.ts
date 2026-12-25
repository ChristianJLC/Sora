// La vida propia de Sora: cuando le apetece juega a la pelota, corre por la isla o se echa una
// siesta. Nadie se lo pide ni juega con ella. Todo local: no usa Claude.
import { bridge } from '../bridge';
import { cursorX, cursorY, lookX, lookY } from '../cursor';
import { characterFx } from '../fx';
import { cancelScene, runScene, type SceneContext } from '../scenes/runner';
import { reducedMotion, settings } from '../settings';
import { island } from '../state/store';
import { BORED, RUN } from '../tokens';
import { endRun, runAround } from './run';

const send = island.send;
const between = ([a, b]: readonly [number, number]) => a + Math.random() * (b - a);

/** Solo pruebas: acelera el reloj de sus ganas. */
let speed = 1;
let acting = false;
let napping = false;
/** Cuándo le volverá a apetecer algo (jugar o dormir), y cuándo se moverá un poco. */
let nextWhim = 0;
let nextFidget = 0;
let napUntil = 0;
/** Lo último que hizo: lo siguiente será otra cosa. */
type Activity = 'ball' | 'run' | 'nap';
let lastActivity: Activity | null = null;
let checking = false;

/** Decide cuándo le apetecerá lo siguiente. A veces se queda con ganas y repite enseguida. */
function plan() {
  const now = performance.now();
  nextWhim = now + between(Math.random() < BORED.encoreChance ? BORED.encoreMs : BORED.whimMs) / speed;
  nextFidget = now + between(BORED.fidgetEveryMs) / speed;
}

/** Le estás haciendo caso: no se pone a jugar encima, pero no se le pasan las ganas. */
function attention() {
  nextWhim = Math.max(nextWhim, performance.now() + BORED.politeMs / speed);
  if (napping) wake();
}

function wake() {
  napping = false;
  plan();
  const s = island.getState();
  if (s.expression === 'content') send({ type: 'SET_EXPRESSION', expression: 'normal' });
  if (s.mode === 'compact') characterFx.emit('hop');
}

const stopLooking = () => {
  lookX.set(Number.NaN);
  lookY.set(Number.NaN);
};

/** ¿Está cerrada y sin nada entre manos? */
function free() {
  const { mode, status, permission, voice, chat } = island.getState();
  return (
    mode === 'compact' &&
    !permission &&
    !chat.waiting &&
    !chat.streaming &&
    (status === 'idle' || status === 'done') &&
    (voice.phase === 'idle' || voice.phase === 'off')
  );
}

/** El ratón está donde se abriría la isla: te taparía lo que vas a pulsar. */
function cursorInTheWay() {
  const x = cursorX.get();
  const y = cursorY.get();
  return x >= 0 && y >= 0 && x <= window.innerWidth && y <= window.innerHeight;
}

/** Una escena suya: lo que cambie en la isla mientras tanto no cuenta como que le hagas caso. */
function act(body: (t: SceneContext) => Promise<void>, onEnd: () => void) {
  cancelScene();
  acting = true;
  let ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    onEnd();
    acting = false;
  };
  runScene(async (t) => {
    await body(t);
    end();
  }, end);
}

/** ¿Sigue abierta la vista que abrió ella? */
const showing = (panel: 'play' | 'run' | 'nap') => island.getState().mode === 'open' && island.getState().panel === panel;

const calm = () => {
  if (island.getState().expression !== 'normal') send({ type: 'SET_EXPRESSION', expression: 'normal' });
};

/** Correr por la isla. `crash`: esta vez no frena a tiempo. */
function run(crash = Math.random() < RUN.crashChance) {
  act(
    async (t) => {
      send({ type: 'OPEN', panel: 'run' });
      if (!(await t.wait(750)) || !showing('run')) return;
      const done = await runAround({ wait: async (ms) => (await t.wait(ms)) && showing('run') }, crash);
      if (done && showing('run')) send({ type: 'CLOSE' });
    },
    () => {
      endRun();
      calm();
      plan();
    },
  );
}

/** Jugar a la pelota, porque sí. Avisa con dos saltitos antes de abrir. */
function playBall() {
  act(
    async (t) => {
      send({ type: 'SET_EXPRESSION', expression: 'normal' });
      for (let i = 0; i < 2; i++) {
        characterFx.emit('hop');
        if (!(await t.wait(420))) return;
      }
      if (!free() || cursorInTheWay()) return;
      send({ type: 'OPEN', panel: 'play' });
      const until = performance.now() + between(BORED.playMs);
      while (performance.now() < until) {
        if (!(await t.wait(400)) || !showing('play')) return;
      }
      // Termina con una voltereta.
      send({ type: 'SET_EXPRESSION', expression: 'happy' });
      characterFx.emit('spin');
      if (!(await t.wait(900))) return;
      if (showing('play')) send({ type: 'CLOSE' });
    },
    () => {
      if (island.getState().expression === 'happy') send({ type: 'SET_EXPRESSION', expression: 'normal' });
      plan();
    },
  );
}

/** Cosas pequeñas sin abrir la isla. */
function fidget() {
  const kind = Math.floor(Math.random() * 3);
  act(
    async (t) => {
      if (kind === 0) {
        characterFx.emit('hop');
        if (!(await t.wait(380))) return;
        characterFx.emit('hop');
        await t.wait(400);
      } else if (kind === 1) {
        // Mira a un lado y al otro.
        lookY.set(15);
        for (const x of [-600, 600, -600]) {
          lookX.set(x);
          if (!(await t.wait(750))) return;
        }
      } else {
        // Se estira bostezando.
        send({ type: 'SET_EXPRESSION', expression: 'content' });
        characterFx.emit('stretch');
        await t.wait(1300);
      }
    },
    () => {
      if (kind === 1) stopLooking();
      if (kind === 2 && island.getState().expression === 'content') send({ type: 'SET_EXPRESSION', expression: 'normal' });
    },
  );
}

/** Siesta: bosteza, se acuesta con la isla grande un rato y luego sigue durmiendo con la isla cerrada. */
function nap() {
  let asleep = false;
  act(
    async (t) => {
      send({ type: 'SET_EXPRESSION', expression: 'content' });
      characterFx.emit('stretch');
      if (!(await t.wait(1300)) || !free() || cursorInTheWay()) return;
      send({ type: 'OPEN', panel: 'nap' });
      const until = performance.now() + between(BORED.napShownMs);
      while (performance.now() < until) {
        if (!(await t.wait(400)) || !showing('nap')) return;
      }
      send({ type: 'CLOSE' });
      if (!(await t.wait(600))) return;
      asleep = island.getState().mode === 'compact';
    },
    () => {
      if (!asleep) {
        calm();
        return plan();
      }
      napping = true;
      napUntil = performance.now() + between(BORED.napMs) / speed;
      characterFx.emit('zzz');
    },
  );
}

/** Elige qué le apetece: cualquier cosa menos lo último que hizo. */
function whimsy() {
  const options = (['ball', 'run', 'nap'] as const).filter((a) => a !== lastActivity);
  lastActivity = options[Math.floor(Math.random() * options.length)];
  if (lastActivity === 'ball') playBall();
  else if (lastActivity === 'run') run();
  else nap();
}

async function tick() {
  if (acting || checking) return;
  if (!settings.get().playAlone || reducedMotion()) {
    if (napping) wake();
    return plan();
  }
  if (!free()) return;
  const now = performance.now();
  if (napping) {
    if (now < napUntil) characterFx.emit('zzz');
    else wake();
    return;
  }
  const whim = now >= nextWhim;
  if (!whim && now < nextFidget) return;

  // Con un juego o un vídeo a pantalla completa, o si no estás, se queda quieta.
  checking = true;
  const ok = await bridge.canPlay().catch(() => false);
  checking = false;
  if (acting || !free()) return;
  if (!ok) {
    nextWhim = Math.max(nextWhim, now + BORED.retryMs / speed);
    nextFidget = now + BORED.retryMs / speed;
    return;
  }
  if (!whim) {
    nextFidget = now + between(BORED.fidgetEveryMs) / speed;
    return fidget();
  }
  if (!cursorInTheWay()) whimsy();
}

/** Empieza a tener ganas de cosas. Devuelve cómo parar. */
export function startBoredom() {
  plan();
  let timer = window.setInterval(() => void tick(), BORED.tickMs);
  // Cualquier cosa que pase en la isla y no sea suya cuenta como hacerle caso.
  const offState = island.subscribe(() => {
    if (!acting) attention();
  });
  const offCursor = bridge.onCursor((c) => {
    if (c.inside && napping) attention();
  });
  if (import.meta.env.DEV) {
    void import('../demo/trigger');
    // Pruebas automáticas: reloj acelerado y jugar ya.
    (window as unknown as { __islaBored: unknown }).__islaBored = {
      speed(k: number) {
        speed = k;
        window.clearInterval(timer);
        timer = window.setInterval(() => void tick(), BORED.tickMs / k);
        plan();
      },
      play: playBall,
      run,
      nap,
      state: () => ({ acting, napping, lastActivity, nextWhimS: (nextWhim - performance.now()) / 1000 }),
    };
  }
  return () => {
    window.clearInterval(timer);
    offState();
    offCursor();
  };
}
