import { DEFAULT_SETTINGS, type IslaBridge } from './shared/ipc';

declare global {
  interface Window {
    isla?: IslaBridge;
  }
}

/** Puente al proceso principal. En un navegador normal (sin Electron) no hace nada. */
export const bridge: IslaBridge = window.isla ?? {
  setHitRect: () => {},
  onCursor: () => () => {},
  onCommand: () => () => {},
  requestFocus: () => {},
  startMove: () => {},
  getDock: () => Promise.resolve('top'),
  onDock: () => () => {},
  dockReady: () => {},
  getSettings: () => Promise.resolve(DEFAULT_SETTINGS),
  setSettings: () => {},
  onSettings: () => () => {},
  chatAsk: () => {},
  onChatEvent: () => () => {},
  getHistory: () => Promise.resolve([]),
  saveHistory: () => {},
  clearHistory: () => {},
  openShortcut: () => Promise.resolve('failed'),
  sendVoiceAudio: () => {},
  onVoiceEvent: () => () => {},
  runVoiceCommand: async () => ({ handled: false }),
  onScreenAsk: () => () => {},
  onScreenCancel: () => () => {},
  answerScreen: () => {},
  getSpotify: () => Promise.resolve({ configured: false, connected: false, user: null, connecting: false }),
  connectSpotify: () => Promise.resolve({ ok: false, message: 'Solo en la app' }),
  disconnectSpotify: () => {},
  onSpotify: () => () => {},
  canPlay: () => Promise.resolve(true),
};
