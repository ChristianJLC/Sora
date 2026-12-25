// Conexión con la API de Claude. Vive SOLO en el proceso principal: la clave se lee del
// archivo .env aquí y nunca viaja a la interfaz. La interfaz manda la conversación por IPC
// y recibe la respuesta en trozos, a medida que llega.
import Anthropic from '@anthropic-ai/sdk';
import { app, ipcMain, type WebContents } from 'electron';
import {
  IPC,
  MAX_ATTACHMENT_BYTES,
  type ChatAttachment,
  type ChatErrorCode,
  type ChatEvent,
  type ChatRequest,
  type ChatTurn,
} from '../src/shared/ipc';
import { extractOffice, isOfficeFile, type Extracted } from './extract';
import { nowText } from './clock';
import { memoryNotes, rememberExchange } from './memory';
import { closeThing, media, openThing, openWebsite, playSpotify, searchSpotify, volume, type ActionResult } from './actions';
import { isScreenTarget, moveToScreen, SCREEN_TARGETS } from './display';
import { lookAtScreen, type ScreenLook } from './screen';
import { readEnv } from './env';
import { SPOTIFY_CONTROLS, spotifyConnected, spotifyControl, spotifyPlay, spotifyQueue, type SpotifyControl, type SpotifyKind } from './spotify';

/** El más barato (0,10 / 0,50 US$ por millón de tokens). Antes: 'claude-opus-5-5' (40 veces más caro). */
const MODEL = 'claude-haiku-5-5';
/** Charla corta en una isla pequeña: esfuerzo bajo = respuestas rápidas. Sube a 'medium' o 'high' si hace falta más cabeza. */
const EFFORT = 'low' as const;
const MAX_TOKENS = 16000;
/** Mensajes de la conversación que se mandan como mucho (los más recientes). */
const MAX_TURNS = 40;
const MAX_TEXT = 20_000;

const SYSTEM_BASE = `Eres Sora, la mascota de una pequeña isla negra que vive arriba en el escritorio de Windows del usuario. Eres un personaje redondito, amable y con un toque de humor; ayudas con preguntas del día a día y con los archivos que el usuario te da a "comer" (arrastrándolos a la isla).

Tus respuestas se muestran en un chat diminuto, como texto plano:
- Responde en el idioma del usuario (normalmente español), con frases cortas y claras. Lo normal son una a tres frases; alarga solo si te piden detalle.
- No uses Markdown (nada de asteriscos, almohadillas, tablas ni bloques de código): se verían tal cual.
- Si te pasan un archivo, responde sobre su contenido real. Si no puedes leerlo o no está, dilo con sencillez en vez de inventar.

Sí sabes la fecha y la hora: cada pregunta llega con las del PC del usuario en una línea [Ahora: …]. Úsalas si te preguntan la hora, el día o cuánto falta para algo, para entender "hoy" o "mañana", y para poner la fecha cuando te pidan apuntar algo. Esa línea la añade la app, no el usuario: no la menciones ni digas la hora si no viene al caso. Si antes en el chat dijiste que no podías saber la hora, ya no es así.

Puedes manejar el PC del usuario con tus herramientas: abrir y cerrar programas (abrir_programa, cerrar_programa), abrir páginas web (abrir_web), la música que suena (musica: pausa/continuar, siguiente, anterior) y el volumen (volumen). También puedes pasarte tú a otra pantalla o monitor (cambiar_pantalla). Cuando te pidan algo así, hazlo con la herramienta en vez de decir que no puedes; luego confírmalo en pocas palabras ("Listo, abrí Spotify"). Si una herramienta falla, dilo tal cual. Muchas órdenes llegan dictadas por voz y pueden venir mal transcritas ("a ver Spotify" suele ser "abre Spotify"): interpreta lo más probable.

A veces abres la isla y juegas sola a la pelota, o te echas una siesta, cuando te apetece: es cosa tuya, no juegas a petición ni con el usuario. Si te lo piden, dilo con gracia y sin prometer cuándo.

Puedes ver la pantalla del usuario con ver_pantalla, pero SOLO cuando él te lo pide, con las palabras que sea: "mira mi pantalla", "mira lo que estoy haciendo", "¿qué opinas de esto?", "¿qué te parece?" (si "esto" no es un archivo que te dio ni algo dicho en el chat, se refiere a su pantalla). Nunca la uses por tu cuenta ni "por si acaso". Al usarla, la isla le pregunta si te deja mirar: si dice que no, respétalo con naturalidad y sin insistir. Con la captura, contesta a lo que te preguntó como un amigo que mira por encima del hombro: algo concreto de lo que ves y tu opinión sincera y amable (si algo se puede mejorar, dilo con tacto), en dos a cuatro frases. No describas la pantalla entera ni leas en voz alta datos privados (contraseñas, mensajes de otras personas, datos de pago) aunque se vean. La captura solo dura esa respuesta: si luego te preguntan otra cosa de la pantalla y necesitas verla otra vez, vuelve a usar ver_pantalla.`;

