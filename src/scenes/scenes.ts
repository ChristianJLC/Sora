import { runScene } from './runner';
import { characterFx, particleFx } from '../fx';
import { CARD_SPOT, GREETING_SPOT, toFrame } from '../layout';
import { play } from '../sound';
import { island } from '../state/store';
import type { Expression, Panel } from '../state/machine';
import { SLEEP } from '../tokens';

const send = island.send;
const resetCharacter = () => {
  send({ type: 'SET_GESTURE', gesture: 'none' });
  send({ type: 'SET_EXPRESSION', expression: 'normal' });
};

/**
 * Escena A — Saludo. La isla baja desde el borde (oculta → expandida) con el personaje
 * solo en el centro: cae estirado y se asienta, estallan las partículas, ojos felices,
 * luego saluda con la mano y a los ~2.5 s esconde las manos y la isla se cierra.
 *
 * También es el despertar (escena H). Con `then`, en vez de cerrarse se queda abierta en
 * esa vista (p. ej. "Abrir" o "Ajustes" desde la bandeja estando dormida).
 */
export function greet(then?: Panel) {
  runScene(async (t) => {
    if (island.getState().mode !== 'hidden') {
      send({ type: 'HIDE' });
      if (!(await t.wait(450))) return;
    }
    send({ type: 'SET_GESTURE', gesture: 'none' });
    send({ type: 'SET_EXPRESSION', expression: 'happy' });
    send({ type: 'OPEN', panel: 'greeting' });
    characterFx.emit('drop');

    if (!(await t.wait(260))) return;
    const c = toFrame(GREETING_SPOT);
    particleFx.emit({ kind: 'rings', x: c.x, y: c.y });

    if (!(await t.wait(700))) return;
    send({ type: 'SET_EXPRESSION', expression: 'normal' });
    send({ type: 'SET_GESTURE', gesture: 'wave' });

    if (!(await t.wait(1540))) return; // ~2.5 s desde que empezó
    send({ type: 'SET_GESTURE', gesture: 'none' });

    if (!(await t.wait(380))) return;
    send(then ? { type: 'OPEN', panel: then } : { type: 'CLOSE' });
  }, resetCharacter);
}

/**
 * Escena H — Dormir. Se cierra si estaba abierta, el personaje se desliza al centro de
 * la isla compacta con los ojos cerrados, la cuadrícula se apaga y la isla sube hasta
 * desaparecer. Al volver, saluda (greet).
 */
export function sleep() {
  runScene(async (t) => {
    const s = island.getState();
    if (s.mode === 'hidden') return;
    send({ type: 'SET_GESTURE', gesture: 'none' });
    // Como en la referencia: primero se cierra a compacta y la cuadrícula se ve un momento;
    // luego se apaga y el personaje se desliza al centro.
    if (s.mode === 'open') {
      send({ type: 'CLOSE' });
      if (!(await t.wait(SLEEP.compactMs))) return;
    }
    send({ type: 'DOZE' });
    send({ type: 'SET_EXPRESSION', expression: 'content' });
    if (!(await t.wait(SLEEP.dozeMs))) return;
    send({ type: 'HIDE' });
    if (!(await t.wait(500))) return;
    send({ type: 'SET_EXPRESSION', expression: 'normal' });
  }, resetCharacter);
}

/**
 * Escena D — Terminado. Se abre sola en "terminado", ojos felices, salto con giro
 * completo y chispitas verdes en lo alto del salto.
 */
export function celebrateFinish(summary: string) {
  runScene(async (t) => {
    const wasOpen = island.getState().mode === 'open';
    send({ type: 'SET_GESTURE', gesture: 'none' });
    send({ type: 'FINISH', summary });
    send({ type: 'SET_EXPRESSION', expression: 'happy' });

    // Si estaba cerrada, espera a que la isla casi llegue.
    if (!(await t.wait(wasOpen ? 200 : 380))) return;
    characterFx.emit('spin');
    play('done');

    if (!(await t.wait(260))) return; // lo alto del salto
    const c = toFrame(CARD_SPOT);
    particleFx.emit({ kind: 'sparks', x: c.x, y: c.y - 16 });

    if (!(await t.wait(1200))) return;
    send({ type: 'SET_EXPRESSION', expression: 'normal' });
  }, resetCharacter);
}

/** Una expresión durante un momento y vuelta a la normal (p. ej. feliz al permitir). */
export function flashExpression(expression: Expression, ms: number) {
  runScene(async (t) => {
    send({ type: 'SET_EXPRESSION', expression });
    if (!(await t.wait(ms))) return;
    send({ type: 'SET_EXPRESSION', expression: 'normal' });
  }, resetCharacter);
}
