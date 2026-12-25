// Escena G — Golpes. Hacer clic sobre el personaje es pegarle.
//
// Golpe 1: se aplasta y rebota, ojos molestos, halo morado y la isla tiembla 2 px.
// Golpe 2: igual, y aparece una marca roja de enojo arriba a la derecha.
// Golpe 3 (los tres en menos de 3 s): ojos en espiral con mejillas, se tambalea, y la
//   vista rosada "Demasiados golpes." sin barra superior. A los 3 s, ojos felices y a Inicio.
import { runScene } from './runner';
import { characterFx, islandFx } from '../fx';
import { play } from '../sound';
import { island } from '../state/store';
import { isAlonePanel, type IslandState } from '../state/machine';
import { HITS } from '../tokens';

const send = island.send;
let recent: number[] = [];

const reset = () => send({ type: 'SET_EXPRESSION', expression: 'normal' });

/** ¿Se le puede pegar ahora? Solo con la isla abierta y sin una escena que lo necesite quieto. */
export function canHit(state: IslandState) {
  return (
    state.mode === 'open' &&
    !state.permission &&
    state.panel !== 'greeting' &&
    state.panel !== 'drop' &&
    state.panel !== 'upload' &&
    !isAlonePanel(state.panel) &&
    state.panel !== 'dizzy'
  );
}

export function hit() {
  if (!canHit(island.getState())) return;
  const now = performance.now();
  recent = recent.filter((t) => now - t < HITS.windowMs);
  recent.push(now);

  play('hit');
  characterFx.emit('hit');
  islandFx.emit('shake');

  if (recent.length >= 3) {
    recent = [];
    return dizzy();
  }
  if (recent.length === 2) characterFx.emit('anger');

  runScene(async (t) => {
    send({ type: 'SET_EXPRESSION', expression: 'annoyed' });
    if (!(await t.wait(HITS.annoyedMs))) return;
    send({ type: 'SET_EXPRESSION', expression: 'normal' });
  }, reset);
}

function dizzy() {
  runScene(async (t) => {
    send({ type: 'SET_GESTURE', gesture: 'none' });
    send({ type: 'SET_EXPRESSION', expression: 'dizzy' });
    send({ type: 'OPEN', panel: 'dizzy' });
    if (!(await t.wait(HITS.dizzyMs))) return;
    send({ type: 'SET_EXPRESSION', expression: 'happy' });
    send({ type: 'OPEN' }); // Inicio (o el permiso, si llegó uno mientras tanto)
    if (!(await t.wait(900))) return;
    send({ type: 'SET_EXPRESSION', expression: 'normal' });
  }, () => {
    reset();
    // Si se cancela a mitad, no se queda atascada en la vista de mareo.
    if (island.getState().panel === 'dizzy') send({ type: 'OPEN' });
  });
}
