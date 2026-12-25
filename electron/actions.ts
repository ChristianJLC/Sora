// Lo que Sora puede hacer en Windows: abrir programas del menú Inicio, abrir páginas web,
// controlar la música (pausa, siguiente, anterior) y el volumen.
//
// Seguridad: solo se abren programas que están en el menú Inicio (Get-StartApps) y
// direcciones http(s). Nunca se ejecuta un comando ni una ruta que llegue de fuera.
import { app, shell } from 'electron';
import { execFile, spawn } from 'node:child_process';
import koffi from 'koffi';
import { openInChrome } from './shortcuts';

export interface ActionResult {
  ok: boolean;
  /** Frase corta para la isla ("Abriendo Spotify", "No encontré «Fotoshop»"). */
  say: string;
}

// ── Programas del menú Inicio ──────────────────────────────────────────

interface StartApp {
  name: string;
  id: string;
}

const APPS_TTL_MS = 10 * 60_000;
let apps: StartApp[] = [];
let appsAt = 0;
let appsLoading: Promise<StartApp[]> | null = null;

/** La lista de Windows (la misma que ves en Inicio → Todas las aplicaciones). ~0,7 s. */
function loadApps(): Promise<StartApp[]> {
  if (appsLoading) return appsLoading;
  const script =
    '[Console]::OutputEncoding = [Text.Encoding]::UTF8; Get-StartApps | Select-Object Name, AppID | ConvertTo-Json -Compress';
  appsLoading = new Promise<StartApp[]>((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { windowsHide: true, maxBuffer: 4 * 1024 * 1024, timeout: 15_000 },
      (error, stdout) => {
        appsLoading = null;
        if (error) {
          console.warn('[isla] no pude leer los programas del menú Inicio:', error.message);
          return resolve(apps);
        }
        try {
          const raw = JSON.parse(stdout) as { Name: string; AppID: string } | { Name: string; AppID: string }[];
          apps = (Array.isArray(raw) ? raw : [raw])
            .filter((a) => typeof a.Name === 'string' && typeof a.AppID === 'string')
            .map((a) => ({ name: a.Name, id: a.AppID }));
          appsAt = Date.now();
        } catch {
          console.warn('[isla] la lista de programas llegó rota');
        }
        resolve(apps);
      },
    );
  });
  return appsLoading;
}

async function startApps() {
  if (!apps.length) return loadApps();
  if (Date.now() - appsAt > APPS_TTL_MS) void loadApps(); // se refresca en segundo plano
  return apps;
}

/** Para comparar nombres: minúsculas, sin tildes ni signos. */
export function norm(text: string) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñ]+/g, ' ')
    .trim();
}

/** Cómo se suelen llamar de palabra algunos programas. */
const ALIASES: Record<string, string> = {
  chrome: 'google chrome',
  'el navegador': 'google chrome',
  navegador: 'google chrome',
  notas: 'bloc de notas',
  notepad: 'bloc de notas',
  'block de notas': 'bloc de notas',
  archivos: 'explorador de archivos',
  'el explorador': 'explorador de archivos',
  explorador: 'explorador de archivos',
  'mis archivos': 'explorador de archivos',
  ajustes: 'configuracion',
  'la configuracion': 'configuracion',
  vscode: 'visual studio code',
  'vs code': 'visual studio code',
  'visual code': 'visual studio code',
  calculadora: 'calculadora',
  whatsapp: 'whatsapp',
  wasap: 'whatsapp',
  guasap: 'whatsapp',
};

/** Lo dicho, normalizado y con los alias aplicados ("chrome" → "google chrome"). */
function spokenKey(spoken: string) {
  const q = norm(spoken);
  return ALIASES[q] ?? q;
}

/** Cuánto se parece un nombre a lo dicho (0 = nada; 50 o más = vale). */
function matchScore(q: string, name: string) {
  const n = norm(name);
  if (!n) return 0;
  let score = 0;
  if (n === q) score = 100;
  else if (n.startsWith(q + ' ')) score = 80;
  else if (q.startsWith(n + ' ') || q.endsWith(' ' + n)) score = 70; // "spotify music" → "Spotify"
  else if (` ${n} `.includes(` ${q} `)) score = 60;
  else if (q.split(' ').every((w) => w.length > 1 && ` ${n} `.includes(` ${w} `))) score = 50;
  return score ? score - n.length / 100 : 0; // a igualdad, el nombre más corto (el principal)
}

