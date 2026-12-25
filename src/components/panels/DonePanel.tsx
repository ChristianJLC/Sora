import { Button, WideCard } from './common';
import { cancelScene } from '../../scenes/runner';
import { island, useIsland } from '../../state/store';
import { GLOW } from '../../tokens';

function close() {
  cancelScene();
  island.send({ type: 'CLOSE' });
}

/**
 * Escena D — Terminado. Resplandor verde, "[tarea] terminado", resumen del último paso,
 * "Abrir" y "OK". OK cierra a compacta, donde conserva el tinte verde.
 */
export function DonePanel({ delay }: { delay: number }) {
  const { task, result } = useIsland();

  return (
    <WideCard delay={delay} glow={GLOW.done} glowAt="46% 135%">
      <div className="alert-head">
        <span className="dot dot-done" />
        <span className="title ellipsis">{task?.name ?? 'Tarea'}</span>
        <span className="muted">terminado</span>
      </div>
      <div className="summary ellipsis">{result?.summary ?? 'Listo'}</div>
      <div className="alert-actions">
        {/* Con datos de prueba no hay nada que abrir: por ahora también cierra. */}
        <Button variant="white" onClick={close}>
          Abrir
        </Button>
        <Button variant="gray" onClick={close}>
          OK
        </Button>
      </div>
    </WideCard>
  );
}