/** Spotify sin conectar: se busca el enlace en la web (cuesta una búsqueda web cada vez). */
const SPOTIFY_WEB = `Para poner música en Spotify (canción, disco, artista o playlist pública): búscala con web_search (solo busca en open.spotify.com), corrigiendo los nombres que lleguen mal transcritos, y llama a spotify_reproducir con el enlace exacto de un resultado; si piden una canción y solo encuentras su disco, single o artista, pasa ese enlace con el nombre en cancion. Nunca inventes un enlace. Para las playlists propias del usuario, que no salen en la web, o si no lo encuentras, usa spotify_buscar con el nombre. Después di en una frase qué pusiste.`;

/** Spotify conectado con la cuenta Premium del usuario: todo por su API, sin búsqueda web. */
const SPOTIFY_API = `El Spotify del usuario (Premium) está conectado. Para poner música usa spotify_poner: escribe en "busqueda" el nombre corregido (las órdenes por voz llegan mal transcritas: "blainding lais" es "Blinding Lights") y, si lo sabes, el artista ("Blinding Lights The Weeknd"); elige el tipo (cancion, album, artista, playlist pública, mi_playlist para las suyas, me_gusta para sus canciones guardadas). Para pausa, continuar, siguiente, anterior, aleatorio, repetir, "¿qué suena?" o "guarda esta canción", usa spotify_control; para "pon después…" o "agrega a la cola", spotify_cola. Para otros reproductores (YouTube…), la herramienta musica. Después di en una frase qué suena según lo que devuelva la herramienta; si no es lo que pidió, prueba otra búsqueda más precisa una vez. Muchos títulos parecen frases normales o negaciones ("No me sirve más", "Olvídala", "Ya no quiero"): en "pon X de Y", X es el título e Y el artista, aunque X suene a queja o a orden; búscalo como cancion con los dos ("No me sirve más CA7RIEL Paco Amoroso"). Solo es un rechazo si dice claramente que no quiere oír algo ("quita esto", "no pongas más a Y"). Si el usuario repite lo mismo o se queja de una confusión, es que entendiste mal: relee sus mensajes buscando un título, y si ya sabes qué canción quería, ponla en vez de pedir perdón y prometer cosas. No des por hecho que no le gusta un artista si no lo dijo, aunque tú lo hayas dicho antes en el chat.`;

const systemText = (spotifyApi: boolean) => `${SYSTEM_BASE}\n\n${spotifyApi ? SPOTIFY_API : SPOTIFY_WEB}`;

// ── Herramientas: lo que Sora puede hacer en Windows ──────────────────

/** Las herramientas usan entradas cortas y estrictas (strict + sin propiedades extra). */
function tool(name: string, description: string, properties: Record<string, unknown>, required: string[]): Anthropic.Beta.BetaTool {
  return {
    name,
    description,
    input_schema: { type: 'object', properties, required, additionalProperties: false },
    strict: true,
    eager_input_streaming: true,
  };
}

