// Modo demo (solo en desarrollo). Con la isla con foco (un clic en ella), las teclas
// 1 a 8 disparan las escenas A a H. Las de las fases siguientes aún no hacen nada.
import { useEffect } from 'react';
import { AnimatePresence, animate, motion } from 'motion/react';
import { mockChatQuestion, mockFileName, mockPermissionCommand, mockTask } from './mock';
import { sendChatMessage, sora } from '../api';
import { fileOpacity } from '../drop';
import { dragDrop, dragHover } from '../scenes/eat';
import { runScene } from '../scenes/runner';
import { greet, sleep } from '../scenes/scenes';
import { hit } from '../scenes/hits';
import { island, useIsland } from '../state/store';
import { shapeOf } from '../state/machine';

const SCENES: { key: string; label: string; ready: boolean }[] = [
  { key: '1', label: 'saludo', ready: true },
  { key: '2', label: 'inicio', ready: true },
  { key: '3', label: 'permiso', ready: true },
  { key: '4', label: 'terminado', ready: true },
  { key: '5', label: 'archivo', ready: true },
  { key: '6', label: 'chat', ready: true },
  { key: '7', label: 'golpes', ready: true },
  { key: '8', label: 'dormir', ready: true },
];

const lastStep = mockTask.steps.length - 1;

/** B: tarea nueva y la isla abierta en Inicio; los pasos avanzan solos cada 2.4 s. */
function demoHome() {
  sora.setTask(mockTask);
  runScene(async (t) => {
    island.send({ type: 'OPEN', panel: 'home' });
    for (let i = 1; i < lastStep; i++) {
      if (!(await t.wait(2400))) return;
      sora.updateStep(i);
    }
  });
}

/** C: en el último paso (el push) pide permiso. */
function demoPermission() {
  sora.setTask({ ...mockTask, current: lastStep });
  void sora.requestPermission({ command: mockPermissionCommand }).then((d) => {
    console.log(`[isla] demo: permiso ${d === 'allow' ? 'concedido' : 'denegado'}`);
  });
}

/** D: la tarea termina. */
function demoFinish() {
  if (!island.getState().task) sora.setTask({ ...mockTask, current: lastStep });
  sora.finish();
}

/**
 * E: simula arrastrar un archivo con nuestro propio icono. Entra por abajo a la derecha,
 * cruza la isla (Sora lo persigue con la boca abierta), se queda encima y se suelta.
 * No usa el ejecutor de escenas: dragHover cancela la escena en curso a cada paso.
 */
const DRAG_PATH: [number, number][] = [
  [270, 262],
  [150, 150],
  [10, 112],
  [-170, 124],
  [-110, 70],
  [-70, 58],
];
let demoDrag: { stop(): void } | undefined;

function demoFile() {
  demoDrag?.stop();
  const s = island.getState();
  if (s.panel === 'upload' || s.permission) return;
  const segments = DRAG_PATH.length - 1;
  fileOpacity.set(1);
  const at = (t: number) => {
    const k = Math.min(segments - 1e-6, t * segments);
    const i = Math.floor(k);
    const f = k - i;
    const e = f * f * (3 - 2 * f); // suave en cada tramo
    const [x0, y0] = DRAG_PATH[i];
    const [x1, y1] = DRAG_PATH[i + 1];
    return [x0 + (x1 - x0) * e, y0 + (y1 - y0) * e] as const;
  };
  const move = animate(0, 1, { duration: 2.8, ease: 'linear', onUpdate: (t) => dragHover(...at(t)) });
  let hold: number | undefined;
  demoDrag = {
    stop() {
      move.stop();
      window.clearTimeout(hold);
    },
  };
  void move.then(() => {
    const [x, y] = at(1);
    // Se queda encima un momento, temblando un poco, para que Sora llegue y lo vea.
    let n = 0;
    const wiggle = () => {
      if (++n > 14) return dragDrop(x, y, mockFileName);
      dragHover(x + Math.sin(n) * 2, y + Math.cos(n * 1.3) * 1.5);
      hold = window.setTimeout(wiggle, 50);
    };
    wiggle();
  });
}

/** F: abre el chat sobre el archivo y escribe una pregunta letra a letra. */
function demoChat() {
  demoDrag?.stop();
  sora.openChat({ file: island.getState().file?.name ?? mockFileName });
  runScene(async (t) => {
    if (!(await t.wait(650))) return;
    for (let i = 1; i <= mockChatQuestion.length; i++) {
      island.send({ type: 'CHAT_DRAFT', text: mockChatQuestion.slice(0, i) });
      if (!(await t.wait(28 + Math.random() * 40))) return;
    }
    if (!(await t.wait(350))) return;
    void sendChatMessage();
  });
}

/** G: tres golpes seguidos (abre Inicio antes si hace falta). */
let demoTimers: number[] = [];
function later(ms: number, fn: () => void) {
  demoTimers.push(window.setTimeout(fn, ms));
}
function clearDemoTimers() {
  demoTimers.forEach((t) => window.clearTimeout(t));
  demoTimers = [];
}

function demoHits() {
  clearDemoTimers();
  const s = island.getState();
  const needsOpen = s.mode !== 'open' || s.panel === 'greeting';
  if (needsOpen) island.send({ type: 'OPEN', panel: 'home' });
  const start = needsOpen ? 600 : 0;
  [0, 700, 1400].forEach((ms) => later(start + ms, hit));
}

/** H: se duerme, y a los 2.5 s vuelve saludando. */
function demoSleep() {
  clearDemoTimers();
  sleep();
  later(2500, () => greet());
}

const ACTIONS: Record<string, () => void> = {
  '7': demoHits,
  '8': demoSleep,
  '1': greet,
  '2': demoHome,
  '3': demoPermission,
  '4': demoFinish,
  '5': demoFile,
  '6': demoChat,
};

/** No dispara la demo mientras escribes en el chat. */
function typing(e: KeyboardEvent) {
  const el = e.target as HTMLElement | null;
  return Boolean(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable));
}

function useDemoKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey || e.repeat || typing(e)) return;
      ACTIONS[e.key]?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

function Legend() {
  const state = useIsland();
  const open = state.mode === 'open';
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="dev-legend"
          style={{ top: shapeOf(state).h + 8 }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { delay: 0.3 } }}
          exit={{ opacity: 0, transition: { duration: 0.1 } }}
        >
          Demo:{' '}
          {SCENES.map((s, i) => (
            <span key={s.key} className={s.ready ? undefined : 'dev-off'}>
              {i > 0 && ' · '}
              <b>{s.key}</b> {s.label}
            </span>
          ))}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function DevPanel() {
  useDemoKeys();
  return <Legend />;
}
