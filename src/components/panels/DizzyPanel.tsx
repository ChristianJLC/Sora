import { WideCard } from './common';
import { GLOW } from '../../tokens';

/**
 * Escena G, tercer golpe: resplandor rosado. Sin barra superior: en la referencia, la
 * tarjeta queda en su sitio de siempre y arriba solo queda el negro de la isla.
 */
export function DizzyPanel({ delay }: { delay: number }) {
  return (
    <WideCard delay={delay} glow={GLOW.dizzy} glowAt="58% 118%">
      <div className="summary">Demasiados golpes.</div>
      <div className="muted">Dame un segundo, vuelvo en tres.</div>
    </WideCard>
  );
}