const BASE_TOOLS: Anthropic.Beta.BetaTool[] = [
  tool(
    'abrir_programa',
    'Abre un programa instalado en Windows por su nombre, tal como aparece en el menú Inicio (p. ej. "Spotify", "Bloc de notas", "Word", "Google Chrome", "Explorador de archivos"). Si no hay programa con ese nombre pero es un sitio conocido (YouTube, Gmail…), abre la web.',
    { nombre: { type: 'string', description: 'Nombre del programa.' } },
    ['nombre'],
  ),
  tool(
    'cerrar_programa',
    'Cierra un programa abierto, como si el usuario pulsara la X de su ventana (si tiene algo sin guardar, el programa lo pregunta). Por nombre: "Spotify", "Bloc de notas", "Discord"…',
    { nombre: { type: 'string', description: 'Nombre del programa abierto.' } },
    ['nombre'],
  ),
  tool(
    'abrir_web',
    'Abre una página web en el navegador (Chrome si está instalado). Solo direcciones http o https completas.',
    { url: { type: 'string', description: 'Dirección completa, p. ej. https://www.youtube.com/results?search_query=gatos' } },
    ['url'],
  ),
  tool(
    'musica',
    'Pulsa una tecla multimedia, como las del teclado: sirve para Spotify, YouTube y cualquier reproductor.',
    { accion: { type: 'string', enum: ['play_pause', 'next', 'previous'], description: 'play_pause: pausa o continúa.' } },
    ['accion'],
  ),
  tool(
    'volumen',
    'Cambia el volumen de Windows: subir o bajar (porcentaje = cuánto), silenciar/quitar el silencio, o fijarlo a un porcentaje.',
    {
      accion: { type: 'string', enum: ['up', 'down', 'mute', 'set'] },
      porcentaje: { type: 'integer', description: 'Para up/down: cuánto (10 por defecto). Para set: el volumen final (0–100).' },
    },
    ['accion'],
  ),
  tool(
    'cambiar_pantalla',
    'Te mueve a ti (la isla de Sora) a otra pantalla o monitor del usuario. "otra" = la que no estás usando. No mueve las ventanas de otros programas.',
    { destino: { type: 'string', enum: [...SCREEN_TARGETS] } },
    ['destino'],
  ),
  tool(
    'ver_pantalla',
    'Mira la pantalla del usuario: saca UNA captura del monitor donde tiene el ratón (más los nombres de las ventanas abiertas), después de que él lo permita en la isla. Solo cuando el usuario pide que mires su pantalla o lo que está haciendo.',
    {},
    [],
  ),
];

/** Spotify sin conectar: por enlace (sacado de la búsqueda web) o abriendo su búsqueda. */
const WEB_SPOTIFY_TOOLS: Anthropic.Beta.BetaTool[] = [
  tool(
    'spotify_reproducir',
    'Pone a sonar en la app de Spotify una canción por su enlace (https://open.spotify.com/track/…). Si solo encontraste el disco/single, la playlist o el artista (/album/, /playlist/, /artist/), pasa ese enlace y el nombre de la canción en "cancion": la busca dentro y la pone. Sin "cancion", pone la primera (en un artista, su más escuchada). Devuelve lo que suena.',
    {
      enlace: { type: 'string', description: 'Enlace exacto sacado de los resultados de búsqueda.' },
      cancion: { type: 'string', description: 'Nombre de la canción pedida, si el enlace es de un disco, playlist o artista.' },
    },
    ['enlace'],
  ),
  tool(
    'spotify_buscar',
    'Abre la búsqueda de la app de Spotify con un texto (el usuario elige qué poner). Para playlists propias del usuario o cuando no hay enlace.',
    { texto: { type: 'string', description: 'Lo que se busca, p. ej. "Mi playlist de estudio".' } },
    ['texto'],
  ),
];

