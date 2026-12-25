// Ver la pantalla: SOLO cuando el usuario lo pide y después de que diga "Permitir" en la isla.
// Una sola captura, en ese momento, del monitor donde está el ratón. Va a Claude dentro de
// esa respuesta y no se guarda en ningún sitio (el historial solo guarda texto).
import { BrowserWindow, desktopCapturer, ipcMain, screen, type Display } from 'electron';
import koffi from 'koffi';
import { IPC } from '../src/shared/ipc';
import { powershell } from './actions';

/** Lo que tarda el usuario en contestar como mucho; después se da por "no". */
const ASK_TIMEOUT_MS = 45_000;
/** Tamaño máximo de la captura (lado largo). Claude ve hasta 2576 px, pero 1920 basta para leer y cuesta menos. */
const MAX_EDGE = 1920;
/** Tope de Claude por imagen (bloques de 28×28 px). */
const MAX_VISUAL_TOKENS = 4784;

export interface ScreenLook {
  ok: boolean;
  say: string;
  image?: { mediaType: 'image/png' | 'image/jpeg'; data: string };
}

let getWin: () => BrowserWindow | null = () => null;
let askSeq = 0;
const waiting = new Map<number, (allow: boolean) => void>();

/** Conecta con la ventana de la isla: pregunta allí y recibe la respuesta. */
export function registerScreen(owner: () => BrowserWindow | null) {
  getWin = owner;
  ipcMain.on(IPC.screenAnswer, (event, payload: unknown) => {
    const win = getWin();
    if (!win || event.sender !== win.webContents) return;
    const p = payload as { id?: unknown; allow?: unknown };
    if (typeof p?.id !== 'number' || typeof p.allow !== 'boolean') return;
    waiting.get(p.id)?.(p.allow);
  });
}

/** Pregunta en la isla "¿Permitir ver la pantalla?". Sin respuesta en un rato, es que no. */
function askUser(signal: AbortSignal): Promise<boolean> {
  const win = getWin();
  if (!win || win.isDestroyed()) return Promise.resolve(false);
  const id = ++askSeq;
  return new Promise<boolean>((resolve) => {
    let done = false;
    /** `fromUser`: contestó en la isla. Si no (tiempo agotado, respuesta cancelada), se quita la pregunta. */
    const finish = (allow: boolean, fromUser: boolean) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      waiting.delete(id);
      if (!fromUser && !win.isDestroyed()) win.webContents.send(IPC.screenCancel, id);
      resolve(allow);
    };
    const onAbort = () => finish(false, false);
    const timer = setTimeout(() => finish(false, false), ASK_TIMEOUT_MS);
    signal.addEventListener('abort', onAbort);
    waiting.set(id, (allow) => finish(allow, true));
    win.webContents.send(IPC.screenAsk, id);
  });
}

/** El mayor tamaño que cabe en los límites, sin deformar. */
function fitSize(width: number, height: number) {
  let scale = Math.min(1, MAX_EDGE / Math.max(width, height));
  for (;;) {
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    if (Math.ceil(w / 28) * Math.ceil(h / 28) <= MAX_VISUAL_TOKENS) return { width: w, height: h };
    scale *= 0.95;
  }
}

/** Título de la ventana que estás usando (antes de que la isla se lleve el foco al pulsar "Permitir"). */
let foregroundTitle: (() => string | null) | null | undefined;
function activeWindowTitle(): string | null {
  if (foregroundTitle === undefined) {
    try {
      const user32 = koffi.load('user32.dll');
      const getForeground = user32.func('void* __stdcall GetForegroundWindow()');
      const getText = user32.func('int __stdcall GetWindowTextW(void* hWnd, _Out_ uint16_t* lpString, int nMaxCount)');
      foregroundTitle = () => {
        const hwnd = getForeground();
        if (!hwnd) return null;
        const buf = new Uint16Array(512);
        const n = getText(hwnd, buf, buf.length) as number;
        return n > 0 ? String.fromCharCode(...buf.subarray(0, n)) : null;
      };
    } catch (error) {
      console.warn('[isla] sin título de la ventana activa:', error);
      foregroundTitle = null;
    }
  }
  try {
    return foregroundTitle?.() ?? null;
  } catch {
    return null;
  }
}

