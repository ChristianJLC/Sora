// Spotify con la cuenta Premium del usuario, por su Web API: buscar y poner canciones, discos,
// artistas y playlists (también las suyas y sus "Me gusta"), pausa, siguiente, aleatorio, cola…
//
// Inicio de sesión: "Authorization Code con PKCE" (sin secreto, pensado para apps de escritorio).
// El usuario crea su app en developer.spotify.com y pone el Client ID en el .env como
// SPOTIFY_CLIENT_ID. Se abre el navegador una vez, da permiso y Spotify vuelve a
// http://127.0.0.1:<puerto>/callback, donde escucha un servidor local solo durante el inicio.
// El token para renovar el acceso se guarda cifrado con el sistema (safeStorage).
import { app, safeStorage, shell } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { readEnv } from './env';
import { norm, type ActionResult } from './actions';
import type { SpotifyStatus } from '../src/shared/ipc';

const API = 'https://api.spotify.com/v1';
const ACCOUNTS = 'https://accounts.spotify.com';
/** Puerto registrado en la app de Spotify. Con PKCE, Spotify acepta cualquier puerto de 127.0.0.1 con la misma ruta. */
const PREFERRED_PORT = 8000;
const CALLBACK_PATH = '/callback';
const LOGIN_TIMEOUT_MS = 5 * 60_000;
const SCOPES = [
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-read-currently-playing',
  'playlist-read-private',
  'playlist-read-collaborative',
  'user-library-read',
  'user-library-modify',
];

// ── Lo guardado en disco ───────────────────────────────────────────────

interface Saved {
  /** Token de renovación, cifrado (base64) si el sistema lo permite. */
  refresh: string;
  encrypted: boolean;
  user: string | null;
}

const file = () => path.join(app.getPath('userData'), 'spotify.json');
let saved: Saved | null | undefined;
let access: { token: string; until: number } | null = null;
let connecting = false;
const listeners = new Set<(s: SpotifyStatus) => void>();

function load(): Saved | null {
  if (saved !== undefined) return saved;
  try {
    const s = JSON.parse(fs.readFileSync(file(), 'utf8')) as Saved;
    saved = typeof s.refresh === 'string' && s.refresh ? s : null;
  } catch {
    saved = null;
  }
  return saved;
}

function store(refresh: string, user: string | null) {
  const encrypted = safeStorage.isEncryptionAvailable();
  saved = { refresh: encrypted ? safeStorage.encryptString(refresh).toString('base64') : refresh, encrypted, user };
  fs.writeFileSync(file(), JSON.stringify(saved));
}

function refreshToken(): string | null {
  const s = load();
  if (!s) return null;
  try {
    return s.encrypted ? safeStorage.decryptString(Buffer.from(s.refresh, 'base64')) : s.refresh;
  } catch {
    return null;
  }
}

const clientId = () => readEnv('SPOTIFY_CLIENT_ID');

export function spotifyStatus(): SpotifyStatus {
  const s = load();
  return { configured: Boolean(clientId()), connected: Boolean(s), user: s?.user ?? null, connecting };
}

/** ¿Puede Sora usar la API? (Si no, Claude usa el método antiguo: búsqueda web + enlace.) */
export const spotifyConnected = () => Boolean(clientId() && load());