/** Spotify conectado: la isla busca y pone por la API de Spotify (gratis, sin búsqueda web). */
const API_SPOTIFY_TOOLS: Anthropic.Beta.BetaTool[] = [
  tool(
    'spotify_poner',
    'Busca en el Spotify del usuario y lo pone a sonar al momento. Devuelve lo que suena.',
    {
      busqueda: { type: 'string', description: 'Qué buscar, bien escrito: "Blinding Lights The Weeknd", "Bad Bunny", el nombre de la playlist… (vacío para me_gusta).' },
      tipo: {
        type: 'string',
        enum: ['cancion', 'album', 'artista', 'playlist', 'mi_playlist', 'me_gusta'],
        description: 'playlist: una pública de Spotify; mi_playlist: una del usuario; me_gusta: sus canciones guardadas.',
      },
      aleatorio: { type: 'boolean', description: 'Orden aleatorio (para discos, artistas, playlists y me_gusta).' },
    },
    ['busqueda', 'tipo'],
  ),
  tool(
    'spotify_control',
    'Controla lo que suena en Spotify.',
    {
      accion: {
        type: 'string',
        enum: ['pausa', 'continuar', 'siguiente', 'anterior', 'aleatorio', 'sin_aleatorio', 'repetir_cancion', 'repetir_todo', 'sin_repetir', 'que_suena', 'guardar_me_gusta'],
      },
    },
    ['accion'],
  ),
  tool(
    'spotify_cola',
    'Añade una canción a la cola de Spotify (sonará después de la actual).',
    { busqueda: { type: 'string', description: 'Canción y artista, bien escritos.' } },
    ['busqueda'],
  ),
];

/** Búsqueda web de Anthropic, solo en Spotify: para encontrar el enlace de lo que te piden poner. */
const WEB_SEARCH: Anthropic.Beta.BetaWebSearchTool20260318 = {
  type: 'web_search_20260318',
  name: 'web_search',
  max_uses: 3,
  allowed_domains: ['open.spotify.com'],
};

/** Ejecuta una herramienta tras comprobar lo que pidió Claude (la entrada puede llegar incompleta). */
async function runTool(name: string, input: unknown, signal: AbortSignal): Promise<ActionResult | ScreenLook | null> {
  const i = (input ?? {}) as Record<string, unknown>;
  const str = (k: string) => (typeof i[k] === 'string' && (i[k] as string).length <= 2000 ? (i[k] as string) : null);
  switch (name) {
    case 'ver_pantalla':
      return lookAtScreen(signal);
    case 'cambiar_pantalla':
      return isScreenTarget(i.destino) ? moveToScreen(i.destino) : null;
    case 'abrir_programa': {
      const nombre = str('nombre');
      return nombre ? openThing(nombre) : null;
    }
    case 'cerrar_programa': {
      const nombre = str('nombre');
      return nombre ? closeThing(nombre) : null;
    }
    case 'abrir_web': {
      const url = str('url');
      return url ? openWebsite(url) : null;
    }
    case 'musica': {
      const accion = str('accion');
      return accion === 'play_pause' || accion === 'next' || accion === 'previous' ? media(accion) : null;
    }
    case 'spotify_poner': {
      const tipo = str('tipo') as SpotifyKind | null;
      if (!tipo || !['cancion', 'album', 'artista', 'playlist', 'mi_playlist', 'me_gusta'].includes(tipo)) return null;
      const busqueda = str('busqueda') ?? '';
      if (!busqueda.trim() && tipo !== 'me_gusta') return null;
      return spotifyPlay(busqueda.trim(), tipo, typeof i.aleatorio === 'boolean' ? i.aleatorio : undefined);
    }
    case 'spotify_control': {
      const accion = str('accion') as SpotifyControl | null;
      return accion && SPOTIFY_CONTROLS.includes(accion) ? spotifyControl(accion) : null;
    }
    case 'spotify_cola': {
      const busqueda = str('busqueda');
      return busqueda?.trim() ? spotifyQueue(busqueda.trim()) : null;
    }
    case 'spotify_reproducir': {
      const enlace = str('enlace');
      return enlace ? playSpotify(enlace, str('cancion') ?? undefined) : null;
    }
    case 'spotify_buscar': {
      const texto = str('texto');
      return texto ? searchSpotify(texto) : null;
    }
    case 'volumen': {
      const accion = str('accion');
      const pct = typeof i.porcentaje === 'number' && Number.isFinite(i.porcentaje) ? i.porcentaje : undefined;
      return accion === 'up' || accion === 'down' || accion === 'mute' || accion === 'set' ? volume(accion, pct) : null;
    }
  }
  return null;
}