/** El programa que mejor encaja con lo que se dijo (o null si ninguno lo hace bien). */
async function findApp(spoken: string): Promise<StartApp | null> {
  const q = spokenKey(spoken);
  if (q.length < 2) return null;
  const list = (await startApps()).filter((a) => !/desinstal|uninstall|support center|ayuda|help/i.test(a.name));
  let best: { app: StartApp; score: number } | null = null;
  for (const app of list) {
    const score = matchScore(q, app.name);
    if (score && (!best || score > best.score)) best = { app, score };
  }
  return best && best.score >= 50 ? best.app : null;
}

function launchStartApp(app: StartApp) {
  return new Promise<boolean>((resolve) => {
    // Explorer abre cualquier programa de Inicio (de escritorio o de la Store) por su AppID.
    const child = spawn('explorer.exe', [`shell:AppsFolder\\${app.id}`], { detached: true, stdio: 'ignore' });
    child.once('error', () => resolve(false));
    child.once('spawn', () => {
      child.unref();
      resolve(true);
    });
  });
}

// ── Páginas web ────────────────────────────────────────────────────────

const SITES: Record<string, string> = {
  youtube: 'https://www.youtube.com/',
  google: 'https://www.google.com/',
  gmail: 'https://mail.google.com/',
  correo: 'https://mail.google.com/',
  'el correo': 'https://mail.google.com/',
  drive: 'https://drive.google.com/',
  'google drive': 'https://drive.google.com/',
  maps: 'https://maps.google.com/',
  'google maps': 'https://maps.google.com/',
  netflix: 'https://www.netflix.com/',
  twitch: 'https://www.twitch.tv/',
  facebook: 'https://www.facebook.com/',
  instagram: 'https://www.instagram.com/',
  twitter: 'https://x.com/',
  x: 'https://x.com/',
  tiktok: 'https://www.tiktok.com/',
  github: 'https://github.com/',
  amazon: 'https://www.amazon.com/',
  wikipedia: 'https://es.wikipedia.org/',
  outlook: 'https://outlook.live.com/',
  'mercado libre': 'https://www.mercadolibre.com/',
  'whatsapp web': 'https://web.whatsapp.com/',
  'spotify web': 'https://open.spotify.com/',
};

/** Una dirección de página para lo que se dijo: sitio conocido, o algo como "wikipedia.org". */
function siteFor(spoken: string): string | null {
  const q = norm(spoken);
  if (SITES[q]) return SITES[q];
  const domain = spoken.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[.!?¿¡]+$/, '');
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/.test(domain) && !domain.endsWith('.exe')) return `https://${domain}`;
  return null;
}