export function onSpotifyStatus(cb: (s: SpotifyStatus) => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

const emit = () => {
  const s = spotifyStatus();
  for (const cb of listeners) cb(s);
};

export function disconnectSpotify() {
  saved = null;
  access = null;
  try {
    fs.rmSync(file(), { force: true });
  } catch {
    /* no estaba */
  }
  emit();
}

// ── Inicio de sesión (PKCE) ────────────────────────────────────────────

const base64url = (b: Buffer) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function tokenRequest(form: Record<string, string>) {
  const res = await fetch(`${ACCOUNTS}/api/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form),
  });
  const json = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !json.access_token) throw new Error(json.error_description || json.error || `HTTP ${res.status}`);
  access = { token: json.access_token, until: Date.now() + ((json.expires_in ?? 3600) - 60) * 1000 };
  return json;
}

/** Abre un servidor en 127.0.0.1 (el puerto registrado o, si está ocupado, otro). */
function listen(server: http.Server): Promise<number> {
  return new Promise((resolve, reject) => {
    const tryPort = (port: number) => {
      server.once('error', (error: NodeJS.ErrnoException) => {
        if (port !== 0 && error.code === 'EADDRINUSE') tryPort(0);
        else reject(error);
      });
      server.listen(port, '127.0.0.1', () => resolve((server.address() as { port: number }).port));
    };
    tryPort(PREFERRED_PORT);
  });
}

const PAGE = (title: string, text: string) =>
  `<!doctype html><meta charset="utf-8"><title>${title}</title><body style="font:16px system-ui;background:#111;color:#eee;display:grid;place-items:center;height:90vh"><div style="text-align:center"><h2>${title}</h2><p>${text}</p></div>`;

/** Conecta la cuenta: abre el navegador para dar permiso y espera la vuelta. */
export async function connectSpotify(): Promise<{ ok: boolean; message: string }> {
  const id = clientId();
  if (!id) return { ok: false, message: 'Falta SPOTIFY_CLIENT_ID en el archivo .env' };
  if (connecting) return { ok: false, message: 'Ya estoy esperando al navegador' };
  connecting = true;
  emit();

  const verifier = base64url(crypto.randomBytes(64));
  const challenge = base64url(crypto.createHash('sha256').update(verifier).digest());
  const state = base64url(crypto.randomBytes(16));
  const server = http.createServer();
  try {
    const port = await listen(server);
    const redirect = `http://127.0.0.1:${port}${CALLBACK_PATH}`;
    const code = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Se acabó el tiempo para dar permiso')), LOGIN_TIMEOUT_MS);
      server.on('request', (req, res) => {
        const url = new URL(req.url ?? '/', redirect);
        if (url.pathname !== CALLBACK_PATH) {
          res.writeHead(404).end();
          return;
        }
        const error = url.searchParams.get('error');
        const got = url.searchParams.get('code');
        const ok = !error && got && url.searchParams.get('state') === state;
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(ok ? PAGE('¡Listo!', 'Sora ya está conectada a tu Spotify. Puedes cerrar esta pestaña.') : PAGE('No se conectó', 'Vuelve a intentarlo desde los ajustes de Sora.'));
        clearTimeout(timer);
        if (ok) resolve(got!);
        else reject(new Error(error === 'access_denied' ? 'No diste permiso' : error || 'Respuesta inválida'));
      });
      const params = new URLSearchParams({
        client_id: id,
        response_type: 'code',
        redirect_uri: redirect,
        code_challenge_method: 'S256',
        code_challenge: challenge,
        scope: SCOPES.join(' '),
        state,
      });
      void shell.openExternal(`${ACCOUNTS}/authorize?${params}`);
    });

    const tokens = await tokenRequest({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirect,
      client_id: id,
      code_verifier: verifier,
    });
    if (!tokens.refresh_token) throw new Error('Spotify no devolvió el token de renovación');
    store(tokens.refresh_token, null);
    const me = (await api('GET', '/me').catch(() => null)) as { display_name?: string; id?: string } | null;
    store(tokens.refresh_token, me?.display_name || me?.id || null);
    console.log('[isla] Spotify conectado');
    return { ok: true, message: 'Conectado' };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn('[isla] Spotify no se conectó:', message);
    return { ok: false, message };
  } finally {
    server.close();
    connecting = false;
    emit();
  }
}

// ── Llamadas a la API ──────────────────────────────────────────────────

class SpotifyError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
    message: string,
  ) {
    super(message);
  }
}

async function accessToken(): Promise<string> {
  if (access && Date.now() < access.until) return access.token;
  const id = clientId();
  const refresh = refreshToken();
  if (!id || !refresh) throw new SpotifyError(401, 'NOT_CONNECTED', 'Spotify no está conectado');
  try {
    const t = await tokenRequest({ grant_type: 'refresh_token', refresh_token: refresh, client_id: id });
    if (t.refresh_token && t.refresh_token !== refresh) store(t.refresh_token, load()?.user ?? null);
    return t.access_token!;
  } catch (error) {
    // Permiso retirado o app borrada: hay que volver a conectar.
    if (error instanceof Error && /invalid_grant|revoked|invalid_client/i.test(error.message)) disconnectSpotify();
    throw new SpotifyError(401, 'NOT_CONNECTED', 'Spotify se desconectó: vuelve a conectarlo en los ajustes');
  }
}