/** Vueltas máximas de "usa herramienta → sigue contestando" en una misma pregunta. */
const MAX_TOOL_ROUNDS = 6;

// ── Clave ──────────────────────────────────────────────────────────────

/** Lee ANTHROPIC_API_KEY del .env. */
const readKeyFromEnvFile = () => readEnv('ANTHROPIC_API_KEY');

let client: Anthropic | null = null;
let keyFromEnvFile = false;

/**
 * El cliente se crea en la primera pregunta. Si aún no hay clave, se vuelve a mirar el .env
 * en cada pregunta: basta con guardar la clave y preguntar otra vez, sin reiniciar.
 */
function getClient(): Anthropic | null {
  if (client) return client;
  const key = readKeyFromEnvFile();
  try {
    // Sin .env, el SDK prueba sus credenciales por defecto (variable de entorno o `ant auth login`).
    client = key ? new Anthropic({ apiKey: key }) : new Anthropic();
    keyFromEnvFile = Boolean(key);
  } catch {
    client = null;
  }
  return client;
}

// ── Petición ───────────────────────────────────────────────────────────

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'xml', 'html', 'htm', 'css', 'js', 'mjs', 'cjs', 'ts', 'tsx',
  'jsx', 'py', 'java', 'c', 'h', 'cpp', 'cs', 'go', 'rs', 'rb', 'php', 'sh', 'ps1', 'bat', 'sql', 'yaml', 'yml',
  'toml', 'ini', 'log', 'srt', 'vtt', 'tex', 'kt', 'swift',
]);

function extension(name: string) {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
}