/** Solo http(s): nada de file:, javascript: ni programas. */
export function safeUrl(url: string): string | null {
  try {
    const u = new URL(url.trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

export async function openWebsite(url: string): Promise<ActionResult> {
  const safe = safeUrl(url);
  if (!safe) return { ok: false, say: 'Esa dirección no la abro' };
  const result = await openInChrome(safe).catch(async () => {
    await shell.openExternal(safe);
    return 'fallback' as const;
  });
  const host = new URL(safe).hostname.replace(/^www\./, '');
  return { ok: result !== 'failed', say: `Abriendo ${host}` };
}

/** "Spotify", "el bloc de notas", "youtube", "wikipedia.org"… Programa si lo hay; si no, página. */
export async function openThing(spoken: string): Promise<ActionResult> {
  const what = spoken.trim().replace(/[.!?¿¡]+$/g, '');
  const app = await findApp(what);
  if (app) {
    const ok = await launchStartApp(app);
    return ok ? { ok, say: `Abriendo ${app.name}` } : { ok, say: `No pude abrir ${app.name}` };
  }
  const site = siteFor(what);
  if (site) return openWebsite(site);
  return { ok: false, say: `No encontré «${what}»` };
}

/** ¿Es algo que se pueda abrir? (para decidir si "a ver Spotify" era una orden). */
export async function canOpen(spoken: string) {
  const what = spoken.trim().replace(/[.!?¿¡]+$/g, '');
  return Boolean((await findApp(what)) ?? siteFor(what));
}

// ── Cerrar programas ───────────────────────────────────────────────────

interface Running {
  Id: number;
  ProcessName: string;
  Description: string | null;
  MainWindowTitle: string;
}

/** Piezas de Windows (o la propia isla) que nunca se cierran aunque te oiga mal. */
const NEVER_CLOSE = new Set([
  'explorer', 'applicationframehost', 'textinputhost', 'shellexperiencehost', 'startmenuexperiencehost',
  'searchhost', 'searchapp', 'lockapp', 'dwm', 'csrss', 'winlogon', 'sihost', 'ctfmon', 'electron', 'isla',
]);
/** Programas que al cerrar no pierden nada: si no se cierran por las buenas, se cierran del todo. */
const FORCE_OK = new Set(['spotify', 'discord', 'steam', 'steamwebhelper', 'whatsapp', 'telegram']);

export function powershell(script: string, timeout = 10_000) {
  return new Promise<string>((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', `[Console]::OutputEncoding = [Text.Encoding]::UTF8; ${script}`],
      { windowsHide: true, maxBuffer: 4 * 1024 * 1024, timeout },
      (error, stdout) => (error ? reject(error) : resolve(stdout)),
    );
  });
}

/** Programas abiertos con ventana. */
async function runningApps(): Promise<Running[]> {
  const out = await powershell(
    'Get-Process | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object Id, ProcessName, Description, MainWindowTitle | ConvertTo-Json -Compress',
  );
  if (!out.trim()) return [];
  const raw = JSON.parse(out) as Running | Running[];
  return (Array.isArray(raw) ? raw : [raw]).filter(
    (r) => r.Id !== process.pid && !NEVER_CLOSE.has(r.ProcessName.toLowerCase()),
  );
}

/** "Spotify", "el bloc de notas", "Chrome"… Lo cierra como si pulsaras la X. */
export async function closeThing(spoken: string): Promise<ActionResult> {
  const what = spoken.trim().replace(/[.!?¿¡]+$/g, '');
  const q = spokenKey(what);
  if (q.length < 2) return { ok: false, say: 'No sé qué cerrar' };
  let best: { app: Running; score: number } | null = null;
  for (const app of await runningApps()) {
    const score = Math.max(matchScore(q, app.ProcessName), matchScore(q, app.Description ?? ''));
    if (score && (!best || score > best.score)) best = { app, score };
  }
  if (!best || best.score < 50) return { ok: false, say: `No veo «${what}» abierto` };
  const name = best.app.ProcessName;
  const label = best.app.Description || name;
  // Por las buenas: como la X de la ventana (si hay algo sin guardar, el programa lo pregunta).
  await powershell(`Get-Process -Name '${name.replace(/'/g, "''")}' | Where-Object { $_.MainWindowHandle -ne 0 } | ForEach-Object { [void]$_.CloseMainWindow() }`);
  if (!FORCE_OK.has(name.toLowerCase())) return { ok: true, say: `Cerrando ${label}` };
  // Spotify y compañía a veces se quedan en la bandeja: si siguen ahí, se cierran del todo.
  await new Promise((r) => setTimeout(r, 1500));
  const still = (await runningApps()).some((r) => r.ProcessName === name);
  if (still || name.toLowerCase() === 'spotify') {
    await new Promise<void>((resolve) => execFile('taskkill', ['/IM', `${name}.exe`, '/F'], { windowsHide: true }, () => resolve()));
  }
  return { ok: true, say: `Cerré ${label}` };
}

// ── Spotify ────────────────────────────────────────────────────────────
//
// Sin Premium no hay API para controlar la reproducción, pero la app de escritorio sí
// empieza a sonar sola al abrir una canción por su enlace spotify:track:… (probado en el
// equipo del usuario: ~2,5 s). Claude encuentra el enlace con su búsqueda web.

const SPOTIFY_KINDS = ['track', 'album', 'playlist', 'artist', 'episode', 'show'] as const;

/** De "https://open.spotify.com/intl-es/track/ID?si=…" o "spotify:track:ID" a "spotify:track:ID". */
export function spotifyUri(link: string): string | null {
  const t = link.trim();
  const uri = /^spotify:([a-z]+):([A-Za-z0-9]{10,40})$/.exec(t);
  if (uri && (SPOTIFY_KINDS as readonly string[]).includes(uri[1])) return `spotify:${uri[1]}:${uri[2]}`;
  try {
    const u = new URL(t);
    if (u.hostname !== 'open.spotify.com') return null;
    const parts = u.pathname.split('/').filter((p) => p && !p.startsWith('intl-'));
    const [kind, id] = parts;
    if ((SPOTIFY_KINDS as readonly string[]).includes(kind) && /^[A-Za-z0-9]{10,40}$/.test(id ?? '')) return `spotify:${kind}:${id}`;
  } catch {
    // no era una dirección
  }
  return null;
}

/** Título de la ventana de Spotify: "Artista - Canción" mientras suena; "Spotify Free/Premium" en pausa. */
async function spotifyTitle(): Promise<string | null> {
  const out = await powershell(
    "(Get-Process Spotify -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1).MainWindowTitle",
  ).catch(() => '');
  return out.trim() || null;
}

const isIdleTitle = (title: string | null) => !title || /^spotify( free| premium)?$/i.test(title);

type SpotifyTrack = { uri: string; title: string; artist: string };

/** Nombre y canciones de un enlace de Spotify (disco, playlist o artista: sus más escuchadas), leídos de su página pública para incrustar. */
export async function spotifyEntity(uri: string): Promise<{ name: string; tracks: SpotifyTrack[] }> {
  const [, kind, id] = uri.split(':');
  const res = await fetch(`https://open.spotify.com/embed/${kind}/${id}`, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) return { name: '', tracks: [] };
  const html = await res.text();
  const json = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
  if (!json) return { name: '', tracks: [] };
  const entity = JSON.parse(json)?.props?.pageProps?.state?.data?.entity;
  const list: unknown = entity?.trackList;
  const tracks = Array.isArray(list)
    ? list.flatMap((t) =>
        t && typeof t.uri === 'string' && /^spotify:track:[A-Za-z0-9]{10,40}$/.test(t.uri) && t.isPlayable !== false
          ? [{ uri: t.uri, title: String(t.title ?? ''), artist: String(t.subtitle ?? '') }]
          : [],
      )
    : [];
  return { name: typeof entity?.name === 'string' ? entity.name : '', tracks };
}

/** La canción de la lista que más se parece al nombre pedido (o null). */
export function pickTrack(tracks: SpotifyTrack[], song: string): SpotifyTrack | null {
  const want = norm(song);
  if (!want) return null;
  const words = (s: string) => new Set(s.split(' ').filter(Boolean));
  let best: SpotifyTrack | null = null;
  let bestScore = 0;
  for (const t of tracks) {
    const title = norm(t.title);
    // Sin lo de entre paréntesis o tras un guion: "(feat. …)", "- Remastered".
    const core = norm(t.title.replace(/\(.*?\)|\[.*?\]|\s-\s.*$/g, ''));
    let score = 0;
    if (title === want || core === want) score = 1;
    else if (core && (want.includes(core) || title.includes(want))) score = 0.9;
    else {
      const w = words(want);
      const c = words(core || title);
      const shared = [...c].filter((x) => w.has(x)).length;
      score = c.size ? (shared / Math.max(c.size, w.size)) * 0.8 : 0;
    }
    if (score > bestScore) [best, bestScore] = [t, score];
  }
  return bestScore >= 0.5 ? best : null;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Espera (hasta `tries` × 300 ms) a que el título de Spotify cumpla `done`; devuelve el último título. */
async function waitTitle(done: (title: string | null) => boolean, tries: number) {
  let title: string | null = null;
  for (let i = 0; i < tries; i++) {
    await wait(300);
    title = await spotifyTitle();
    if (done(title)) break;
  }
  return title;
}

/** ¿El título de la ventana ("Artista - Canción") es esa canción? */
function titleIs(title: string | null, song: string) {
  if (isIdleTitle(title) || !song) return false;
  const core = norm(song.replace(/\(.*?\)|\[.*?\]|\s-\s.*$/g, ''));
  return Boolean(core) && norm(title ?? '').includes(core);
}

/** Abre (y en la app de escritorio, pone) una canción, disco, playlist o artista de Spotify. */
export async function playSpotify(link: string, song?: string): Promise<ActionResult> {
  let uri = spotifyUri(link);
  if (!uri) return { ok: false, say: 'Ese enlace no es de Spotify' };
  const kind = uri.split(':')[1];
  const info = await spotifyEntity(uri).catch(() => ({ name: '', tracks: [] as SpotifyTrack[] }));
  /** Nombre de la canción que debe sonar (para comprobarlo en el título de la ventana). */
  let expected = kind === 'track' ? info.name : '';
  // Solo una canción empieza a sonar sola: de un disco, playlist o artista se elige la canción.
  if (kind === 'album' || kind === 'playlist' || kind === 'artist') {
    const chosen = song ? pickTrack(info.tracks, song) : info.tracks[0];
    if (chosen) [uri, expected] = [chosen.uri, chosen.title];
    else if (song && info.tracks.length) {
      const titles = info.tracks.slice(0, 15).map((t) => t.title).join(' · ');
      return { ok: false, say: `En ese enlace no está «${song}». Tiene: ${titles}` };
    }
  }
  const desktop = Boolean(app.getApplicationNameForProtocol('spotify://'));
  if (!desktop) {
    // Sin la app de escritorio: el reproductor web (ahí hay que darle play).
    const [, k, id] = uri.split(':');
    await openInChrome(`https://open.spotify.com/${k}/${id}`);
    return { ok: true, say: 'Lo abrí en Spotify web: dale play' };
  }
  // Con algo sonando, Spotify solo muestra la página de la canción nueva sin cambiarla:
  // primero se pausa (si ya suena la pedida, no se toca).
  let title = await spotifyTitle();
  if (expected && titleIs(title, expected)) return { ok: true, say: `Ya está sonando: ${title}` };
  if (!isIdleTitle(title)) {
    press(VK.playPause);
    title = await waitTitle(isIdleTitle, 8);
  }
  console.log('[isla] Spotify abre', uri, expected ? `(«${expected}»)` : '');
  await shell.openExternal(uri);
  // Se comprueba en el título de la ventana que suene (hasta ~6 s: tarda más si Spotify estaba cerrado).
  const playing = (t: string | null) => (expected ? titleIs(t, expected) : !isIdleTitle(t));
  title = await waitTitle(playing, 20);
  if (playing(title)) return { ok: true, say: `Sonando: ${title}` };
  // Se abrió pero no arrancó: un toque de play.
  if (isIdleTitle(title)) {
    press(VK.playPause);
    title = await waitTitle((t) => !isIdleTitle(t), 8);
    if (playing(title)) return { ok: true, say: `Sonando: ${title}` };
  }
  return isIdleTitle(title)
    ? { ok: false, say: 'Abrí la canción en Spotify pero no empezó a sonar: que el usuario le dé play.' }
    : { ok: false, say: `Abrí ${expected ? `«${expected}»` : 'el enlace'} pero Spotify siguió con: ${title}. Que el usuario la elija en Spotify.` };
}

/** Abre la búsqueda de Spotify con ese texto (para lo que no tiene enlace, como tus playlists). */
export async function searchSpotify(text: string): Promise<ActionResult> {
  const q = text.trim().slice(0, 200);
  if (!q) return { ok: false, say: 'No sé qué buscar' };
  if (app.getApplicationNameForProtocol('spotify://')) {
    await shell.openExternal(`spotify:search:${encodeURIComponent(q)}`);
    return { ok: true, say: `Busqué «${q}» en Spotify` };
  }
  await openInChrome(`https://open.spotify.com/search/${encodeURIComponent(q)}`);
  return { ok: true, say: `Busqué «${q}» en Spotify web` };
}

// ── Teclas de música y volumen ─────────────────────────────────────────

const VK = {
  volumeMute: 0xad,
  volumeDown: 0xae,
  volumeUp: 0xaf,
  next: 0xb0,
  previous: 0xb1,
  playPause: 0xb3,
} as const;
const KEYEVENTF_EXTENDEDKEY = 0x1;
const KEYEVENTF_KEYUP = 0x2;

type KeybdEvent = (vk: number, scan: number, flags: number, extra: number) => void;
let keybdEvent: KeybdEvent | null | undefined;

/** Pulsa una tecla multimedia, como las del teclado: la entiende Spotify, YouTube, etc. */
function press(vk: number, times = 1) {
  if (keybdEvent === undefined) {
    try {
      const user32 = koffi.load('user32.dll');
      keybdEvent = user32.func('void __stdcall keybd_event(uint8 bVk, uint8 bScan, uint32 dwFlags, uintptr dwExtraInfo)') as unknown as KeybdEvent;
    } catch (error) {
      console.warn('[isla] sin teclas multimedia:', error);
      keybdEvent = null;
    }
  }
  if (!keybdEvent) return false;
  for (let i = 0; i < times; i++) {
    keybdEvent(vk, 0, KEYEVENTF_EXTENDEDKEY, 0);
    keybdEvent(vk, 0, KEYEVENTF_EXTENDEDKEY | KEYEVENTF_KEYUP, 0);
  }
  return true;
}

export type MediaAction = 'play_pause' | 'next' | 'previous';

export function media(action: MediaAction): ActionResult {
  const vk = action === 'next' ? VK.next : action === 'previous' ? VK.previous : VK.playPause;
  const say = action === 'next' ? 'Siguiente canción' : action === 'previous' ? 'Canción anterior' : 'Pausa / continuar';
  return press(vk) ? { ok: true, say } : { ok: false, say: 'No pude usar las teclas de música' };
}

export type VolumeAction = 'up' | 'down' | 'mute' | 'set';

/** Cada pulsación de volumen mueve 2 %. "set" baja a 0 y sube hasta el porcentaje pedido. */
export function volume(action: VolumeAction, amount?: number): ActionResult {
  let ok: boolean;
  let say: string;
  if (action === 'mute') {
    ok = press(VK.volumeMute);
    say = 'Silencio / sonido';
  } else if (action === 'set') {
    const pct = Math.max(0, Math.min(100, Math.round(amount ?? 50)));
    ok = press(VK.volumeDown, 50) && press(VK.volumeUp, Math.round(pct / 2));
    say = `Volumen al ${pct} %`;
  } else {
    const pct = Math.max(2, Math.min(100, Math.round(amount ?? 10)));
    ok = press(action === 'up' ? VK.volumeUp : VK.volumeDown, Math.round(pct / 2));
    say = action === 'up' ? 'Subiendo el volumen' : 'Bajando el volumen';
  }
  return ok ? { ok, say } : { ok: false, say: 'No pude cambiar el volumen' };
}

/** Lee la lista de programas con tiempo, para que la primera orden no espere. */
export function warmUpActions() {
  void loadApps();
}

// ── Apagar la laptop ───────────────────────────────────────────────────

/** Segundos de margen antes de apagar: para cancelar si Whisper entendió mal. */
export const POWER_OFF_DELAY_S = 30;

/**
 * Apaga Windows con cuenta atrás (Windows muestra su propio aviso). Sin /f: si un programa
 * tiene algo sin guardar, Windows lo pregunta antes de apagar. Se cancela con cancelPowerOff.
 */
export function powerOff(): Promise<ActionResult> {
  return new Promise((resolve) => {
    execFile(
      'shutdown.exe',
      ['/s', '/t', String(POWER_OFF_DELAY_S), '/c', `Sora: la laptop se apaga en ${POWER_OFF_DELAY_S} segundos. Di "Sora, cancela" para evitarlo.`],
      { windowsHide: true },
      (error) => {
        if (!error) return resolve({ ok: true, say: `Me apago en ${POWER_OFF_DELAY_S} s · di «Sora, cancela» para evitarlo` });
        // 1190: ya había un apagado en marcha.
        resolve(
          (error as { code?: number }).code === 1190
            ? { ok: true, say: 'Ya me estoy apagando · di «Sora, cancela» para evitarlo' }
            : { ok: false, say: 'No pude apagar la laptop' },
        );
      },
    );
  });
}

/** Cancela un apagado en marcha. */
export function cancelPowerOff(): Promise<ActionResult> {
  return new Promise((resolve) => {
    execFile('shutdown.exe', ['/a'], { windowsHide: true }, (error) => {
      if (!error) return resolve({ ok: true, say: 'Cancelado: no me apago' });
      // 1116: no había ningún apagado en marcha.
      resolve(
        (error as { code?: number }).code === 1116
          ? { ok: true, say: 'No había ningún apagado pendiente' }
          : { ok: false, say: 'No pude cancelar el apagado' },
      );
    });
  });
}
