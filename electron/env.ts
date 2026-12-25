// Lee variables del archivo .env (la clave de Claude, el Client ID de Spotify…). Solo en el
// proceso principal: nada de esto viaja a la interfaz.
import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

/** Dónde se busca el .env: la carpeta del proyecto en desarrollo; junto al ejecutable o en los datos de la app si está instalada. */
function envFiles() {
  if (!app.isPackaged) return [path.join(app.getAppPath(), '.env')];
  return [path.join(path.dirname(app.getPath('exe')), '.env'), path.join(app.getPath('userData'), '.env')];
}

/** El valor de `name` en el .env (el primero que aparezca), o null. Se lee cada vez: basta con guardar el archivo. */
export function readEnv(name: string): string | null {
  const re = new RegExp(String.raw`^\s*(?:export\s+)?${name}\s*=\s*(.*?)\s*$`);
  for (const file of envFiles()) {
    let text: string;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    for (const line of text.split(/\r?\n/)) {
      const m = re.exec(line);
      if (!m) continue;
      // Entre comillas: lo de dentro (puede haber un comentario detrás). Sin comillas: hasta el " #".
      const quoted = /^(['"])(.*?)\1/.exec(m[1]);
      const value = quoted ? quoted[2] : m[1].replace(/\s+#.*$/, '');
      if (value) return value;
    }
  }
  return null;
}