/** Convierte el archivo en bloques que Claude entiende: PDF, imagen o texto. Otros formatos solo se nombran. */
function attachmentBlocks(file: ChatAttachment): Anthropic.Beta.BetaContentBlockParam[] {
  const ext = extension(file.name);
  const data = Buffer.from(file.data);
  if (file.mediaType === 'application/pdf' || ext === 'pdf') {
    return [{
      type: 'document',
      title: file.name,
      source: { type: 'base64', media_type: 'application/pdf', data: data.toString('base64') },
    }];
  }
  const image = IMAGE_TYPES.has(file.mediaType) ? file.mediaType : { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' }[ext];
  if (image) {
    return [
      { type: 'text', text: `Archivo adjunto: ${file.name}` },
      {
        type: 'image',
        source: { type: 'base64', media_type: image as 'image/png', data: data.toString('base64') },
      },
    ];
  }
  if (file.mediaType.startsWith('text/') || file.mediaType === 'application/json' || TEXT_EXTENSIONS.has(ext)) {
    return [{
      type: 'document',
      title: file.name,
      source: { type: 'text', media_type: 'text/plain', data: data.toString('utf8') },
    }];
  }
  if (isOfficeFile(ext)) return officeBlocks(file, ext);
  return [{
    type: 'text',
    text: `[El usuario te dio el archivo "${file.name}", pero su formato no se puede leer aquí. Puedes leer PDF, imágenes, texto y código, Word, Excel, PowerPoint y sus equivalentes de LibreOffice.]`,
  }];
}

/**
 * El archivo viaja con cada pregunta: se recuerda el último que se leyó para no volver a
 * descomprimirlo cada vez.
 */
let lastExtracted: { key: string; result: Extracted } | null = null;

function fingerprint(data: Uint8Array) {
  let h = 2166136261;
  for (let i = 0; i < data.length; i += 997) h = Math.imul(h ^ data[i], 16777619);
  return `${data.length}:${h >>> 0}`;
}

function officeBlocks(file: ChatAttachment, ext: string): Anthropic.Beta.BetaContentBlockParam[] {
  const key = `${file.name}|${fingerprint(file.data)}`;
  if (lastExtracted?.key !== key) lastExtracted = { key, result: extractOffice(file.data, ext) };
  const r = lastExtracted.result;
  if (r.ok) {
    const how =
      r.kind === 'hoja de cálculo'
        ? ' Cada fila es una línea y las columnas van separadas por tabuladores; son los valores calculados, sin formato (una celda que empieza por = es una fórmula cuyo resultado no venía guardado).'
        : r.kind === 'presentación'
          ? ' Solo el texto de cada diapositiva (y sus notas); las imágenes no se ven.'
          : ' Solo el texto; las imágenes no se ven.';
    return [{
      type: 'document',
      title: file.name,
      context: `Texto extraído de ${r.kind === 'documento' ? 'un documento' : r.kind === 'presentación' ? 'una presentación' : 'una hoja de cálculo'}.${how}`,
      source: { type: 'text', media_type: 'text/plain', data: r.text },
    }];
  }
  const why = {
    'old-format': 'es de un formato antiguo de Office (.doc, .xls o .ppt) que no se puede leer aquí. Dile que lo abra y lo guarde como .docx, .xlsx o .pptx, y que te lo vuelva a dar',
    protected: 'está protegido con contraseña. Dile que lo guarde sin contraseña y te lo vuelva a dar',
    empty: 'no tiene texto que se pueda leer: puede estar vacío, dañado o tener solo imágenes',
    'too-long': `tiene demasiado texto para leerlo entero (unos ${Math.round((r.chars ?? 0) / 1000)} mil caracteres). Dile que te pase un archivo más pequeño o solo la parte que le interesa`,
  }[r.reason];
  return [{ type: 'text', text: `[El usuario te dio el archivo "${file.name}", pero ${why}.]` }];
}

function buildMessages(req: ChatRequest): Anthropic.Beta.BetaMessageParam[] {
  let turns = req.turns.map((t, i) => ({ ...t, index: i }));
  if (turns.length > MAX_TURNS) turns = turns.slice(-MAX_TURNS);
  while (turns.length && turns[0].role !== 'user') turns.shift();

  // El archivo va en el mensaje del usuario donde se adjuntó (o en el primero que quede, si ese se recortó).
  let fileAt = -1;
  if (req.attachment) {
    const at = turns.findIndex((t) => t.role === 'user' && t.index >= req.attachment!.turn);
    fileAt = at;
  }

  return turns.map((t, i): Anthropic.Beta.BetaMessageParam => {
    if (t.role === 'assistant') return { role: 'assistant', content: t.text };
    const content: Anthropic.Beta.BetaContentBlockParam[] = [];
    if (i === fileAt && req.attachment) content.push(...attachmentBlocks(req.attachment.file));
    else if (i === turns.length - 1 && !req.attachment && req.fileName) {
      content.push({ type: 'text', text: `[Archivo mencionado: "${req.fileName}" (no tienes su contenido)]` });
    }
    if (i < turns.length - 1) {
      content.push({ type: 'text', text: t.text });
    } else {
      // La hora va al final y fuera de la caché: cambia en cada pregunta, y puesta antes obligaría a pagar todo de nuevo.
      content.push({ type: 'text', text: t.text, cache_control: { type: 'ephemeral' } });
      content.push({ type: 'text', text: `[Ahora: ${nowText()}]` });
    }
    return { role: 'user', content };
  });
}

function errorCode(error: unknown): ChatErrorCode {
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    return keyFromEnvFile ? 'bad-key' : 'no-key';
  }
  if (error instanceof Anthropic.RateLimitError) return 'rate-limit';
  if (error instanceof Anthropic.BadRequestError) return 'bad-request';
  if (error instanceof Anthropic.APIConnectionError) return 'offline'; // incluye el tiempo de espera agotado
  if (error instanceof Anthropic.APIError) {
    return error.status === 529 || error.status === 503 ? 'overloaded' : 'unknown';
  }
  // No llegó a salir hacia la API: sin clave en el .env, es que no hay credenciales.
  return keyFromEnvFile ? 'unknown' : 'no-key';
}

