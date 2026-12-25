// ¿Es buen momento para que Sora se ponga a jugar sola? No si hay algo a pantalla completa
// (un juego, un vídeo, una presentación) ni si no estás delante. Solo mira el tamaño y el
// estilo de la ventana activa: ni su título ni su contenido.
import { powerMonitor } from 'electron';
import koffi from 'koffi';

/** Segundos sin tocar teclado ni ratón para dar por hecho que no estás. */
const AWAY_S = 180;
const GWL_STYLE = -16;
const WS_CAPTION = 0x00c00000;
const MONITOR_DEFAULTTONEAREST = 2;
/** SHQueryUserNotificationState: 3 = juego a pantalla completa, 4 = presentación. */
const BUSY_STATES = [3, 4];

let fullscreen: (() => boolean) | undefined;

function createReader(): () => boolean {
  if (process.platform !== 'win32') return () => false;
  try {
    const user32 = koffi.load('user32.dll');
    const shell32 = koffi.load('shell32.dll');
    const foreground = user32.func('void* __stdcall GetForegroundWindow()');
    // Los cuatro lados como enteros sueltos: así no hace falta declarar estructuras.
    const windowRect = user32.func('int __stdcall GetWindowRect(void* hWnd, _Out_ int32_t* rect)');
    const style = user32.func('long __stdcall GetWindowLongW(void* hWnd, int index)');
    const className = user32.func('int __stdcall GetClassNameW(void* hWnd, _Out_ uint16_t* name, int max)');
    const monitorOf = user32.func('void* __stdcall MonitorFromWindow(void* hWnd, uint32_t flags)');
    const monitorInfo = user32.func('int __stdcall GetMonitorInfoW(void* monitor, _Inout_ int32_t* info)');
    const userState = shell32.func('long __stdcall SHQueryUserNotificationState(_Out_ int32_t* state)');
    return () => {
      const state = new Int32Array(1);
      if (userState(state) === 0 && BUSY_STATES.includes(state[0])) return true;
      const hwnd = foreground();
      if (!hwnd) return false;
      const name = new Uint16Array(64);
      const n = className(hwnd, name, name.length) as number;
      // El escritorio también ocupa toda la pantalla.
      if (/^(Progman|WorkerW)$/.test(String.fromCharCode(...name.subarray(0, n)))) return false;
      if (((style(hwnd, GWL_STYLE) as number) & WS_CAPTION) === WS_CAPTION) return false;
      const r = new Int32Array(4);
      // MONITORINFO: tamaño, pantalla (4), zona de trabajo (4), marcas.
      const m = new Int32Array(10);
      m[0] = 40;
      if (!windowRect(hwnd, r) || !monitorInfo(monitorOf(hwnd, MONITOR_DEFAULTTONEAREST), m)) return false;
      return r[0] <= m[1] && r[1] <= m[2] && r[2] >= m[3] && r[3] >= m[4];
    };
  } catch (error) {
    console.warn('[isla] no se puede saber si hay algo a pantalla completa; Sora no jugará sola:', error);
    return () => true;
  }
}

export function canPlay(): boolean {
  if (powerMonitor.getSystemIdleState(AWAY_S) !== 'active') return false;
  fullscreen ??= createReader();
  return !fullscreen();
}