/** Ventanas abiertas: "Programa — título". Solo nombres, nada de su contenido. */
async function openWindows(): Promise<string[]> {
  try {
    const out = await powershell(
      'Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle } | Select-Object Id, ProcessName, MainWindowTitle | ConvertTo-Json -Compress',
      6_000,
    );
    if (!out.trim()) return [];
    const raw = JSON.parse(out) as { Id: number; ProcessName: string; MainWindowTitle: string } | { Id: number; ProcessName: string; MainWindowTitle: string }[];
    return (Array.isArray(raw) ? raw : [raw])
      .filter((r) => r.Id !== process.pid && !/^(electron|isla|textinputhost|applicationframehost)$/i.test(r.ProcessName))
      .map((r) => `${r.ProcessName}: ${r.MainWindowTitle}`.slice(0, 160))
      .slice(0, 25);
  } catch {
    return [];
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Saca la foto del monitor. La isla se vuelve invisible un instante para no salir en ella. */
async function capture(display: Display) {
  const win = getWin();
  const size = fitSize(Math.round(display.size.width * display.scaleFactor), Math.round(display.size.height * display.scaleFactor));
  const hide = !!win && !win.isDestroyed() && screen.getDisplayMatching(win.getBounds()).id === display.id;
  if (hide) {
    win!.setOpacity(0);
    await sleep(120); // que Windows termine de quitarla de la pantalla
  }
  try {
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
    const source = sources.find((s) => s.display_id === String(display.id)) ?? sources[0];
    if (!source || source.thumbnail.isEmpty()) return null;
    return source.thumbnail;
  } finally {
    if (hide && win && !win.isDestroyed()) win.setOpacity(1);
  }
}

/**
 * La herramienta ver_pantalla: pide permiso y, si lo da, devuelve la captura y los nombres de
 * las ventanas abiertas. Si dice que no (o no contesta), no se mira nada.
 */
export async function lookAtScreen(signal: AbortSignal): Promise<ScreenLook> {
  // Dónde estás trabajando AHORA: al pulsar "Permitir" el ratón y el foco se van a la isla.
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const active = activeWindowTitle();
  const monitors = screen.getAllDisplays().length;

  const allow = await askUser(signal);
  if (signal.aborted) return { ok: false, say: 'Se canceló.' };
  if (!allow) {
    console.log('[isla] pantalla: el usuario no dio permiso');
    return { ok: true, say: 'El usuario NO dio permiso para ver la pantalla (o no contestó). No la viste: no inventes lo que hay. Respétalo sin insistir.' };
  }

  const [image, windows] = await Promise.all([capture(display), openWindows()]);
  if (!image) return { ok: false, say: 'No pude sacar la captura de la pantalla.' };

  const png = image.toPNG();
  const usePng = png.length <= 3_500_000;
  const data = (usePng ? png : image.toJPEG(90)).toString('base64');
  const { width, height } = image.getSize();
  console.log(`[isla] pantalla: captura ${width}x${height} (${usePng ? 'png' : 'jpg'}, ${Math.round((data.length * 0.75) / 1024)} KB)`);

  const lines = [
    `Captura de la pantalla del usuario, tomada ahora mismo con su permiso${monitors > 1 ? ` (el monitor donde tenía el ratón, de ${monitors})` : ''}. La isla de Sora no sale en ella.`,
    active ? `Ventana activa: ${active}` : null,
    windows.length ? `Ventanas abiertas:\n${windows.map((w) => `- ${w}`).join('\n')}` : null,
    'La captura no se guarda: en la próxima pregunta ya no la tendrás.',
  ];
  return {
    ok: true,
    say: lines.filter(Boolean).join('\n'),
    image: { mediaType: usePng ? 'image/png' : 'image/jpeg', data },
  };
}