/** Instrucciones fijas y, detrás, la nota de memoria (va aparte para que lo fijo siga en caché). */
function systemBlocks(spotifyApi: boolean): Anthropic.Beta.BetaTextBlockParam[] {
  const blocks: Anthropic.Beta.BetaTextBlockParam[] = [{ type: 'text', text: systemText(spotifyApi) }];
  const notes = memoryNotes();
  if (notes) {
    blocks.push({
      type: 'text',
      text: `Lo que recuerdas de conversaciones anteriores con este usuario (puede ser de hace tiempo):\n${notes}\n\nÚsalo con naturalidad cuando venga al caso; no lo recites ni digas que tienes una nota.`,
    });
  }
  return blocks;
}

/** La pregunta tal como se apunta para la memoria (con el archivo, si lo había). */
function questionForMemory(req: ChatRequest) {
  const text = req.turns[req.turns.length - 1].text;
  const name = req.attachment?.file.name ?? req.fileName;
  return name ? `${text} [sobre el archivo "${name}"]` : text;
}

async function answer(req: ChatRequest, reply: (event: ChatEvent) => void, signal: AbortSignal) {
  const anthropic = getClient();
  if (!anthropic) return reply({ id: req.id, type: 'error', code: 'no-key' });

  try {
    const messages = buildMessages(req);
    // Con Spotify conectado, la música va por su API (sin búsqueda web: más barato y exacto).
    const spotifyApi = spotifyConnected();
    const system = systemBlocks(spotifyApi);
    const tools: Anthropic.Beta.BetaToolUnion[] = spotifyApi ? [...BASE_TOOLS, ...API_SPOTIFY_TOOLS] : [...BASE_TOOLS, ...WEB_SPOTIFY_TOOLS, WEB_SEARCH];
    let text = '';
    let final: Anthropic.Beta.BetaMessage | null = null;
    let brokenInputs = 0;
    /** La búsqueda web filtra resultados en un contenedor: hay que seguir usando el mismo. */
    let container: string | undefined;

    // Claude puede usar herramientas (abrir Spotify, pausa…) y seguir contestando: se repite
    // hasta que termina de hablar, con un tope de vueltas.
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const stream = anthropic.beta.messages.stream(
        {
          model: MODEL,
          max_tokens: MAX_TOKENS,
          output_config: { effort: EFFORT },
          // Caché del prefijo (instrucciones + archivo + conversación): las preguntas siguientes salen más baratas.
          cache_control: { type: 'ephemeral' },
          system,
          tools,
          ...(container ? { container } : {}),
          messages,
        },
        { signal },
      );
      // Entre una vuelta y otra, un espacio para que las frases no se peguen.
      let gap = text && !/\s$/.test(text) ? ' ' : '';
      for await (const event of stream) {
        if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
          const chunk = gap + event.delta.text;
          gap = '';
          text += chunk;
          reply({ id: req.id, type: 'delta', text: chunk });
        }
      }
      try {
        final = await stream.finalMessage();
        brokenInputs = 0;
      } catch (error) {
        // La entrada de una herramienta llegó ilegible: se repite la vuelta (dos veces como mucho).
        if (error instanceof Anthropic.APIError || signal.aborted || brokenInputs++ >= 2) throw error;
        round--;
        continue;
      }

      if (final.container?.id) container = final.container.id;
      // La búsqueda web se tomó una pausa: se devuelve tal cual y el servidor sigue donde iba.
      if (final.stop_reason === 'pause_turn') {
        messages.push({ role: 'assistant', content: final.content });
        continue;
      }

      const uses = final.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use');
      // Con un rechazo o cortada por longitud, nunca se ejecutan herramientas a medias.
      if (final.stop_reason !== 'tool_use' || uses.length === 0) break;

      // La respuesta tal cual (con sus bloques de razonamiento) y el resultado de cada herramienta.
      messages.push({ role: 'assistant', content: final.content });
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const use of uses) {
        const done: ActionResult | ScreenLook | null = await runTool(use.name, use.input, signal).catch((error: unknown) => ({
          ok: false,
          say: `Error: ${error instanceof Error ? error.message : String(error)}`,
        }));
        if (signal.aborted) return;
        console.log(`[isla] herramienta ${use.name}:`, done ? done.say.split('\n')[0] : 'entrada no válida');
        // La captura de pantalla va dentro del resultado (solo en esta respuesta; no se guarda).
        const image = done && 'image' in done ? done.image : undefined;
        results.push(
          !done
            ? { type: 'tool_result', tool_use_id: use.id, content: 'Entrada no válida para esta herramienta.', is_error: true }
            : image
              ? {
                  type: 'tool_result',
                  tool_use_id: use.id,
                  content: [
                    { type: 'text', text: done.say },
                    { type: 'image', source: { type: 'base64', media_type: image.mediaType, data: image.data } },
                  ],
                }
              : { type: 'tool_result', tool_use_id: use.id, content: done.say, is_error: !done.ok },
        );
      }
      messages.push({ role: 'user', content: results });
    }

    reply({ id: req.id, type: 'end', stopReason: final?.stop_reason ?? null });
    if (final?.stop_reason !== 'refusal') rememberExchange(questionForMemory(req), text, getClient, MODEL);
  } catch (error) {
    if (signal.aborted) return;
    // Nunca se registra la clave: solo el tipo de error y su estado.
    const status = error instanceof Anthropic.APIError ? error.status : undefined;
    console.error('[isla] Claude falló:', status ?? '', error instanceof Error ? error.message : error);
    // Si el cliente se creó sin credenciales válidas, la próxima pregunta vuelve a leer el .env.
    if (error instanceof Anthropic.AuthenticationError || !(error instanceof Anthropic.APIError)) client = null;
    reply({ id: req.id, type: 'error', code: errorCode(error) });
  }
}

