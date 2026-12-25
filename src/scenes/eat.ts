// Escena E — Comer un archivo.
//
// dragHover → la isla se abre en "+", Sora persigue el archivo (con retraso e
//   inclinándose), abre la boca según la cercanía y pone ojos felices si lo tiene encima.
// dragDrop  → si cae dentro de la isla: el archivo cae en la boca, se la traga, mastica,
//   se convierte en la perilla de la barra de subida, ✓ al 100 %, y pasa a "listo".
//   Si cae fuera: cierra la boca y vuelve a su sitio.
import { animate } from 'motion/react';
import { cancelScene, runScene } from './runner';
import { characterFx } from '../fx';
import { play } from '../sound';
import { characterAt, chaseTarget, fileOpacity, fileScale, fileX, fileY, mouthOpen } from '../drop';
import { CHASE_LIMIT, DROP_REST } from '../layout';
import { island } from '../state/store';
import { CHARACTER, ISLAND, LIFE } from '../tokens';

const send = island.send;
const BODY_H = CHARACTER.base.h;

/** ¿Abrió la isla el propio arrastre? Entonces, si no sueltan nada, la vuelve a cerrar. */
let openedByDrag = false;
/** ¿Está en marcha el "comer → subir"? Mientras tanto se ignoran nuevos arrastres. */
let eating = false;

function proximity(x: number, y: number) {
  const s = characterAt.scale.get();
  const mouthY = characterAt.y.get() - (BODY_H * s) / 2 + 8 * s;
  const dx = x - characterAt.x.get();
  const dy = mouthY - y; // positivo: el archivo está por encima de la boca
  const d = Math.hypot(dx * 0.8, Math.max(0, -dy) * 1.6 + Math.max(0, dy));
  return Math.max(0, Math.min(1, 1 - (d - LIFE.eatNear) / LIFE.eatReach));
}

function releaseChase() {
  chaseTarget.set(0);
  animate(mouthOpen, 0, { duration: 0.15 });
  if (island.getState().expression === 'happy') send({ type: 'SET_EXPRESSION', expression: 'normal' });
}

/** Un archivo arrastrado está en (x, y) de la isla. */
export function dragHover(x: number, y: number) {
  if (eating) return;
  const s = island.getState();
  if (s.permission) return;
  if (s.panel !== 'drop' || s.mode !== 'open') {
    cancelScene();
    openedByDrag = s.mode !== 'open';
    send({ type: 'SET_GESTURE', gesture: 'none' });
    send({ type: 'DRAG_OVER' });
  } else {
    cancelScene(); // por si había una "vuelta a su sitio" pendiente
  }
  fileX.set(x);
  fileY.set(y);

  // Persigue en horizontal, dentro de la zona.
  chaseTarget.set(Math.max(-CHASE_LIMIT, Math.min(CHASE_LIMIT, x)) - DROP_REST.x);

  const p = proximity(x, y);
  mouthOpen.set(p);
  const above = p > 0.8 && Math.abs(x - characterAt.x.get()) < 18;
  send({ type: 'SET_EXPRESSION', expression: above ? 'happy' : 'normal' });
}

/** El archivo salió de la ventana o el arrastre terminó sin soltarlo en la isla. */
export function dragLeave() {
  if (eating) return;
  const s = island.getState();
  if (s.panel !== 'drop') return;
  releaseChase();
  fileOpacity.set(0);
  runScene(async (t) => {
    if (!(await t.wait(700))) return;
    if (openedByDrag) send({ type: 'CLOSE' });
    else send({ type: 'SELECT_TAB', tab: 'home' });
    openedByDrag = false;
  });
}

/** Se soltó un archivo en (x, y). */
/** Devuelve si Sora se comió el archivo. */
export function dragDrop(x: number, y: number, name: string): boolean {
  if (eating) return false;
  const s = island.getState();
  const w = ISLAND.expanded.w;
  const insideIsland = s.panel === 'drop' && Math.abs(x) < w / 2 && y >= 0 && y < ISLAND.expanded.h;
  if (!insideIsland) {
    dragLeave();
    return false;
  }
  eat(x, y, name);
  return true;
}

function eat(x: number, y: number, name: string) {
  eating = true;
  openedByDrag = false;
  runScene(
    async (t) => {
      // 1. El archivo cae en la boca encogiéndose y desvaneciéndose.
      const s = characterAt.scale.get();
      const mouthX = characterAt.x.get();
      const mouthY = characterAt.y.get() - (BODY_H * s) / 2 + 10 * s;
      fileX.set(x);
      fileY.set(y);
      fileScale.set(1);
      fileOpacity.set(1);
      send({ type: 'SET_EXPRESSION', expression: 'happy' });
      animate(mouthOpen, 1, { duration: 0.1 });
      const fall = { duration: 0.28, ease: [0.5, 0, 0.9, 0.6] as const };
      animate(fileX, mouthX, fall);
      animate(fileY, mouthY, fall);
      animate(fileScale, 0.25, fall);
      animate(fileOpacity, 0, { duration: 0.28, ease: 'easeIn' });
      if (!(await t.wait(260))) return;

      // 2. Cierra la boca, se aplasta, rebota y queda satisfecho masticando dos veces.
      animate(mouthOpen, 0, { duration: 0.12 });
      characterFx.emit('gulp');
      play('gulp');
      send({ type: 'SET_EXPRESSION', expression: 'content' });
      if (!(await t.wait(380))) return;
      characterFx.emit('chew');
      if (!(await t.wait(700))) return;

      // 3. Se encoge y se convierte en la perilla de la barra de subida.
      chaseTarget.set(0);
      send({ type: 'SET_EXPRESSION', expression: 'normal' });
      send({ type: 'UPLOAD_START', name });
      if (!(await t.wait(450))) return;

      // 4. Sube (datos de prueba): avance irregular hasta el 100 %.
      let progress = 0;
      while (progress < 1) {
        progress = Math.min(1, progress + 0.012 + Math.random() * 0.03);
        send({ type: 'UPLOAD_PROGRESS', progress });
        if (!(await t.wait(50))) return;
      }

      // 5. ✓ verde que salta sobre él (lo dibuja la vista de subida al llegar al 100 %),
      //    ojos felices, tinte menta.
      send({ type: 'SET_STATUS', status: 'done' });
      send({ type: 'SET_EXPRESSION', expression: 'happy' });
      if (!(await t.wait(1000))) return;

      // 6. Crece y viaja a la izquierda: "archivo listo".
      send({ type: 'FILE_READY' });
      if (!(await t.wait(900))) return;
      send({ type: 'SET_EXPRESSION', expression: 'normal' });
    },
    () => {
      eating = false;
      releaseChase();
      fileOpacity.set(0);
      send({ type: 'SET_EXPRESSION', expression: 'normal' });
    },
  );
}

/** Al terminar (o cancelarse) la escena se puede volver a arrastrar. */
island.subscribe(() => {
  const p = island.getState().panel;
  if (eating && (p === 'ready' || island.getState().mode !== 'open')) eating = false;
});
