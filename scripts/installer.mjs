// Crea el instalador de Windows en release/. El icono es la misma Sora de la bandeja.
import { build } from 'esbuild';
import { build as pack, Platform } from 'electron-builder';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';

const out = 'node_modules/.cache/tray-icon.cjs';
await build({ entryPoints: ['electron/trayIcon.ts'], outfile: out, bundle: true, platform: 'node', format: 'cjs', external: ['electron'] });
const { trayIconPng } = createRequire(import.meta.url)(`../${out}`);

/** .ico con PNG dentro (Windows Vista en adelante). */
const images = [16, 20, 24, 32, 40, 48, 64, 128, 256].map((size) => ({ size, png: trayIconPng(size) }));
const head = Buffer.alloc(6 + 16 * images.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(images.length, 4);
let offset = head.length;
images.forEach(({ size, png }, i) => {
  const at = 6 + 16 * i;
  head[at] = head[at + 1] = size % 256; // 256 se escribe como 0
  head.writeUInt16LE(1, at + 4);
  head.writeUInt16LE(32, at + 6);
  head.writeUInt32LE(png.length, at + 8);
  head.writeUInt32LE(offset, at + 12);
  offset += png.length;
});
mkdirSync('build', { recursive: true });
writeFileSync('build/icon.ico', Buffer.concat([head, ...images.map((i) => i.png)]));

await import('./build.mjs');
await pack({ targets: Platform.WINDOWS.createTarget(), config: 'electron-builder.yml' });
