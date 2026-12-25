import { AnimatePresence, motion } from 'motion/react';
import { CHARACTER, SPRING, STATUS_COLOR } from '../../tokens';
import type { Status } from '../../state/machine';

const { size, border, x, y } = CHARACTER.badge;

function Glyph({ status }: { status: Status }) {
  if (status === 'working') {
    return (
      <span className="badge-dots">
        <i />
        <i />
        <i />
      </span>
    );
  }
  if (status === 'permission') return <span className="badge-bang">!</span>;
  if (status === 'listening') return <span className="badge-pulse" />;
  return null;
}

/** Insignia de 16 px arriba a la izquierda, con borde negro; entra de escala 0 a 1 con rebote. */
export function Badge({ status }: { status: Status }) {
  return (
    <AnimatePresence>
      {status !== 'idle' && (
        <motion.div
          key={status}
          className="badge"
          style={{
            left: x,
            top: y,
            width: size,
            height: size,
            borderWidth: border,
            background: STATUS_COLOR[status].badge,
          }}
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          exit={{ scale: 0, transition: { duration: 0.12, ease: 'easeIn' } }}
          transition={SPRING.badge}
        >
          <Glyph status={status} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
