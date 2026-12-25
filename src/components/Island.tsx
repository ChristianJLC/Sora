import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { AnimatePresence, animate, motion, useMotionValue } from 'motion/react';
import { Character } from './character/Character';
import { ClickRings, type Ring } from './ClickRings';
import { CompactGrid } from './CompactGrid';
import { Toolbar } from './Toolbar';
import { Particles } from './Particles';
import { DonePanel } from './panels/DonePanel';
import { HomePanel } from './panels/HomePanel';
import { PermissionPanel } from './panels/PermissionPanel';
import { ChatPanel } from './panels/ChatPanel';
import { DropPanel, ReadyPanel, UploadPanel } from './panels/FilePanels';
import { DizzyPanel } from './panels/DizzyPanel';
import { SettingsPanel } from './panels/SettingsPanel';
import { VoicePanel } from './panels/VoicePanel';
import { PlayPanel } from './panels/PlayPanel';
import { RunPanel } from './panels/RunPanel';
import { NapFront, NapPanel } from './panels/NapPanel';
import { Zzz } from './Zzz';
import { FileIcon } from './FileIcon';
import { contentIn, contentOut } from './presets';
import { cardStyle, WIDE_CARD } from './panels/common';
import { bridge } from '../bridge';
import { dock as dockStore, originX, originY, placeOrigin, useDock } from '../dock';
import { characterTarget, GREETING_SPOT, toFrame } from '../layout';
import { islandFx } from '../fx';
import type { Dock } from '../shared/ipc';
import { canHit, hit } from '../scenes/hits';
import { cancelScene } from '../scenes/runner';
import { reducedMotion } from '../settings';
import { play } from '../sound';
import { island, useIsland } from '../state/store';
import { hasToolbar, isAlonePanel, shapeOf, tabOf, type Panel } from '../state/machine';
import { HALO, HITS, ISLAND, SHADOW, SIDE_CENTER_Y, SPRING, TIMING } from '../tokens';

function PanelContent({ panel, delay }: { panel: Panel; delay: number }) {
  switch (panel) {
    case 'home':
      return <HomePanel delay={delay} />;
    case 'chat':
      return <ChatPanel delay={delay} />;
    case 'drop':
      return <DropPanel delay={delay} />;
    case 'upload':
      return <UploadPanel delay={delay} />;
    case 'ready':
      return <ReadyPanel delay={delay} />;
    case 'dizzy':
      return <DizzyPanel delay={delay} />;
    case 'settings':
      return <SettingsPanel delay={delay} />;
    case 'permission':
      return <PermissionPanel delay={delay} />;
    case 'done':
      return <DonePanel delay={delay} />;
    case 'voice':
      return <VoicePanel delay={delay} />;
    case 'play':
      return <PlayPanel delay={delay} />;
    case 'run':
      return <RunPanel delay={delay} />;
    case 'nap':
      return <NapPanel delay={delay} />;
    case 'greeting':
      // Una sola tarjeta gris vacía detrás: el personaje, el halo y las partículas son el contenido.
      return <motion.div className="card" style={cardStyle(WIDE_CARD)} {...contentIn(delay)} />;
  }
}

/** Halo cálido y tenue detrás del personaje durante el saludo. */
function Halo() {
  const c = toFrame(GREETING_SPOT);
  return (
    <motion.div
      className="halo"
      style={{
        left: c.x - 130,
        top: c.y - 95,
        width: 260,
        height: 190,
        background: `radial-gradient(closest-side, ${HALO}, transparent)`,
      }}
      initial={{ opacity: 0, scale: 0.7 }}
      animate={{ opacity: 1, scale: 1, transition: { duration: 0.5, ease: 'easeOut', delay: 0.15 } }}
      exit={{ opacity: 0, transition: { duration: 0.3 } }}
    />
  );
}

/** Envía al proceso principal la zona real de la isla (también durante la animación). */
function useHitRectReporter() {
  const last = useRef('');
  return useCallback((w: number, h: number) => {
    const rect = { x: Math.round(originX.get() - w / 2), y: Math.round(originY.get()), w: Math.round(w), h: Math.round(h) };
    const key = `${rect.x}|${rect.y}|${rect.w}|${rect.h}`;
    if (key === last.current) return;
    last.current = key;
    bridge.setHitRect(rect);
  }, []);
}