async function api(method: string, route: string, body?: unknown, retried = false): Promise<unknown> {
  const token = await accessToken();
  const res = await fetch(`${API}${route}`, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : method === 'GET' ? undefined : '',
  });
  if (res.status === 401 && !retried) {
    access = null;
    return api(method, route, body, true);
  }
  if (res.status === 429 && !retried) {
    const wait = Math.min(5, Number(res.headers.get('retry-after')) || 1);
    await new Promise((r) => setTimeout(r, wait * 1000));
    return api(method, route, body, true);
  }
  if (res.status === 204) return null;
  const text = await res.text();
  let json: Record<string, unknown> | null = null;
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    if (res.ok) return null; // respuesta sin JSON (algunas órdenes devuelven texto vacío o un id)
  }
  if (!res.ok) {
    const err = (json?.error ?? {}) as { message?: string; reason?: string };
    throw new SpotifyError(res.status, err.reason ?? '', err.message ?? `HTTP ${res.status}`);
  }
  return json;
}

const q = (params: Record<string, string | number | boolean | undefined>) =>
  new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)])).toString();

// ── Dispositivo donde suena ────────────────────────────────────────────

interface Device {
  id: string | null;
  is_active: boolean;
  name: string;
  type: string;
}

async function devices(): Promise<Device[]> {
  const r = (await api('GET', '/me/player/devices')) as { devices?: Device[] } | null;
  return (r?.devices ?? []).filter((d) => d.id);
}

/** El que está sonando; si no, la app de Spotify de este PC; si no está abierta, se abre y se espera. */
async function targetDevice(): Promise<string> {
  const pick = (list: Device[]) =>
    list.find((d) => d.is_active) ??
    list.find((d) => d.type === 'Computer' && d.name.toLowerCase() === os.hostname().toLowerCase()) ??
    list.find((d) => d.type === 'Computer') ??
    list[0];
  let found = pick(await devices());
  if (found?.id) return found.id;
  // Spotify cerrado: se abre (minimizado no se puede; sale su ventana) y se espera a que se conecte.
  await shell.openExternal('spotify:');
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 750));
    found = pick(await devices());
    if (found?.id) return found.id;
  }
  throw new SpotifyError(404, 'NO_ACTIVE_DEVICE', 'No encontré Spotify abierto en ningún dispositivo');
}

// ── Buscar y poner ─────────────────────────────────────────────────────

export type SpotifyKind = 'cancion' | 'album' | 'artista' | 'playlist' | 'mi_playlist' | 'me_gusta';

interface Named {
  name: string;
  uri: string;
  artists?: { name: string }[];
  owner?: { display_name?: string };
}

const describe = (item: Named) => (item.artists?.length ? `«${item.name}» de ${item.artists.map((a) => a.name).join(', ')}` : `«${item.name}»`);

/** Busca en Spotify (máximo 10 resultados por tipo; el primero suele ser el bueno). */
async function search(text: string, type: 'track' | 'album' | 'artist' | 'playlist'): Promise<Named[]> {
  const r = (await api('GET', `/search?${q({ q: text, type, limit: 5 })}`)) as Record<string, { items?: (Named | null)[] }> | null;
  return (r?.[`${type}s`]?.items ?? []).filter((x): x is Named => !!x && typeof x.uri === 'string');
}

