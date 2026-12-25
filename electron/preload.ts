import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { IPC, type Dock, type ChatEvent, type ChatTurn, type CursorInfo, type ShortcutResult, type VoiceEvent, type VoiceCommandResult, type IslaBridge, type MainCommand, type Settings, type SpotifyStatus } from '../src/shared/ipc';

function subscribe<T>(channel: string, cb: (payload: T) => void) {
  const handler = (_event: IpcRendererEvent, payload: T) => cb(payload);
  ipcRenderer.on(channel, handler);
  return () => {
    ipcRenderer.off(channel, handler);
  };
}

const bridge: IslaBridge = {
  setHitRect: (rect) => ipcRenderer.send(IPC.hitRect, rect),
  onCursor: (cb) => subscribe<CursorInfo>(IPC.cursor, cb),
  onCommand: (cb) => subscribe<MainCommand>(IPC.command, cb),
  requestFocus: () => ipcRenderer.send(IPC.focus),
  startMove: () => ipcRenderer.send(IPC.moveStart),
  getDock: () => ipcRenderer.invoke(IPC.dockGet) as Promise<Dock>,
  onDock: (cb) => subscribe<Dock>(IPC.dock, cb),
  dockReady: () => ipcRenderer.send(IPC.dockReady),
  getSettings: () => ipcRenderer.invoke(IPC.settingsGet) as Promise<Settings>,
  setSettings: (patch) => ipcRenderer.send(IPC.settingsSet, patch),
  onSettings: (cb) => subscribe<Settings>(IPC.settings, cb),
  chatAsk: (request) => ipcRenderer.send(IPC.chatAsk, request),
  onChatEvent: (cb) => subscribe<ChatEvent>(IPC.chatEvent, cb),
  getHistory: () => ipcRenderer.invoke(IPC.historyGet) as Promise<ChatTurn[]>,
  saveHistory: (turns) => ipcRenderer.send(IPC.historySet, turns),
  clearHistory: () => ipcRenderer.send(IPC.historyClear),
  sendVoiceAudio: (chunk) => ipcRenderer.send(IPC.voiceAudio, chunk),
  onVoiceEvent: (cb) => {
    const off = subscribe<VoiceEvent>(IPC.voiceEvent, cb);
    ipcRenderer.send(IPC.voiceHello); // por si ya estaba escuchando antes de que la interfaz cargara
    return off;
  },
  runVoiceCommand: (text) => ipcRenderer.invoke(IPC.voiceCommand, text) as Promise<VoiceCommandResult>,
  openShortcut: (id) => ipcRenderer.invoke(IPC.shortcut, id) as Promise<ShortcutResult>,
  onScreenAsk: (cb) => subscribe<number>(IPC.screenAsk, cb),
  onScreenCancel: (cb) => subscribe<number>(IPC.screenCancel, cb),
  answerScreen: (id, allow) => ipcRenderer.send(IPC.screenAnswer, { id, allow }),
  getSpotify: () => ipcRenderer.invoke(IPC.spotifyGet) as Promise<SpotifyStatus>,
  connectSpotify: () => ipcRenderer.invoke(IPC.spotifyConnect) as Promise<{ ok: boolean; message: string }>,
  disconnectSpotify: () => ipcRenderer.send(IPC.spotifyDisconnect),
  canPlay: () => ipcRenderer.invoke(IPC.canPlay) as Promise<boolean>,
  onSpotify: (cb) => subscribe<SpotifyStatus>(IPC.spotifyStatus, cb),
};

contextBridge.exposeInMainWorld('isla', bridge);
