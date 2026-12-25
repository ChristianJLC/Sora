import { app, BrowserWindow, globalShortcut, ipcMain, Menu, screen, session, Tray } from 'electron';
import path from 'node:path';
import { APP_NAME } from '../src/config';
import { SIDE_CENTER_Y, WINDOW } from '../src/tokens';
import { IPC, type CursorInfo, type HitRect, type MainCommand } from '../src/shared/ipc';
import { registerChat } from './claude';
import { registerScreen } from './screen';
import { chooseDisplay, displayName, displays, initDisplay, islandDisplay, islandDock, nearestDock } from './display';
import { connectSpotify, disconnectSpotify, onSpotifyStatus, spotifyStatus } from './spotify';
import { clearHistory, flushHistory, loadHistory, saveHistory } from './history';
import { clearMemory } from './memory';
import { isShortcutId, openShortcut } from './shortcuts';
import { canPlay } from './presence';
import { registerVoice } from './voice';
import { createPrimaryButtonReader } from './mouse';
import { getSettings, loadSettings, updateSettings } from './settings';
import { createTrayIcon } from './trayIcon';

const DEV_URL = process.env.VITE_DEV_SERVER_URL;
const isDev = Boolean(DEV_URL);
/** ~30 consultas por segundo. */
const POLL_MS = 33;

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

let win: BrowserWindow | null = null;
let hit: HitRect = { x: 0, y: 0, w: 0, h: 0 };
let ignoring = true;
let last: CursorInfo = { x: Number.NaN, y: Number.NaN, inside: false };
let poll: ReturnType<typeof setInterval> | undefined;
let tray: Tray | null = null;
/** Pausada desde la bandeja: Sora duerme y la isla desaparece. */
let paused = false;

// Arrastres: botón pulsado + dónde empezó la pulsación.
let isPrimaryDown: () => boolean = () => false;
let wasDown = false;
let pressStartedInWindow = false;
let dragPassedWindow = false;

/** En el borde elegido (por defecto, arriba al centro) de la pantalla elegida (la principal). Electron trabaja en DIP, así que el escalado de Windows ya está resuelto. */
function targetBounds() {
  const { bounds } = islandDisplay();
  const size = { width: WINDOW.width, height: WINDOW.height };
  const dock = islandDock();
  if (dock === 'top') return { x: Math.round(bounds.x + (bounds.width - size.width) / 2), y: bounds.y, ...size };
  return {
    x: dock === 'left' ? bounds.x : bounds.x + bounds.width - size.width,
    y: Math.round(bounds.y + bounds.height / 2 - SIDE_CENTER_Y),
    ...size,
  };
}

function place() {
  if (!win || win.isDestroyed()) return;
  const target = targetBounds();
  win.setBounds(target);
  // Al pasar a una pantalla con otro escalado, Windows cambia el tamaño después de mover:
  // la segunda vez ya se aplica con el escalado de la nueva.
  const now = win.getBounds();
  if ((['x', 'y', 'width', 'height'] as const).some((k) => now[k] !== target[k])) win.setBounds(target);
}

/** Cambió la pantalla elegida o las que hay conectadas. */
function displaysChanged() {
  if (!moving) place();
  updateTrayMenu();
}

// ---- Arrastrar la isla ----------------------------------------------------------

/** Arrastrándola: dónde la agarraste (cursor − ventana) y el temporizador que la mueve. */
let moving: { dx: number; dy: number; timer: ReturnType<typeof setInterval> } | null = null;
let settle: ReturnType<typeof setTimeout> | undefined;

function startMove() {
  if (!win || win.isDestroyed() || moving) return;
  finishSettle();
  const p = screen.getCursorScreenPoint();
  const b = win.getBounds();
  moving = { dx: p.x - b.x, dy: p.y - b.y, timer: setInterval(moveTick, 16) };
}

function moveTick() {
  if (!moving) return;
  if (!win || win.isDestroyed()) {
    clearInterval(moving.timer);
    moving = null;
    return;
  }
  const p = screen.getCursorScreenPoint();
  if (isPrimaryDown()) {
    win.setBounds({ x: Math.round(p.x - moving.dx), y: Math.round(p.y - moving.dy), width: WINDOW.width, height: WINDOW.height });
    return;
  }
  // Soltaste: se engancha al borde más cercano de la pantalla donde está el ratón. La ventana
  // se esconde un instante mientras la interfaz se dibuja en su nueva forma.
  clearInterval(moving.timer);
  const display = screen.getDisplayNearestPoint(p);
  const edge = nearestDock(p, display.bounds);
  win.setOpacity(0);
  settle = setTimeout(finishSettle, 400); // por si la interfaz no contesta
  chooseDisplay(display, edge);
  moving = null;
  wasDown = false;
  send(IPC.dock, edge);
}

/** Ya está dibujada: la ventana va a su sitio y se ve. */
function finishSettle() {
  if (settle === undefined) return;
  clearTimeout(settle);
  settle = undefined;
  if (!win || win.isDestroyed()) return;
  place();
  win.setOpacity(1);
  last = { x: Number.NaN, y: Number.NaN, inside: false };
}

