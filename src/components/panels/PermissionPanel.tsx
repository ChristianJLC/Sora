import { useEffect, useRef } from 'react';
import { Button, WideCard } from './common';
import { answerPermission } from '../../api';
import { useIsland } from '../../state/store';
import { GLOW } from '../../tokens';

/**
 * Escena C — Pide permiso. Resplandor ámbar, el comando en monoespaciada y
 * "Denegar [N]" / "Permitir [Y]". Las teclas solo funcionan si la isla tiene el foco
 * (se abre sola sin robarlo; basta un clic en ella).
 */
export function PermissionPanel({ delay }: { delay: number }) {
  const { task, permission: live } = useIsland();
  // Al responder, el permiso desaparece del estado pero la vista aún se está desvaneciendo:
  // sigue mostrando el último para que la salida no sea un corte.
  const shown = useRef(live);
  if (live) shown.current = live;
  const permission = shown.current;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
      const k = e.key.toLowerCase();
      if (k === 'y') answerPermission('allow');
      if (k === 'n') answerPermission('deny');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!permission) return null;

  // Sora quiere ver tu pantalla: una sola captura, ahora, y no se guarda.
  if (permission.kind === 'screen') {
    return (
      <WideCard delay={delay} glow={GLOW.permission} glowAt="38% 135%">
        <div className="alert-head">
          <span className="dot" />
          <span className="title ellipsis">¿Permitir ver la pantalla?</span>
        </div>
        <div className="muted ellipsis">Solo una captura, ahora mismo. No se guarda.</div>
        <div className="alert-actions">
          <Button variant="gray" shortcut="N" onClick={() => answerPermission('deny')}>
            No
          </Button>
          <Button variant="white" shortcut="Y" onClick={() => answerPermission('allow')}>
            Permitir
          </Button>
        </div>
      </WideCard>
    );
  }

  return (
    <WideCard delay={delay} glow={GLOW.permission} glowAt="38% 135%">
      <div className="alert-head">
        <span className="dot" />
        <span className="title ellipsis">{task?.name ?? 'Una tarea'}</span>
        <span className="muted">necesita permiso</span>
      </div>
      <div className="mono ellipsis" title={permission.command}>
        {permission.command}
      </div>
      <div className="alert-actions">
        <Button variant="gray" shortcut="N" onClick={() => answerPermission('deny')}>
          Denegar
        </Button>
        <Button variant="white" shortcut="Y" onClick={() => answerPermission('allow')}>
          Permitir
        </Button>
      </div>
    </WideCard>
  );
}
