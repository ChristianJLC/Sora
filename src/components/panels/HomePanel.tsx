import { AnimatePresence, motion } from 'motion/react';
import { CHARACTER_GUTTER, cardStyle } from './common';
import { contentIn } from '../presets';
import { MiniFace } from '../MiniFace';
import { ArrowUpRightIcon } from '../icons';
import { HOME } from '../../layout';
import { useIsland } from '../../state/store';
import type { Task } from '../../state/machine';
import { SPRING, TIMING } from '../../tokens';
import { openShortcut, shortcuts } from '../../shortcuts';

const STEP_SPRING = { type: 'spring', stiffness: 420, damping: 34 } as const;

/** Qué dos pasos se ven: el anterior (hecho) y el actual. Al terminar, los dos últimos hechos. */
function visibleSteps(task: Task) {
  const n = task.steps.length;
  const cur = Math.min(task.current, n);
  const indices = cur >= n ? [n - 2, n - 1] : [cur - 1, cur];
  return indices.filter((i) => i >= 0).map((i) => ({ index: i, text: task.steps[i], done: i < cur }));
}

/**
 * Pasos: al avanzar, el actual sube y se apaga, y el nuevo entra desde abajo.
 * Un brillo recorre el texto del paso actual de izquierda a derecha, en bucle.
 */
function Steps({ task }: { task: Task }) {
  return (
    <div className="steps">
      <AnimatePresence mode="popLayout" initial={false}>
        {visibleSteps(task).map((s) => (
          <motion.div
            key={s.index}
            layout="position"
            className={`step ${s.done ? 'step-done' : 'step-current'}`}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12, transition: { duration: 0.16 } }}
            transition={STEP_SPRING}
          >
            <span className="step-glyph">{s.done ? '✓' : '›'}</span>
            <span className={`ellipsis${s.done ? '' : ' shimmer'}`}>{s.text}</span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

function TaskCard({ task }: { task: Task }) {
  const n = task.steps.length;
  return (
    <div className="task" style={{ paddingLeft: CHARACTER_GUTTER }}>
      <div className="task-head">
        <span className="dot" />
        <span className="title ellipsis">{task.name}</span>
        <span className="muted ellipsis">{task.source}</span>
        <span className="spacer" />
        <span className="counter">
          {Math.min(task.current + 1, n)}/{n}
        </span>
        <motion.button type="button" className="mini-btn" aria-label="Abrir tarea" whileTap={{ scale: 0.96 }} transition={SPRING.press}>
          <ArrowUpRightIcon size={12} />
        </motion.button>
      </div>
      <Steps task={task} />
    </div>
  );
}

function NoTask() {
  return (
    <div className="task task-empty" style={{ paddingLeft: CHARACTER_GUTTER }}>
      <div className="title">Todo tranquilo</div>
      <div className="muted">Cuando haya una tarea en marcha, aparecerá aquí.</div>
    </div>
  );
}

/** Escena B — Inicio: tarea en curso a la izquierda, accesos rápidos a la derecha. */
export function HomePanel({ delay }: { delay: number }) {
  const { task } = useIsland();

  return (
    <>
      <motion.div className="card" style={cardStyle(HOME.leftCard)} {...contentIn(delay + TIMING.stagger)}>
        {task ? <TaskCard task={task} /> : <NoTask />}
      </motion.div>

      <motion.div className="card" style={cardStyle(HOME.rightCard)} {...contentIn(delay + TIMING.stagger * 2)}>
        <div className="shortcuts">
          {shortcuts.map((s) => (
            <motion.button
              key={s.id}
              type="button"
              className="shortcut"
              title={`Abrir ${s.label}`}
              whileTap={{ scale: 0.96 }}
              transition={SPRING.press}
              onClick={() => void openShortcut(s.id)}
            >
              <MiniFace color={s.color} size={22} />
              <span className="ellipsis">{s.label}</span>
            </motion.button>
          ))}
        </div>
      </motion.div>
    </>
  );
}