function send(channel: string, payload: unknown) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function sendCommand(cmd: MainCommand) {
  send(IPC.command, cmd);
}

/**
 * Permisos de la página: por defecto Electron concede todo. Aquí solo se permite el
 * micrófono (sin cámara), solo a la ventana de la isla y solo con "Escuchar" encendido.
 */
function restrictPermissions() {
  const ours = (contents: Electron.WebContents | null) => !!win && contents === win.webContents;
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback, details) => {
    const media = details as Electron.MediaAccessPermissionRequest;
    const audioOnly = permission === 'media' && (media.mediaTypes ?? []).every((t) => t === 'audio');
    callback(ours(contents) && audioOnly && getSettings().listen);
  });
  session.defaultSession.setPermissionCheckHandler((contents, permission, _origin, details) => {
    return ours(contents) && permission === 'media' && details.mediaType !== 'video' && getSettings().listen;
  });
}

function createWindow() {
  win = new BrowserWindow({
    ...targetBounds(),
    useContentSize: true,
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    thickFrame: false,
    roundedCorners: false,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    // En Windows, 'toolbar' la saca también de Alt+Tab.
    type: 'toolbar',
    alwaysOnTop: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      spellcheck: false,
      devTools: isDev,
    },
  });

  win.setAlwaysOnTop(true, 'screen-saver');
  win.setIgnoreMouseEvents(true, { forward: true });

  // Nada de navegar ni abrir ventanas desde la interfaz.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    const current = win?.webContents.getURL();
    if (!current || new URL(url).origin !== new URL(current).origin) event.preventDefault();
  });

  // Se muestra sin robar el foco.
  win.once('ready-to-show', () => {
    place();
    win?.showInactive();
  });

  if (isDev) {
    // En desarrollo, la consola de la interfaz también sale por el terminal.
    win.webContents.on('console-message', (event) => {
      const message = (event as unknown as { message?: string }).message;
      if (message?.startsWith('[isla]')) console.log(message);
    });
  }

  win.on('closed', () => {
    win = null;
  });

  if (DEV_URL) void win.loadURL(DEV_URL);
  else void win.loadFile(path.join(__dirname, '../dist/index.html'));
}

/**
 * Activa la ventana solo cuando el cursor está sobre la isla; en lo transparente los clics atraviesan.
 *
 * Excepción, los arrastres: si el botón se pulsó FUERA de la ventana (p. ej. sobre un archivo en
 * el Explorador) y el cursor entra en la zona de la ventana con el botón aún pulsado, la ventana
 * entera se vuelve receptora para que Windows le entregue el arrastre: así la isla "ve" el
 * archivo acercarse. Si la pulsación empezó dentro de la zona, nunca: robaríamos medio clic a la
 * app de debajo (p. ej. las pestañas del navegador).
 */
function tick() {
  if (!win || win.isDestroyed() || moving || settle !== undefined) return;
  const p = screen.getCursorScreenPoint();
  const b = win.getContentBounds();
  const x = p.x - b.x;
  const y = p.y - b.y;
  const inside = hit.h > 0 && x >= hit.x && x < hit.x + hit.w && y >= hit.y && y < hit.y + hit.h;
  const inWindow = x >= 0 && y >= 0 && x < b.width && y < b.height;

  const down = isPrimaryDown();
  if (down && !wasDown) pressStartedInWindow = inWindow;
  const sensingDrag = down && !pressStartedInWindow && inWindow;
  if (sensingDrag) dragPassedWindow = true;
  if (!down && wasDown && dragPassedWindow) {
    dragPassedWindow = false;
    sendCommand('drag-end');
  }
  wasDown = down;

  const interactive = inside || sensingDrag;
  if (interactive === ignoring) {
    ignoring = !interactive;
    win.setIgnoreMouseEvents(ignoring, { forward: true });
  }

  if (x !== last.x || y !== last.y || inside !== last.inside) {
    last = { x, y, inside };
    send(IPC.cursor, last);
  }
}

function isHitRect(value: unknown): value is HitRect {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  return ['x', 'y', 'w', 'h'].every((k) => typeof r[k] === 'number' && Number.isFinite(r[k]));
}

// ---- Bandeja ------------------------------------------------------------------

function setPaused(value: boolean) {
  if (paused === value) return;
  paused = value;
  sendCommand(paused ? 'sleep' : 'wake');
  updateTrayMenu();
  syncVoice();
}

const voice = registerVoice(() => (win && !win.isDestroyed() ? win.webContents : null));

/** Escucha solo con el ajuste encendido y la isla sin pausar. */
function syncVoice() {
  voice.set(Boolean(win) && getSettings().listen && !paused);
}

/** Abrir (o ir a los ajustes). Si estaba pausada, la interfaz despierta a Sora primero. */
function openIsland(cmd: 'open' | 'open-settings') {
  paused = false;
  sendCommand(cmd);
  updateTrayMenu();
  syncVoice();
}

