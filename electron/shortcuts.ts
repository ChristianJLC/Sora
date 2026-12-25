// Accesos rápidos del inicio: qué abre cada botón. Solo se aceptan los ids de la lista
// (SHORTCUT_IDS); la interfaz nunca puede pedir abrir una ruta o un programa cualquiera.
import { app, shell } from 'electron';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { SHORTCUT_IDS, type ShortcutId, type ShortcutResult } from '../src/shared/ipc';

const YOUTUBE = 'https://www.youtube.com/';
const SPOTIFY_WEB = 'https://open.spotify.com/';

export function isShortcutId(v: unknown): v is ShortcutId {
  return typeof v === 'string' && (SHORTCUT_IDS as readonly string[]).includes(v);
}

// ── Chrome ─────────────────────────────────────────────────────────────

/** Dónde instala Chrome Windows (todo el equipo, 32 bits o solo el usuario). */
function chromeCandidates() {
  const env = process.env;
  return [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA]
    .filter((dir): dir is string => !!dir)
    .map((dir) => path.join(dir, 'Google', 'Chrome', 'Application', 'chrome.exe'));
}

/** Ruta que Chrome registra en Windows ("App Paths"), por si está instalado en otro sitio. */
function chromeFromRegistry(): Promise<string | null> {
  const keys = ['HKCU', 'HKLM'].map((h) => `${h}\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\chrome.exe`);
  return keys.reduce<Promise<string | null>>(
    (found, key) =>
      found.then(
        (p) =>
          p ??
          new Promise((resolve) => {
            execFile('reg', ['query', key, '/ve'], { windowsHide: true }, (error, stdout) => {
              const m = !error && /REG_(?:EXPAND_)?SZ\s+(.+\.exe)/i.exec(stdout);
              resolve(m ? m[1].trim().replace(/^"|"$/g, '') : null);
            });
          }),
      ),
    Promise.resolve(null),
  );
}

let chromePath: string | null | undefined;

async function findChrome() {
  if (chromePath !== undefined && (chromePath === null || fs.existsSync(chromePath))) return chromePath;
  chromePath = chromeCandidates().find((p) => fs.existsSync(p)) ?? null;
  if (!chromePath) {
    const fromRegistry = await chromeFromRegistry();
    chromePath = fromRegistry && fs.existsSync(fromRegistry) ? fromRegistry : null;
  }
  return chromePath;
}

/** Lanza Chrome sin quedar atado a él: sigue abierto aunque se cierre la isla. */
function launch(exe: string, args: string[]) {
  return new Promise<boolean>((resolve) => {
    const child = spawn(exe, args, { detached: true, stdio: 'ignore', windowsHide: false });
    child.once('error', () => resolve(false));
    child.once('spawn', () => {
      child.unref();
      resolve(true);
    });
  });
}

/** Abre Chrome (con una dirección, si se da). Sin Chrome, en el navegador por defecto. */
export async function openInChrome(url?: string): Promise<ShortcutResult> {
  const chrome = await findChrome();
  if (chrome && (await launch(chrome, url ? [url] : []))) return 'ok';
  chromePath = undefined; // la próxima vez se vuelve a buscar
  await shell.openExternal(url ?? 'https://www.google.com/');
  return 'fallback';
}

// ── Spotify ────────────────────────────────────────────────────────────

/** La app de escritorio (normal o de la Microsoft Store) registra el enlace spotify:. Sin ella, el reproductor web. */
async function openSpotify(): Promise<ShortcutResult> {
  if (app.getApplicationNameForProtocol('spotify://')) {
    await shell.openExternal('spotify:');
    return 'ok';
  }
  await openInChrome(SPOTIFY_WEB);
  return 'fallback';
}

// ── Entrada ────────────────────────────────────────────────────────────

export async function openShortcut(id: ShortcutId): Promise<ShortcutResult> {
  try {
    switch (id) {
      case 'spotify':
        return await openSpotify();
      case 'youtube':
        return await openInChrome(YOUTUBE);
      case 'chrome':
        return await openInChrome();
      case 'archivos': {
        // openPath devuelve un texto con el error, o '' si fue bien.
        const error = await shell.openPath(app.getPath('downloads'));
        return error ? 'failed' : 'ok';
      }
    }
  } catch (error) {
    console.warn(`[isla] no se pudo abrir ${id}:`, error instanceof Error ? error.message : error);
    return 'failed';
  }
}
