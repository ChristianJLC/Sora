import { motion, useTransform } from 'motion/react';
import { characterAt } from '../../drop';
import { Button, cardStyle, Glow, WideCard } from './common';
import { contentIn } from '../presets';
import { sora } from '../../api';
import { DROP_REST, DROP_ZONE, UPLOAD_BAR } from '../../layout';
import { island, useIsland } from '../../state/store';
import { CHARACTER, GLOW, ISLAND, TIMING } from '../../tokens';

const HALF = ISLAND.expanded.w / 2;
// Lo que Sora sabe leer (ver electron/claude.ts y electron/extract.ts).
const TAGS = ['PDF', 'Word', 'Excel', 'PowerPoint', 'Imágenes', 'Texto'];

/** Escena E — Zona de soltar: borde punteado verde, resplandor desde abajo, texto y etiquetas. */
export function DropPanel({ delay }: { delay: number }) {
  const textLeft = DROP_REST.x + CHARACTER.size.expanded / 2 + 26 - DROP_ZONE.x;
  // Como en la referencia, el verde nace bajo el personaje y lo acompaña cuando persigue el archivo.
  const glowX = useTransform(characterAt.x, (x) => x - DROP_ZONE.x - 160);
  return (
    <motion.div className="drop-zone" style={cardStyle(DROP_ZONE)} {...contentIn(delay + TIMING.stagger)}>
      <motion.div
        className="drop-glow"
        style={{ x: glowX, top: DROP_ZONE.h - 150, background: `radial-gradient(closest-side, ${GLOW.drop}, transparent)` }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: GLOW.enterS, ease: 'easeOut', delay }}
      />
      <div className="drop-copy" style={{ left: textLeft }}>
        <div className="drop-title">Suelta tus archivos aquí</div>
        <div className="tags">
          {TAGS.map((t) => (
            <span key={t} className="tag">
              {t}
            </span>
          ))}
        </div>
      </div>
    </motion.div>
  );
}

/**
 * Subida: "Subiendo archivo.pdf", porcentaje y barra. El personaje (encogido) es la perilla
 * y el relleno verde lo empuja. Al 100 %, un ✓ verde salta sobre él.
 */
export function UploadPanel({ delay }: { delay: number }) {
  const { upload, file } = useIsland();
  const progress = upload?.progress ?? 1;
  const name = upload?.name ?? file?.name ?? 'archivo';
  const left = UPLOAD_BAR.x0 + HALF;
  const width = UPLOAD_BAR.x1 - UPLOAD_BAR.x0;
  const done = progress >= 1;

  return (
    <motion.div className="upload" {...contentIn(delay)}>
      <Glow color={GLOW.drop} at="30% 140%" />
      <div className="upload-label" style={{ left, width, top: UPLOAD_BAR.y - 42 }}>
        <span className="ellipsis">Subiendo {name}</span>
        {/* Al 100 % el porcentaje deja sitio al ✓ que salta sobre Sora. */}
        {!done && <span className="upload-pct">{Math.round(progress * 100)} %</span>}
      </div>
      <div className="upload-track" style={{ left, width, top: UPLOAD_BAR.y - 2 }}>
        <div className="upload-fill" style={{ width: `${progress * 100}%` }} />
      </div>
      {done && (
        <motion.div
          className="upload-check"
          // Justo encima de la perilla (Sora, al final de la barra).
          style={{ left: left + width - 8, top: UPLOAD_BAR.y - 32 }}
          initial={{ scale: 0, y: 8 }}
          animate={{ scale: 1, y: [8, -8, 0] }}
          transition={{ scale: { type: 'spring', stiffness: 600, damping: 14 }, y: { duration: 0.5, times: [0, 0.45, 1] } }}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
            <circle cx="8" cy="8" r="8" fill="#2FC48D" />
            <path d="m4.6 8.3 2.2 2.2 4.6-4.8" stroke="#fff" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </motion.div>
      )}
    </motion.div>
  );
}

function discard() {
  island.send({ type: 'DISCARD_FILE' });
  island.send({ type: 'CLOSE' });
}

/** "archivo.pdf está listo. ¿Qué quieres hacer?" */
export function ReadyPanel({ delay }: { delay: number }) {
  const { file } = useIsland();
  return (
    <WideCard delay={delay} glow={GLOW.ready}>
      <div className="alert-head">
        <span className="title ellipsis">{file?.name ?? 'El archivo'} está listo.</span>
      </div>
      <div className="muted">¿Qué quieres hacer?</div>
      <div className="alert-actions">
        <Button variant="white" onClick={() => sora.openChat()}>
          Hacer una pregunta
        </Button>
        <Button variant="gray" onClick={discard}>
          Cancelar
        </Button>
      </div>
    </WideCard>
  );
}