/** "Pantalla ▸" en la bandeja, solo si hay más de una. */
function screenMenu(): Electron.MenuItemConstructorOptions[] {
  const all = displays();
  if (all.length < 2) return [];
  const current = islandDisplay().id;
  return [
    {
      label: 'Pantalla',
      submenu: all.map((d) => ({
        label: displayName(d),
        type: 'radio' as const,
        checked: d.id === current,
        click: () => chooseDisplay(d),
      })),
    },
  ];
}

function updateTrayMenu() {
  tray?.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Abrir', click: () => openIsland('open') },
      { label: 'Ajustes', click: () => openIsland('open-settings') },
      { label: paused ? 'Reanudar' : 'Pausar', click: () => setPaused(!paused) },
      ...screenMenu(),
      { type: 'separator' },
      { label: 'Salir', role: 'quit' },
    ]),
  );
}

function createTray() {
  tray = new Tray(createTrayIcon());
  tray.setToolTip(APP_NAME);
  tray.on('click', () => openIsland('open'));
  updateTrayMenu();
}

// ---- Interfaz -------------------------------------------------------------------

ipcMain.handle(IPC.settingsGet, (event) => {
  if (!win || event.sender !== win.webContents) return null;
  return getSettings();
});

ipcMain.on(IPC.settingsSet, (event, patch: unknown) => {
  if (!win || event.sender !== win.webContents) return;
  const next = updateSettings(patch);
  syncVoice();
  // Dejar de recordar borra lo guardado (la conversación abierta sigue en pantalla).
  if (!next.rememberChat) {
    clearHistory();
    clearMemory();
  }
  send(IPC.settings, next);
});

ipcMain.handle(IPC.historyGet, (event) => {
  if (!win || event.sender !== win.webContents) return [];
  return loadHistory();
});

ipcMain.on(IPC.historySet, (event, turns: unknown) => {
  if (!win || event.sender !== win.webContents) return;
  saveHistory(turns);
});

ipcMain.on(IPC.historyClear, (event) => {
  if (!win || event.sender !== win.webContents) return;
  // Borrar el historial también borra lo que Sora recordaba de él.
  clearHistory();
  clearMemory();
});

ipcMain.on(IPC.hitRect, (event, rect: unknown) => {
  if (!win || event.sender !== win.webContents || !isHitRect(rect)) return;
  hit = rect;
});

ipcMain.on(IPC.moveStart, (event) => {
  if (win && event.sender === win.webContents) startMove();
});
ipcMain.on(IPC.dockReady, (event) => {
  if (win && event.sender === win.webContents) finishSettle();
});
ipcMain.handle(IPC.dockGet, (event) => (win && event.sender === win.webContents ? islandDock() : null));

// La ventana solo toma el foco cuando la interfaz lo pide para escribir en el chat.
ipcMain.on(IPC.focus, (event) => {
  if (!win || event.sender !== win.webContents || win.isFocused()) return;
  win.focus();
});

ipcMain.handle(IPC.shortcut, (event, id: unknown) => {
  if (!win || event.sender !== win.webContents || !isShortcutId(id)) return 'failed';
  return openShortcut(id);
});

registerChat(() => (win && !win.isDestroyed() ? win.webContents : null));
registerScreen(() => (win && !win.isDestroyed() ? win : null));

ipcMain.handle(IPC.spotifyGet, (event) => {
  if (!win || event.sender !== win.webContents) return null;
  return spotifyStatus();
});
ipcMain.handle(IPC.spotifyConnect, (event) => {
  if (!win || event.sender !== win.webContents) return { ok: false, message: '' };
  return connectSpotify();
});
ipcMain.on(IPC.spotifyDisconnect, (event) => {
  if (!win || event.sender !== win.webContents) return;
  disconnectSpotify();
});
ipcMain.handle(IPC.canPlay, (event) => Boolean(win) && event.sender === win?.webContents && !paused && !moving && canPlay());
onSpotifyStatus((status) => send(IPC.spotifyStatus, status));

app.on('second-instance', () => openIsland('open'));

app.whenReady().then(() => {
  isPrimaryDown = createPrimaryButtonReader();
  loadSettings();
  initDisplay(displaysChanged);
  restrictPermissions();
  createWindow();
  syncVoice();
  createTray();
  poll = setInterval(tick, POLL_MS);

  screen.on('display-metrics-changed', displaysChanged);
  screen.on('display-added', displaysChanged);
  screen.on('display-removed', displaysChanged);

  if (isDev) {
    // Atajo de desarrollo: funciona aunque la isla no tenga el foco.
    globalShortcut.register('CommandOrControl+Alt+H', () => setPaused(!paused));
  }
});

app.on('will-quit', () => {
  flushHistory();
  globalShortcut.unregisterAll();
  if (poll) clearInterval(poll);
  tray?.destroy();
  tray = null;
});

app.on('window-all-closed', () => app.quit());