let ringSeq = 0;

/** Cuánto hay que mover el ratón con el botón pulsado para que sea arrastrar y no un clic. */
const DRAG_PX = 6;
/** Desde aquí no se arrastra: son cosas que se pulsan, se escriben o se desplazan. */
const NO_DRAG = 'button, input, textarea, a, .chat-list, .chat-input, .setting-row';

export function Island() {
  const state = useIsland();
  const { dock, dragging, seq } = useDock();
  const shape = shapeOf(state, dock);
  const open = state.mode === 'open';

  // ¿Ya estaba abierta en el render anterior? Decide el retraso del contenido:
  // al abrir espera a que la isla casi llegue; al cambiar de vista entra casi enseguida.
  const wasOpen = useRef(false);
  const enterDelay = wasOpen.current ? TIMING.swapDelay : TIMING.contentDelay;
  useEffect(() => {
    wasOpen.current = open;
  }, [open]);

  // Al cerrar, la isla espera a que el contenido se vaya.
  const islandDelay = open ? 0 : TIMING.closeDelay;

  // Tamaño de la isla como valores de movimiento: los comparten el personaje y la zona activa.
  const w = useMotionValue(shape.w);
  const h = useMotionValue(shape.h);
  const r = useMotionValue(shape.r);

  // Al engancharse a un borde, la isla asoma desde él. La ventana está invisible hasta que
  // avisamos de que ya está dibujada en su sitio (dos cuadros después).
  const lastSeq = useRef(seq);
  useLayoutEffect(() => {
    if (lastSeq.current === seq) return;
    lastSeq.current = seq;
    const from = dock === 'top' ? ISLAND.hidden : ISLAND.sideHidden;
    w.jump(from.w);
    h.jump(from.h);
    r.jump(from.r);
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => bridge.dockReady());
    });
    return () => cancelAnimationFrame(frame);
  }, [seq, dock, w, h, r]);

  useEffect(() => {
    const t = { ...SPRING.island, delay: islandDelay };
    animate(w, shape.w, t);
    animate(h, shape.h, t);
    animate(r, shape.r, t);
  }, [shape.w, shape.h, shape.r, islandDelay, seq, w, h, r]);

  // Escena G: toda la isla tiembla 2 px con cada golpe.
  const shakeX = useMotionValue(0);
  useEffect(
    () =>
      islandFx.on((kind) => {
        if (kind !== 'shake' || reducedMotion()) return;
        const d = HITS.shakePx;
        animate(shakeX, [0, -d, d, -d, d, -d / 2, 0], { duration: HITS.shakeS, ease: 'linear' });
      }),
    [shakeX],
  );

  const report = useHitRectReporter();
  useEffect(() => {
    const sync = () => {
      placeOrigin(dock, w.get(), h.get());
      report(w.get(), h.get());
    };
    sync();
    const offW = w.on('change', sync);
    const offH = h.on('change', sync);
    return () => {
      offW();
      offH();
    };
  }, [w, h, dock, report]);

  const ref = useRef<HTMLDivElement>(null);
  const [rings, setRings] = useState<Ring[]>([]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    const y = e.clientY - box.top;
    const ring: Ring = {
      id: ++ringSeq,
      left:
        dock === 'left' ? `${e.clientX - box.left}px`
        : dock === 'right' ? `calc(100% - ${box.right - e.clientX}px)`
        : `calc(50% + ${e.clientX - (box.left + box.width / 2)}px)`,
      top: dock === 'top' ? `${y}px` : `calc(50% + ${y - box.height / 2}px)`,
    };
    setRings((r) => [...r, ring]);
    play('click');
    dragged.current = false;
    const grabbable = e.button === 0 && e.target instanceof Element && !e.target.closest(NO_DRAG);
    press.current = grabbable ? { x: e.screenX, y: e.screenY } : null;
  };

  // Arrastrarla a otro borde (o a otra pantalla). El proceso principal la mueve y ve cuándo sueltas.
  const press = useRef<{ x: number; y: number } | null>(null);
  const dragged = useRef(false);
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const p = press.current;
    if (!p) return;
    if (!(e.buttons & 1)) {
      press.current = null;
      return;
    }
    if (Math.hypot(e.screenX - p.x, e.screenY - p.y) < DRAG_PX) return;
    press.current = null;
    dragged.current = true;
    dockStore.grab();
  };
  /** Soltar después de arrastrar no es un clic: ni abre la isla ni le pega a Sora. */
  const onClickCapture = (e: MouseEvent) => {
    if (!dragged.current) return;
    dragged.current = false;
    e.stopPropagation();
  };

  // Esquinas: rectas las del borde al que está pegada; mientras la arrastras, todas redondas.
  const square = useMotionValue(0);
  useEffect(() => {
    if (!dragging) return square.set(0);
    square.set(r.get());
    return r.on('change', (v) => square.set(v));
  }, [dragging, r, square]);
  const corner = (...edges: Dock[]) => (edges.includes(dock) ? square : r);

  const onClick = () => {
    // Si está a lo suyo (pelota, carrera, siesta) y la pulsas, lo deja y te atiende.
    const playing = open && isAlonePanel(state.panel);
    // Una respuesta a lo que dijiste: al pulsarla se abre el chat para seguir la conversación.
    if (open && state.panel === 'voice' && state.voice.view?.tone === 'reply') return island.send({ type: 'OPEN_CHAT' });
    if (state.mode !== 'compact' && !playing) return;
    cancelScene();
    island.send({ type: 'OPEN' });
  };

  return (
    <div className={`stage is-${dock}`} style={dock === 'top' ? undefined : { bottom: 'auto', height: SIDE_CENTER_Y * 2 }}>
      <motion.div
        ref={ref}
        className={`island${dragging ? ' is-dragging' : ''}`}
        style={{
          width: w,
          height: h,
          borderTopLeftRadius: corner('top', 'left'),
          borderTopRightRadius: corner('top', 'right'),
          borderBottomLeftRadius: corner('left'),
          borderBottomRightRadius: corner('right'),
          x: shakeX,
        }}
        initial={false}
        animate={{ boxShadow: state.mode === 'hidden' ? SHADOW.hidden : SHADOW.shown }}
        transition={{ duration: 0.25 }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onClickCapture={onClickCapture}
        onClick={onClick}
      >
        {/* Marco de contenido: siempre del tamaño máximo, centrado; la isla lo recorta. */}
        <div className="frame" style={{ width: ISLAND.chat.w, height: ISLAND.chat.h, marginLeft: -ISLAND.chat.w / 2 }}>
          <AnimatePresence>
            {open && hasToolbar(state.panel) && (
              <motion.div key="toolbar" className="toolbar-layer" exit={contentOut}>
                <motion.div {...contentIn(enterDelay)}>
                  <Toolbar active={tabOf(state.panel)} />
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {open && (
              <motion.div key={state.panel} className="panel-layer" exit={contentOut}>
                <PanelContent panel={state.panel} delay={enterDelay} />
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>{open && state.panel === 'greeting' && <Halo key="halo" />}</AnimatePresence>

          <Particles />
        </div>

        <AnimatePresence>{state.mode === 'compact' && <CompactGrid key={dock === 'top' ? 'grid' : 'grid-side'} side={dock !== 'top'} />}</AnimatePresence>

        <Character
          target={characterTarget(state, dock)}
          islandW={w}
          islandH={h}
          expression={state.expression}
          status={state.status}
          gesture={state.gesture}
          breathing={open}
          onHit={canHit(state) ? hit : undefined}
        />

        {/* La manta y el gorro van por delante de Sora. */}
        <div className="frame nap-frame" style={{ width: ISLAND.chat.w, height: ISLAND.chat.h, marginLeft: -ISLAND.chat.w / 2 }}>
          <AnimatePresence>{open && state.panel === 'nap' && <NapFront key="nap" />}</AnimatePresence>
        </div>

        {state.mode === 'compact' && <Zzz side={dock !== 'top'} />}

        <ClickRings rings={rings} onDone={(id) => setRings((r) => r.filter((x) => x.id !== id))} />
      </motion.div>

      <FileIcon />
    </div>
  );
}
