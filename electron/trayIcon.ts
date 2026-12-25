// Icono de la bandeja: Sora (cuadrado redondeado blanco con sus dos ojos), dibujado aquí
// mismo píxel a píxel con suavizado y guardado como PNG en memoria. Así no hay archivos
// de imagen que mantener y se ve nítido a cualquier escala de Windows.
import { nativeImage, type NativeImage } from 'electron';
import zlib from 'node:zlib';

/** Exponente de la superelipse (igual que el cuerpo en la interfaz). */
const N = 4.5;
/** Proporciones del cuerpo (64 x 50) y de los ojos, en unidades del cuerpo. */
const BODY = { w: 64, h: 50 };
const EYE = { dx: 8, cy: 27, w: 7, h: 12 };
const SAMPLES = 4;

function insideBody(u: number, v: number) {
  return Math.abs(u) ** N + Math.abs(v) ** N <= 1;
}

function insideEye(bx: number, by: number) {
  // Cápsula vertical.
  for (const side of [-1, 1]) {
    const cx = BODY.w / 2 + side * EYE.dx;
    const r = EYE.w / 2;
    const top = EYE.cy - EYE.h / 2 + r;
    const bottom = EYE.cy + EYE.h / 2 - r;
    const y = Math.max(top, Math.min(bottom, by));
    if ((bx - cx) ** 2 + (by - y) ** 2 <= r * r) return true;
  }
  return false;
}

/** RGBA de un icono cuadrado de `size` px. */
function rasterize(size: number): Buffer {
  const px = Buffer.alloc(size * size * 4);
  const scale = (size * 0.96) / BODY.w; // el cuerpo ocupa casi todo el ancho
  const ox = (size - BODY.w * scale) / 2;
  const oy = (size - BODY.h * scale) / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let body = 0;
      let eye = 0;
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const bx = (x + (sx + 0.5) / SAMPLES - ox) / scale;
          const by = (y + (sy + 0.5) / SAMPLES - oy) / scale;
          if (!insideBody((bx - BODY.w / 2) / (BODY.w / 2), (by - BODY.h / 2) / (BODY.h / 2))) continue;
          body++;
          if (insideEye(bx, by)) eye++;
        }
      }
      const total = SAMPLES * SAMPLES;
      const a = body / total;
      // Degradado vertical sutil (#FFFFFF → #E9E9F0) y ojos negros.
      const t = Math.max(0, Math.min(1, (y - oy) / (BODY.h * scale)));
      const white = [255 - 22 * t, 255 - 22 * t, 255 - 15 * t];
      const k = body ? eye / body : 0;
      const i = (y * size + x) * 4;
      px[i] = Math.round(white[0] * (1 - k));
      px[i + 1] = Math.round(white[1] * (1 - k));
      px[i + 2] = Math.round(white[2] * (1 - k));
      px[i + 3] = Math.round(a * 255);
    }
  }
  return px;
}

// ---- PNG mínimo (RGBA, sin filtros) -------------------------------------------

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf: Buffer) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(size: number): Buffer {
  const rgba = rasterize(size);
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bits por canal
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Icono con versiones para el 100 %, 125 %, 150 % y 200 % de escalado de Windows. */
export function createTrayIcon(): NativeImage {
  const image = nativeImage.createFromBuffer(png(16), { scaleFactor: 1 });
  for (const [scaleFactor, size] of [
    [1.25, 20],
    [1.5, 24],
    [2, 32],
  ] as const) {
    image.addRepresentation({ scaleFactor, width: size, height: size, buffer: png(size) });
  }
  return image;
}

/** PNG suelto (para comprobar el dibujo). */
export const trayIconPng = png;
