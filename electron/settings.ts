// Ajustes en disco (carpeta de datos de la app). Solo los lee y escribe el proceso principal.
import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { cleanSettingsPatch, DEFAULT_SETTINGS, type Settings } from '../src/shared/ipc';

const file = () => path.join(app.getPath('userData'), 'settings.json');

let current: Settings = { ...DEFAULT_SETTINGS };

export function loadSettings(): Settings {
  try {
    current = { ...DEFAULT_SETTINGS, ...cleanSettingsPatch(JSON.parse(fs.readFileSync(file(), 'utf8'))) };
  } catch {
    current = { ...DEFAULT_SETTINGS }; // primera vez, o archivo dañado
  }
  // Lo que manda para "iniciar con Windows" es lo que Windows tiene registrado.
  if (app.isPackaged) current.launchAtLogin = app.getLoginItemSettings().openAtLogin;
  return current;
}

export const getSettings = () => current;

export function updateSettings(patch: unknown): Settings {
  const clean = cleanSettingsPatch(patch);
  current = { ...current, ...clean };
  if ('launchAtLogin' in clean) {
    // En desarrollo no se registra: apuntaría al Electron de desarrollo, no a la app.
    if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: current.launchAtLogin });
  }
  try {
    fs.mkdirSync(path.dirname(file()), { recursive: true });
    fs.writeFileSync(file(), JSON.stringify(current, null, 2));
  } catch (error) {
    console.warn('[isla] no se pudieron guardar los ajustes', error);
  }
  return current;
}