/** Las playlists del usuario (hasta 200) y la que más se parece al nombre dicho. */
async function myPlaylist(name: string): Promise<Named | null> {
  const all: Named[] = [];
  for (let offset = 0; offset < 200; offset += 50) {
    const r = (await api('GET', `/me/playlists?${q({ limit: 50, offset })}`)) as { items?: (Named | null)[]; next?: string | null } | null;
    all.push(...(r?.items ?? []).filter((x): x is Named => !!x && typeof x.uri === 'string'));
    if (!r?.next) break;
  }
  const want = norm(name).replace(/\b(mi|mis|la|el|playlist|lista)\b/g, '').replace(/\s+/g, ' ').trim();
  if (!want) return null;
  let best: Named | null = null;
  let bestScore = 0;
  for (const p of all) {
    const n = norm(p.name);
    const score = n === want ? 100 : n.startsWith(want) || n.endsWith(want) ? 80 : n.includes(want) ? 70 : want.split(' ').filter((w) => w.length > 2 && n.includes(w)).length * 20;
    if (score > bestScore) {
      best = p;
      bestScore = score;
    }
  }
  return bestScore >= 20 ? best : null;
}

/** Tus "Me gusta" (las 100 más recientes), para ponerlas como lista. */
async function likedTracks(): Promise<string[]> {
  const uris: string[] = [];
  for (let offset = 0; offset < 100; offset += 50) {
    const r = (await api('GET', `/me/tracks?${q({ limit: 50, offset })}`)) as { items?: { track?: { uri?: string } | null }[]; next?: string | null } | null;
    for (const it of r?.items ?? []) if (it.track?.uri?.startsWith('spotify:track:')) uris.push(it.track.uri);
    if (!r?.next) break;
  }
  return uris;
}

function shuffled<T>(list: T[]) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Qué suena ahora ("«Canción» de Artista"), o null. */
async function nowPlaying(): Promise<{ text: string; uri: string; playing: boolean } | null> {
  const r = (await api('GET', '/me/player/currently-playing')) as { is_playing?: boolean; item?: Named | null } | null;
  if (!r?.item) return null;
  return { text: describe(r.item), uri: r.item.uri, playing: Boolean(r.is_playing) };
}

function friendly(error: unknown): ActionResult {
  if (error instanceof SpotifyError) {
    if (error.reason === 'NOT_CONNECTED') return { ok: false, say: error.message };
    if (error.reason === 'NO_ACTIVE_DEVICE' || error.status === 404) return { ok: false, say: 'No hay ningún Spotify abierto donde sonar. Que el usuario abra Spotify.' };
    if (error.reason === 'PREMIUM_REQUIRED') return { ok: false, say: 'Spotify dice que hace falta Premium para esto.' };
    if (error.status === 403) return { ok: false, say: `Spotify no lo permitió: ${error.message}` };
    return { ok: false, say: `Spotify falló: ${error.message}` };
  }
  return { ok: false, say: `Spotify falló: ${error instanceof Error ? error.message : String(error)}` };
}

/** Pone lo que pidas: canción, disco, artista, playlist pública, una tuya o tus "Me gusta". */
export async function spotifyPlay(text: string, kind: SpotifyKind, shuffle?: boolean): Promise<ActionResult> {
  try {
    let body: Record<string, unknown>;
    let what: string;
    if (kind === 'me_gusta') {
      const uris = await likedTracks();
      if (!uris.length) return { ok: false, say: 'No tienes canciones en "Me gusta".' };
      body = { uris: shuffle !== false ? shuffled(uris) : uris };
      what = 'tus "Me gusta"';
    } else if (kind === 'mi_playlist') {
      const p = await myPlaylist(text);
      if (!p) return { ok: false, say: `No encontré ninguna playlist tuya que se llame «${text}».` };
      body = { context_uri: p.uri };
      what = `tu playlist «${p.name}»`;
    } else {
      const type = ({ cancion: 'track', album: 'album', artista: 'artist', playlist: 'playlist' } as const)[kind];
      const [first] = await search(text, type);
      if (!first) return { ok: false, say: `No encontré «${text}» en Spotify.` };
      body = type === 'track' ? { uris: [first.uri] } : { context_uri: first.uri };
      what = type === 'playlist' ? `la playlist «${first.name}»` : type === 'artist' ? `a ${first.name}` : describe(first);
    }
    const device = await targetDevice();
    if (shuffle !== undefined && kind !== 'cancion') {
      await api('PUT', `/me/player/shuffle?${q({ state: shuffle, device_id: device })}`).catch(() => null);
    }
    await api('PUT', `/me/player/play?${q({ device_id: device })}`, body);
    console.log('[isla] Spotify pone', what);
    // Lo que suena de verdad (tarda un instante en cambiar).
    await new Promise((r) => setTimeout(r, 900));
    const now = await nowPlaying().catch(() => null);
    return { ok: true, say: now ? `Puse ${what}. Suena ${now.text}.` : `Puse ${what}.` };
  } catch (error) {
    return friendly(error);
  }
}

