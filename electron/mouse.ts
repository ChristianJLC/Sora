// Estado del botón principal del ratón (Windows), para distinguir "mover el ratón" de
// "arrastrar algo". Electron no lo expone, así que se lee con GetAsyncKeyState vía koffi.
// Si no se puede cargar (otro sistema), la detección de arrastres a distancia se desactiva
// y la isla solo acepta archivos cuando se arrastran directamente sobre ella.

import koffi from 'koffi';

const VK_LBUTTON = 0x01;
const VK_RBUTTON = 0x02;
const SM_SWAPBUTTON = 23;

export function createPrimaryButtonReader(): () => boolean {
  if (process.platform !== 'win32') return () => false;
  try {
    const user32 = koffi.load('user32.dll');
    const getAsyncKeyState = user32.func('short __stdcall GetAsyncKeyState(int vKey)') as (vk: number) => number;
    const getSystemMetrics = user32.func('int __stdcall GetSystemMetrics(int nIndex)') as (i: number) => number;
    return () => {
      // GetAsyncKeyState mira los botones físicos: si el usuario los tiene invertidos, el principal es el derecho.
      const vk = getSystemMetrics(SM_SWAPBUTTON) ? VK_RBUTTON : VK_LBUTTON;
      return (getAsyncKeyState(vk) & 0x8000) !== 0;
    };
  } catch (error) {
    console.warn('[isla] no se pudo leer el ratón; arrastres a distancia desactivados', error);
    return () => false;
  }
}
