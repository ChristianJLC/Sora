// La carrera de Sora: va y viene por la isla y frena echando humo justo antes de los accesos.
// A veces no frena a tiempo: se los lleva por delante, se pone nerviosa y vuelve a su sitio
// andando mientras los accesos reaparecen. Aquí va la coreografía; lo dibuja RunPanel.
import { animate } from 'motion/react';
import { lookX, lookY } from '../cursor';
import { characterAt, chaseTarget } from '../drop';
import { characterFx, islandFx, runFx } from '../fx';
import { RUN_SPOT, RUN_STOP_X, RUN_CRASH_X } from '../layout';
import type { SceneContext } from '../scenes/runner';
import { island } from '../state/store';
import { RUN } from '../tokens';

const expression = (e: 'normal' | 'happy' | 'dizzy') => island.send({ type: 'SET_EXPRESSION', expression: e });
const lookAhead = (dir: 1 | -1) => {
  lookX.set(dir * 600);
  lookY.set(RUN_SPOT.y);
};
const puff = (dir: 1 | -1, big: boolean) => runFx.emit({ kind: 'puff', x: characterAt.x.get() + dir * (big ? 20 : 15), dir, big });

/** Corre hasta `to` (desde el centro de la isla), con pasitos y polvo detrás. */
async function dash(t: SceneContext, to: number, seconds: number, ease: 'easeIn' | [number, number, number, number]) {
  const from = characterAt.x.get();
  const dir = to > from ? 1 : -1;
  lookAhead(dir);
  animate(chaseTarget, to - RUN_SPOT.x, { duration: seconds, ease });
  const steps = Math.max(1, Math.round((seconds * 1000) / RUN.stepMs));
  for (let i = 0; i < steps; i++) {
    characterFx.emit('step');
    if (i < steps - 1) puff(-dir as 1 | -1, false);
    if (!(await t.wait((seconds * 1000) / steps))) return false;
  }
  return true;
}

/** Frena derrapando: se echa hacia atrás y sale humo por delante de los pies. */
async function skid(t: SceneContext, dir: 1 | -1) {
  characterFx.emit(dir > 0 ? 'brake-right' : 'brake-left');
  for (let i = 0; i < 6; i++) {
    puff(dir, true);
    if (!(await t.wait(55))) return false;
  }
  return t.wait(420);
}

/** Toda la carrera. Devuelve false si se interrumpió. */
export async function runAround(t: SceneContext, crash: boolean): Promise<boolean> {
  const brake: [number, number, number, number] = [0.45, 0.1, 0.35, 1];
  const laps = crash ? 1 : 1 + Math.round(Math.random());
  for (let i = 0; i < laps; i++) {
    if (!(await dash(t, RUN_STOP_X, RUN.dashS, brake)) || !(await skid(t, 1))) return false;
    if (!(await dash(t, RUN_SPOT.x, RUN.dashS, brake)) || !(await skid(t, -1))) return false;
  }
  if (!crash) {
    lookX.set(Number.NaN);
    lookY.set(Number.NaN);
    expression('happy');
    characterFx.emit('hop');
    return t.wait(900);
  }

  // Esta vez va demasiado rápido.
  if (!(await dash(t, RUN_CRASH_X, RUN.crashS, 'easeIn'))) return false;
  characterFx.emit('hit');
  islandFx.emit('shake');
  runFx.emit({ kind: 'crash' });
  expression('dizzy');
  animate(chaseTarget, RUN_STOP_X - 14 - RUN_SPOT.x, { duration: 0.35, ease: 'easeOut' });
  if (!(await t.wait(1300))) return false;

  // "Ay, ay, ay": mira a todos lados, temblando y con una gota de sudor.
  expression('normal');
  runFx.emit({ kind: 'sweat', on: true });
  for (const x of [600, -600, 600, -600]) {
    lookX.set(x);
    characterFx.emit('shiver');
    if (!(await t.wait(330))) return false;
  }

  // Vuelve a su sitio andando, disimulando.
  lookAhead(-1);
  animate(chaseTarget, 0, { duration: RUN.walkS, ease: 'linear' });
  for (let ms = 0; ms < RUN.walkS * 1000; ms += RUN.walkStepMs) {
    characterFx.emit('step');
    // A mitad de camino, mira atrás por si alguien lo vio.
    if (ms > RUN.walkS * 450 && ms < RUN.walkS * 700) lookX.set(600);
    else lookX.set(-600);
    if (!(await t.wait(RUN.walkStepMs))) return false;
  }
  if (!(await t.wait(200))) return false;

  // Los accesos reaparecen de uno en uno, y ella respira.
  runFx.emit({ kind: 'restore' });
  lookX.set(600);
  if (!(await t.wait(800))) return false;
  runFx.emit({ kind: 'sweat', on: false });
  expression('happy');
  return t.wait(900);
}

/** Deja todo en su sitio, acabe como acabe. */
export function endRun() {
  animate(chaseTarget, 0, { duration: 0 });
  lookX.set(Number.NaN);
  lookY.set(Number.NaN);
}
