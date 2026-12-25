import { useEffect } from 'react';
import { Island } from './components/Island';
import { bridge } from './bridge';
import { island } from './state/store';
import { isAlonePanel, canAutoClose } from './state/machine';
import { cancelScene } from './scenes/runner';
import { greet, sleep } from './scenes/scenes';
import { MotionConfig } from 'motion/react';
import { useSettings } from './settings';
import { play } from './sound';
import type { Panel } from './state/machine';
import { dragDrop, dragHover, dragLeave } from './scenes/eat';
import { rememberFile } from './claude';
import { startHistory } from './history';
import { startVoice } from './voice/voice';
import { startScreen } from './screen';
import { startBall } from './play/ball';
import { startBoredom } from './play/boredom';
import { TIMING } from './tokens';
import { viewMs } from './voice/reply';
import { startCursorFeed } from './cursor';
import { originX, originY } from './dock';
import { DevPanel } from './demo/DevPanel';

/** Cuánto esperar tras salir el cursor: en el chat, según lo larga que sea la última respuesta. */
function leaveDelay() {
  const { panel, chat, voice } = island.getState();
  // La vista de voz se cierra sola cuando termina (src/voice/voice.ts): esto es solo de respaldo.
  if (panel === 'voice') return Math.max(4000, viewMs(voice.view?.text ?? ''));
  if (isAlonePanel(panel)) return TIMING.playLeaveCloseMs;
  if (panel !== 'chat') return TIMING.hoverLeaveCloseMs;
  const { minMs, perWordMs, maxMs } = TIMING.chatLeaveClose;
  const last = [...chat.messages].reverse().find((m) => m.role === 'sora');
  const words = last?.text.split(/\s+/).filter(Boolean).length ?? 0;
  return Math.min(maxMs, Math.max(minMs, words * perWordMs));
}

function closeIfAllowed() {
  if (!canAutoClose(island.getState())) return;
  cancelScene();
  island.send({ type: 'CLOSE' });
}

/**
 * Cierre automático: clic fuera (la ventana pierde el foco), Escape, o un rato después de
 * que el cursor sale. Lo de "sale" solo cuenta si el cursor estuvo dentro desde que se
 * abrió: una vista que se abre sola (permiso, terminado) no se cierra antes de que la veas.
 */
function useAutoClose() {
  useEffect(() => {
    let timer: number | undefined;
    let lastInside = false;
    let armed = false;
    let wasOpen = false;
    const cancel = () => {
      if (timer !== undefined) window.clearTimeout(timer);
      timer = undefined;
    };

    const arm = () => {
      if (lastInside || !armed || island.getState().mode !== 'open') return cancel();
      timer ??= window.setTimeout(() => {
        timer = undefined;
        closeIfAllowed();
      }, leaveDelay());
    };

    const offCursor = bridge.onCursor(({ inside }) => {
      lastInside = inside;
      if (inside) armed = true;
      arm();
    });

    let wasBusy = false;
    const offState = island.subscribe(() => {
      const { mode, chat, voice } = island.getState();
      const open = mode === 'open';
      if (open && !wasOpen) armed = lastInside;
      // Abierta por voz: no hace falta pasar el ratón para que luego se cierre sola.
      const listening = voice.phase === 'listening' || voice.phase === 'transcribing' || voice.phase === 'acting';
      if (open && listening) armed = true;
      if (!open) cancel();
      wasOpen = open;
      // Sora acaba de terminar de responder con el cursor fuera: la cuenta empieza ahora.
      const busy = chat.waiting || chat.streaming || listening;
      if (wasBusy && !busy) {
        cancel();
        arm();
      }
      wasBusy = busy;
    });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeIfAllowed();
    };

    window.addEventListener('blur', closeIfAllowed);
    window.addEventListener('keydown', onKey);
    return () => {
      cancel();
      offCursor();
      offState();
      window.removeEventListener('blur', closeIfAllowed);
      window.removeEventListener('keydown', onKey);
    };
  }, []);
}

