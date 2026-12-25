// Bajar la música mientras Sora te escucha: el volumen general de Windows baja a 10 % (1 de 10)
// al despertarla y vuelve a como estaba en cuanto oye la orden. Se lee y se fija el volumen exacto
// con la API de audio de Windows (Core Audio), sin pulsar teclas ni mostrar el aviso de volumen.
import koffi from 'koffi';

/** Volumen mientras escucha: 1 de 10 (nunca 0, para no confundirlo con silencio). */
const DUCKED = 0.1;
/** Por si nunca llega la orden: se devuelve el volumen igual pasado este tiempo. */
const SAFETY_MS = 20_000;

type Ptr = unknown;

function guid(text: string) {
  const hex = text.replace(/-/g, '');
  const b = Buffer.alloc(16);
  b.writeUInt32LE(parseInt(hex.slice(0, 8), 16), 0);
  b.writeUInt16LE(parseInt(hex.slice(8, 12), 16), 4);
  b.writeUInt16LE(parseInt(hex.slice(12, 16), 16), 6);
  Buffer.from(hex.slice(16), 'hex').copy(b, 8);
  return b;
}

const CLSID_MMDeviceEnumerator = guid('BCDE0395-E52F-467C-8E3D-C4579291692E');
const IID_IMMDeviceEnumerator = guid('A95664D2-9614-4F35-A746-DE8DB63617E6');
const IID_IAudioEndpointVolume = guid('5CDF2C82-841E-4546-9722-0CF74078229A');
const CLSCTX_ALL = 0x17;

type Api = {
  CoInitializeEx: (reserved: null, mode: number) => number;
  CoCreateInstance: (clsid: Buffer, outer: null, ctx: number, iid: Buffer, out: Ptr[]) => number;
  protos: Record<'release' | 'getDefault' | 'activate' | 'setScalar' | 'getScalar' | 'getMute', ReturnType<typeof koffi.proto>>;
};

let api: Api | null | undefined;

function load(): Api | null {
  if (api !== undefined) return api;
  try {
    const ole32 = koffi.load('ole32.dll');
    api = {
      CoInitializeEx: ole32.func('long __stdcall CoInitializeEx(void *reserved, uint32 mode)') as Api['CoInitializeEx'],
      CoCreateInstance: ole32.func(
        'long __stdcall CoCreateInstance(void *clsid, void *outer, uint32 ctx, void *iid, _Out_ void **out)',
      ) as Api['CoCreateInstance'],
      protos: {
        release: koffi.proto('uint32 __stdcall ComRelease(void *self)'),
        getDefault: koffi.proto('long __stdcall GetDefaultAudioEndpoint(void *self, int flow, int role, _Out_ void **out)'),
        activate: koffi.proto('long __stdcall Activate(void *self, void *iid, uint32 ctx, void *params, _Out_ void **out)'),
        setScalar: koffi.proto('long __stdcall SetMasterVolumeLevelScalar(void *self, float level, void *context)'),
        getScalar: koffi.proto('long __stdcall GetMasterVolumeLevelScalar(void *self, _Out_ float *level)'),
        getMute: koffi.proto('long __stdcall GetMute(void *self, _Out_ int *muted)'),
      },
    };
    api.CoInitializeEx(null, 0x2); // ya iniciado en este hilo: no pasa nada
  } catch (error) {
    console.warn('[isla] volumen exacto no disponible:', error instanceof Error ? error.message : error);
    api = null;
  }
  return api;
}

/** El método número `index` de un objeto COM. */
function method(self: Ptr, index: number) {
  const vtable = koffi.decode(self, 'void *');
  return koffi.decode(vtable, index * koffi.sizeof('void *'), 'void *');
}

/** Abre el control de volumen de los altavoces que se usan ahora y se lo pasa a `use`. */
function withEndpoint<T>(use: (a: Api, volume: Ptr) => T): T | null {
  const a = load();
  if (!a) return null;
  const release = (p: Ptr) => p && koffi.call(method(p, 2), a.protos.release, p);
  const enumerator: Ptr[] = [null];
  if (a.CoCreateInstance(CLSID_MMDeviceEnumerator, null, CLSCTX_ALL, IID_IMMDeviceEnumerator, enumerator) < 0) return null;
  const device: Ptr[] = [null];
  const volume: Ptr[] = [null];
  try {
    // eRender = 0, eMultimedia = 1
    if ((koffi.call(method(enumerator[0], 4), a.protos.getDefault, enumerator[0], 0, 1, device) as number) < 0) return null;
    if ((koffi.call(method(device[0], 3), a.protos.activate, device[0], IID_IAudioEndpointVolume, CLSCTX_ALL, null, volume) as number) < 0) {
      return null;
    }
    return use(a, volume[0]);
  } finally {
    release(volume[0]);
    release(device[0]);
    release(enumerator[0]);
  }
}

/** Volumen general (0–1) y si está en silencio; null si no se pudo leer. */
export function readVolume(): { level: number; muted: boolean } | null {
  try {
    return withEndpoint((a, v) => {
      const level = [0];
      const muted = [0];
      if ((koffi.call(method(v, 9), a.protos.getScalar, v, level) as number) < 0) return null;
      koffi.call(method(v, 15), a.protos.getMute, v, muted);
      return { level: level[0], muted: muted[0] !== 0 };
    });
  } catch {
    return null;
  }
}

/** Fija el volumen general (0–1). */
export function writeVolume(level: number): boolean {
  try {
    const value = Math.max(0, Math.min(1, level));
    return withEndpoint((a, v) => (koffi.call(method(v, 7), a.protos.setScalar, v, value, null) as number) >= 0) ?? false;
  } catch {
    return false;
  }
}

/** Lo que había antes de bajarlo (para devolverlo), y el volumen al que se bajó. */
let saved: { level: number; ducked: number } | null = null;
let safety: ReturnType<typeof setTimeout> | null = null;

/** Sora empezó a escucharte: baja el volumen a 1 de 10 si estaba más alto. */
export function duck() {
  if (saved) return armSafety(); // ya está bajado
  const now = readVolume();
  if (!now || now.muted || now.level <= DUCKED + 0.005) return;
  if (!writeVolume(DUCKED)) return;
  saved = { level: now.level, ducked: readVolume()?.level ?? DUCKED };
  armSafety();
}

/** Ya oyó la orden (o se rindió): el volumen vuelve a como estaba. */
export function unduck() {
  if (safety) clearTimeout(safety);
  safety = null;
  if (!saved) return;
  const { level, ducked } = saved;
  saved = null;
  // Si mientras tanto lo cambiaste tú a mano, se respeta tu cambio.
  const now = readVolume();
  if (now && Math.abs(now.level - ducked) > 0.015) return;
  writeVolume(level);
}

function armSafety() {
  if (safety) clearTimeout(safety);
  safety = setTimeout(unduck, SAFETY_MS);
}
