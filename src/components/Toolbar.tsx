import { motion } from 'motion/react';
import { ChatIcon, GearIcon, HomeIcon, PlusIcon, VolumeIcon } from './icons';
import { island } from '../state/store';
import { cancelScene } from '../scenes/runner';
import { settings, useSettings } from '../settings';
import type { Tab } from '../state/machine';
import { SPRING } from '../tokens';

const TABS: { tab: Tab; label: string; Icon: typeof HomeIcon }[] = [
  { tab: 'home', label: 'Inicio', Icon: HomeIcon },
  { tab: 'chat', label: 'Chat', Icon: ChatIcon },
  { tab: 'drop', label: 'Agregar archivo', Icon: PlusIcon },
];

export function IconButton({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  onClick?: () => void;
  children: React.ReactNode;
}) {
  return (
    <motion.button
      type="button"
      className={`icon-btn${active ? ' is-active' : ''}`}
      aria-label={label}
      title={label}
      onClick={onClick}
      whileTap={{ scale: 0.96 }}
      transition={SPRING.press}
    >
      {children}
    </motion.button>
  );
}

/** Barra superior de 36 px: pestañas con píldora deslizante a la izquierda; ajustes y volumen a la derecha. */
export function Toolbar({ active }: { active: Tab | null }) {
  const { sound } = useSettings();
  const muted = !sound;
  const inSettings = active === null;

  return (
    <div className="toolbar">
      <div className="toolbar-group">
        {TABS.map(({ tab, label, Icon }) => (
          <div key={tab} className="tab-slot">
            {active === tab && <motion.div layoutId="tab-pill" className="tab-pill" transition={SPRING.pill} />}
            <IconButton
              label={label}
              active={active === tab}
              onClick={() => {
                cancelScene();
                island.send({ type: 'SELECT_TAB', tab });
              }}
            >
              <Icon size={15} />
            </IconButton>
          </div>
        ))}
      </div>
      <div className="toolbar-group">
        <IconButton
          label="Ajustes"
          active={inSettings}
          onClick={() => {
            cancelScene();
            // El engranaje abre los ajustes; pulsarlo otra vez vuelve a Inicio.
            island.send(inSettings ? { type: 'SELECT_TAB', tab: 'home' } : { type: 'OPEN', panel: 'settings' });
          }}
        >
          <GearIcon size={15} />
        </IconButton>
        <IconButton label={muted ? 'Activar sonido' : 'Silenciar'} onClick={() => settings.update({ sound: muted })}>
          <VolumeIcon size={15} muted={muted} />
        </IconButton>
      </div>
    </div>
  );
}