export type SpotifyControl =
  | 'pausa'
  | 'continuar'
  | 'siguiente'
  | 'anterior'
  | 'aleatorio'
  | 'sin_aleatorio'
  | 'repetir_cancion'
  | 'repetir_todo'
  | 'sin_repetir'
  | 'que_suena'
  | 'guardar_me_gusta';

export const SPOTIFY_CONTROLS: SpotifyControl[] = [
  'pausa', 'continuar', 'siguiente', 'anterior', 'aleatorio', 'sin_aleatorio',
  'repetir_cancion', 'repetir_todo', 'sin_repetir', 'que_suena', 'guardar_me_gusta',
];

/** Pausa, siguiente, aleatorio, repetir, qué suena, guardar en "Me gusta". */
export async function spotifyControl(action: SpotifyControl): Promise<ActionResult> {
  try {
    switch (action) {
      case 'que_suena': {
        const now = await nowPlaying();
        return { ok: true, say: now ? `${now.playing ? 'Suena' : 'En pausa'}: ${now.text}` : 'No suena nada en Spotify.' };
      }
      case 'guardar_me_gusta': {
        const now = await nowPlaying();
        if (!now) return { ok: false, say: 'No suena nada que guardar.' };
        await api('PUT', `/me/library?${q({ uris: now.uri })}`);
        return { ok: true, say: `Guardé ${now.text} en "Me gusta".` };
      }
      case 'continuar':
        await api('PUT', `/me/player/play?${q({ device_id: await targetDevice() })}`);
        return { ok: true, say: 'Sigue sonando.' };
      case 'pausa':
        await api('PUT', '/me/player/pause');
        return { ok: true, say: 'En pausa.' };
      case 'siguiente':
      case 'anterior': {
        await api('POST', `/me/player/${action === 'siguiente' ? 'next' : 'previous'}`);
        await new Promise((r) => setTimeout(r, 700));
        const now = await nowPlaying().catch(() => null);
        return { ok: true, say: now ? `Ahora suena ${now.text}.` : 'Hecho.' };
      }
      case 'aleatorio':
      case 'sin_aleatorio':
        await api('PUT', `/me/player/shuffle?${q({ state: action === 'aleatorio' })}`);
        return { ok: true, say: action === 'aleatorio' ? 'Aleatorio activado.' : 'Aleatorio desactivado.' };
      case 'repetir_cancion':
      case 'repetir_todo':
      case 'sin_repetir': {
        const state = action === 'repetir_cancion' ? 'track' : action === 'repetir_todo' ? 'context' : 'off';
        await api('PUT', `/me/player/repeat?${q({ state })}`);
        return { ok: true, say: state === 'off' ? 'Sin repetir.' : state === 'track' ? 'Repetiré esta canción.' : 'Repetiré la lista.' };
      }
    }
  } catch (error) {
    if (error instanceof SpotifyError && error.status === 404 && action !== 'continuar') {
      return { ok: false, say: 'No suena nada en Spotify ahora mismo.' };
    }
    return friendly(error);
  }
}

/** Añade una canción a la cola (suena después de la actual). */
export async function spotifyQueue(text: string): Promise<ActionResult> {
  try {
    const [first] = await search(text, 'track');
    if (!first) return { ok: false, say: `No encontré «${text}» en Spotify.` };
    await api('POST', `/me/player/queue?${q({ uri: first.uri })}`);
    return { ok: true, say: `Añadí ${describe(first)} a la cola.` };
  } catch (error) {
    return friendly(error);
  }
}
