import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { cardStyle, CHARACTER_GUTTER, WIDE_CARD } from './common';
import { contentIn } from '../presets';
import { settings, useSettings } from '../../settings';
import { canClearHistory, clearChatHistory } from '../../history';
import { useIsland } from '../../state/store';
import { bridge } from '../../bridge';
import type { Settings, SpotifyStatus } from '../../shared/ipc';
import { SPRING, TIMING } from '../../tokens';

const ROWS: { key: keyof Settings; label: string }[] = [
  { key: 'launchAtLogin', label: 'Iniciar con Windows' },
  { key: 'sound', label: 'Sonido' },
  { key: 'reducedMotion', label: 'Animaciones reducidas' },
  { key: 'rememberChat', label: 'Recordar conversaciones' },
  { key: 'listen', label: 'Escuchar "Oye Sora"' },
  { key: 'playAlone', label: 'Jugar sola' },
];

/** Cuánto espera la confirmación de "Borrar" antes de deshacerse sola. */
const CONFIRM_MS = 3000;

function Switch({ on, label, onToggle }: { on: boolean; label: string; onToggle: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={`switch${on ? ' is-on' : ''}`}
      onClick={(e) => {
        e.stopPropagation(); // la fila entera también lo cambia: que no cuente dos veces
        onToggle();
      }}
    >
      <motion.span className="switch-knob" initial={false} animate={{ x: on ? 14 : 0 }} transition={SPRING.pill} />
    </button>
  );
}

/** Borrar el historial en dos toques: el primero pide confirmación, el segundo borra. */
function ClearHistory() {
  useIsland(); // se repinta cuando cambia el chat (para activar o apagar el botón)
  const [step, setStep] = useState<'idle' | 'confirm' | 'done'>('idle');
  useEffect(() => {
    if (step === 'idle') return;
    const t = window.setTimeout(() => setStep('idle'), step === 'confirm' ? CONFIRM_MS : 1500);
    return () => window.clearTimeout(t);
  }, [step]);

  const enabled = step === 'done' || canClearHistory();
  const label = step === 'confirm' ? '¿Seguro? Toca otra vez' : step === 'done' ? 'Borrado' : 'Borrar';
  return (
    <button
      type="button"
      className={`history-clear${step === 'confirm' ? ' is-confirm' : ''}`}
      disabled={!enabled}
      onClick={() => {
        if (step === 'idle') setStep('confirm');
        else if (step === 'confirm') {
          clearChatHistory();
          setStep('done');
        }
      }}
    >
      {label}
    </button>
  );
}

/**
 * Spotify con tu cuenta Premium: "Conectar" abre el navegador para dar permiso una vez.
 * Sin SPOTIFY_CLIENT_ID en el .env, el botón lo dice.
 */
function SpotifyRow() {
  const [status, setStatus] = useState<SpotifyStatus | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    void bridge.getSpotify().then(setStatus);
    return bridge.onSpotify(setStatus);
  }, []);
  useEffect(() => {
    if (!problem) return;
    const t = window.setTimeout(() => setProblem(null), 4000);
    return () => window.clearTimeout(t);
  }, [problem]);

  const connect = () => {
    setProblem(null);
    void bridge.connectSpotify().then((r) => !r.ok && setProblem(r.message));
  };

  let label = 'Spotify';
  let button = 'Conectar';
  let onClick: (() => void) | null = connect;
  if (!status || !status.configured) {
    button = 'Falta Client ID';
    onClick = null;
  } else if (status.connecting) {
    button = 'Abriendo…';
    onClick = null;
  } else if (status.connected) {
    label = status.user ? `Spotify: ${status.user}` : 'Spotify conectado';
    button = 'Desconectar';
    onClick = () => bridge.disconnectSpotify();
  }
  return (
    <div className="setting-row setting-action" title={!status?.configured ? 'Pon SPOTIFY_CLIENT_ID en el archivo .env' : undefined}>
      <span className={problem ? 'setting-problem ellipsis' : 'ellipsis'}>{problem ?? label}</span>
      <button type="button" className="history-clear" disabled={!onClick} onClick={() => onClick?.()}>
        {button}
      </button>
    </div>
  );
}

/** Ajustes: se abren con el engranaje o desde la bandeja. Se guardan al momento. */
export function SettingsPanel({ delay }: { delay: number }) {
  const current = useSettings();
  const { voice } = useIsland();
  // La frase real con la que se activa (mientras no exista el modelo de "Oye Sora", otra).
  // Si algo impide escuchar, la fila lo dice en vez del nombre.
  const labelFor = (key: keyof Settings, label: string) => {
    if (key !== 'listen' || !current.listen) return label;
    if (voice.problem) return voice.problem;
    return voice.phrase ? `Escuchar "${voice.phrase}"` : label;
  };
  return (
    <motion.div className="card" style={cardStyle(WIDE_CARD)} {...contentIn(delay + TIMING.stagger)}>
      <div className="settings" style={{ paddingLeft: CHARACTER_GUTTER }}>
        <div className="settings-grid">
          {ROWS.map(({ key, label }) => (
            <div key={key} className="setting-row" onClick={() => settings.update({ [key]: !current[key] })}>
              <span className={key === 'listen' && current.listen && voice.problem ? 'setting-problem' : undefined}>
                {labelFor(key, label)}
              </span>
              <Switch on={current[key]} label={label} onToggle={() => settings.update({ [key]: !current[key] })} />
            </div>
          ))}
          <div className="setting-row setting-action">
            <span>Historial</span>
            <ClearHistory />
          </div>
          <SpotifyRow />
        </div>
      </div>
    </motion.div>
  );
}