/** Abrir desde la bandeja: si estaba dormida, despierta saludando y se queda abierta. */
function openFromOutside(panel: Panel) {
  const { mode } = island.getState();
  if (mode === 'hidden' || mode === 'dozing') return greet(panel);
  cancelScene();
  island.send({ type: 'OPEN', panel: panel === 'home' ? undefined : panel });
}

/** Sonido al abrirse la isla (por clic o sola). */
function useOpenSound() {
  useEffect(() => {
    let wasOpen = island.getState().mode === 'open';
    return island.subscribe(() => {
      const open = island.getState().mode === 'open';
      // Si se abre para jugar sola, no hace ruido; al llamarla por voz, suena el suyo (voice.ts).
      const { panel } = island.getState();
      if (open && !wasOpen && !isAlonePanel(panel) && panel !== 'voice') play('open');
      wasOpen = open;
    });
  }, []);
}

function useMainCommands() {
  useEffect(
    () =>
      bridge.onCommand((cmd) => {
        if (cmd === 'open') openFromOutside('home');
        if (cmd === 'open-settings') openFromOutside('settings');
        if (cmd === 'sleep') sleep();
        if (cmd === 'wake') greet();
        // El arrastre terminó fuera (o Windows no avisó con dragleave).
        if (cmd === 'drag-end') dragLeave();
      }),
    [],
  );
}

const hasFiles = (e: DragEvent) => Boolean(e.dataTransfer?.types.includes('Files'));
/** Coordenadas de la isla: x desde el centro, y desde el borde superior. */
const toIsland = (e: DragEvent) => [e.clientX - originX.get(), e.clientY - originY.get()] as const;

/**
 * Escena E con archivos de verdad. El proceso principal vuelve interactiva toda la ventana
 * mientras pasa por ella un arrastre que empezó fuera, así Windows nos entrega el archivo.
 * Solo se usa el nombre: el contenido no se lee en esta fase.
 */
function useFileDrag() {
  useEffect(() => {
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault(); // permite soltar
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      dragHover(...toIsland(e));
    };
    const leave = (e: DragEvent) => {
      // dragleave también salta al pasar de un elemento a otro: solo cuenta salir de la ventana.
      if (hasFiles(e) && e.relatedTarget === null) dragLeave();
    };
    const drop = (e: DragEvent) => {
      e.preventDefault(); // nunca navegar al archivo
      const file = e.dataTransfer?.files[0];
      if (!file) return dragLeave();
      if (dragDrop(...toIsland(e), file.name)) rememberFile(file);
    };
    window.addEventListener('dragenter', over);
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', over);
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, []);
}

export function App() {
  useFileDrag();
  useAutoClose();
  useMainCommands();
  useOpenSound();
  useEffect(startCursorFeed, []);
  useEffect(startHistory, []);
  useEffect(startVoice, []);
  useEffect(startScreen, []);
  useEffect(startBall, []);
  useEffect(startBoredom, []);
  const { reducedMotion } = useSettings();

  // Escena A al iniciar: la isla baja desde el borde y Sora saluda.
  useEffect(() => {
    const t = window.setTimeout(() => greet(), 400);
    return () => window.clearTimeout(t);
  }, []);

  // Animaciones reducidas: motion deja de animar posiciones y escalas declarativas
  // (solo funde la opacidad); partículas, temblores y giros se apagan donde se disparan.
  return (
    <MotionConfig reducedMotion={reducedMotion ? 'always' : 'never'}>
      <Island />
      {/* Teclas y barra de demo: solo con `npm run dev:demo` (nunca en la app normal ni empaquetada). */}
      {import.meta.env.DEV && import.meta.env.VITE_DEMO === '1' && (
        <div className="dev-layer">
          <DevPanel />
        </div>
      )}
    </MotionConfig>
  );
}