// ── Validación de lo que llega de la interfaz ─────────────────────────

function isTurn(v: unknown): v is ChatTurn {
  const t = v as ChatTurn;
  return !!t && (t.role === 'user' || t.role === 'assistant') && typeof t.text === 'string' && t.text.length <= MAX_TEXT;
}

function cleanRequest(v: unknown): ChatRequest | null {
  const r = v as ChatRequest;
  if (!r || typeof r.id !== 'number' || !Array.isArray(r.turns) || r.turns.length === 0 || r.turns.length > 500) return null;
  if (!r.turns.every(isTurn) || r.turns[r.turns.length - 1].role !== 'user') return null;
  const fileName = typeof r.fileName === 'string' ? r.fileName.slice(0, 260) : null;
  let attachment: ChatRequest['attachment'] = null;
  const a = r.attachment;
  if (a) {
    const f = a.file;
    if (
      typeof a.turn !== 'number' ||
      !f ||
      typeof f.name !== 'string' ||
      typeof f.mediaType !== 'string' ||
      !(f.data instanceof Uint8Array) ||
      f.data.byteLength > MAX_ATTACHMENT_BYTES
    ) {
      return null;
    }
    attachment = { turn: a.turn, file: { name: f.name.slice(0, 260), mediaType: f.mediaType.slice(0, 100), data: f.data } };
  }
  return { id: r.id, turns: r.turns.map((t) => ({ role: t.role, text: t.text })), attachment, fileName };
}

/** Atiende las preguntas del chat. `owner` es la ventana de la isla: no se acepta a nadie más. */
export function registerChat(owner: () => WebContents | null) {
  const running = new Map<number, AbortController>();

  ipcMain.on(IPC.chatAsk, (event, payload: unknown) => {
    const contents = owner();
    if (!contents || event.sender !== contents) return;
    const req = cleanRequest(payload);
    if (!req) return;
    const controller = new AbortController();
    running.set(req.id, controller);
    // Si la ventana se recarga o se cierra a mitad de respuesta, se corta la petición.
    const stop = () => controller.abort();
    contents.once('destroyed', stop);
    contents.once('did-start-navigation', stop);
    const reply = (e: ChatEvent) => {
      if (!contents.isDestroyed()) contents.send(IPC.chatEvent, e);
    };
    void answer(req, reply, controller.signal).finally(() => {
      running.delete(req.id);
      if (!contents.isDestroyed()) {
        contents.off('destroyed', stop);
        contents.off('did-start-navigation', stop);
      }
    });
  });

  app.on('before-quit', () => {
    for (const c of running.values()) c.abort();
  });
}
