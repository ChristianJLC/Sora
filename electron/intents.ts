// Órdenes simples que se cumplen al instante, sin preguntar a Claude: abrir algo, pausa,
// siguiente, anterior y volumen. Lo que no encaje aquí se lo pregunta Claude (que también
// puede hacer estas cosas con sus herramientas, pero tarda un poco más).
import { cancelPowerOff, canOpen, closeThing, media, norm, openThing, powerOff, volume, type ActionResult } from './actions';
import { moveToScreen, screenOrder } from './display';

type Rule = { test: RegExp; run: (m: RegExpExecArray) => ActionResult | Promise<ActionResult> };

const ARTICLE = String.raw`(?:el |la |los |las |un |una |mi |el programa |la app |la aplicacion |la pagina de |la web de |la pagina )?`;

const RULES: Rule[] = [
  // ── Apagar la laptop (solo por voz: Claude no tiene esta herramienta) ──
  // La frase entera, no un trozo: "apaga todo" sí; "apaga todo el volumen" no.
  {
    test: /^(?:apaga(?:r|me|lo)?|apague) (?:todo|la (?:laptop|lap|computadora|compu|pc|maquina)|el (?:pc|ordenador|equipo|computador)|pc)$/,
    run: () => powerOff(),
  },
  {
    test: /^(?:cancela(?:lo|r)?|no (?:te )?apagues|no apagues (?:nada|todo|la laptop|la computadora|la pc)|(?:cancela|deten|para) el apagado)$/,
    run: () => cancelPowerOff(),
  },

  // ── Música ──
  { test: /^(?:pon(?:le|me)? )?(?:pausa|pausar|pausala|detenla|para(?:la)?|deten(?:er)?)(?: (?:a )?(?:la |el )?(?:musica|cancion|video|reproduccion))?$/, run: () => media('play_pause') },
  { test: /^(?:reanuda(?:la)?|continua|sigue(?: con)? la musica|play|dale(?: a)? play|reproduce|quita(?:le)? la pausa|vuelve a poner(?:la)?)$/, run: () => media('play_pause') },
  { test: /^(?:pon |pasa a |cambia a |salta a )?(?:la )?(?:siguiente|proxima)(?: cancion| tema| video)?$|^(?:salta(?:la)?|cambia(?:la)?|pasala|otra|cambia de cancion|salta(?:te)? (?:esta|la) cancion)$/, run: () => media('next') },
  { test: /^(?:pon |vuelve a |regresa a )?(?:la )?(?:anterior|cancion anterior|de antes)$|^(?:atras|regresa|vuelve atras)$/, run: () => media('previous') },

  // ── Volumen ──
  { test: /^(?:sube|subele|aumenta|mas)(?: (?:el|al))? volumen(?: (un poco|mucho|bastante|al maximo))?$|^mas alto$|^subele$/, run: (m) => volume('up', amountFor(m[1])) },
  { test: /^(?:baja|bajale|disminuye|menos)(?: (?:el|al))? volumen(?: (un poco|mucho|bastante|al minimo))?$|^mas bajo$|^bajale$/, run: (m) => volume('down', amountFor(m[1])) },
  { test: /^(?:silencio|silencia(?:lo)?|mutea|mute|quita(?:le)? el sonido|pon(?:le)? el sonido|activa el sonido)$/, run: () => volume('mute') },
  { test: /^(?:pon |sube |baja )?(?:el )?volumen (?:al?|en) (\d{1,3})(?: por ciento)?$/, run: (m) => volume('set', Number(m[1])) },
];

function amountFor(word: string | undefined) {
  if (!word) return 10;
  if (word === 'un poco') return 6;
  if (word.startsWith('al m')) return 100;
  return 20;
}

/** "cierra Spotify", "ciérrame el bloc de notas", "sal de Discord". */
const CLOSE = new RegExp(String.raw`^(?:cierra(?:me|lo|la)?|cierre|cerrar|cerra|sierra|mata|sal de|salte de)\s+${ARTICLE}(.+)$`);

/** "abre Spotify", "ábreme el bloc de notas", "a ver YouTube" (Whisper suele oír así "abre"). */
const OPEN = new RegExp(String.raw`^(?:abre(?:me|lo|la)?|abra|abrir|abri|habre|a ver|ejecuta|inicia|lanza|arranca|entra a|entra en|ve a|vete a|open)\s+${ARTICLE}(.+)$`);

/**
 * Si es una orden simple, la cumple y dice qué hizo; si no, null (que conteste Claude).
 * "a ver qué hora es" empieza como "a ver" pero no abre nada: va a Claude.
 */
export async function runSimpleCommand(text: string): Promise<ActionResult | null> {
  const t = norm(text).replace(/\b(por favor|porfa|porfavor|sora)\b/g, '').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  for (const rule of RULES) {
    const m = rule.test.exec(t);
    if (m) return rule.run(m);
  }
  // "pásate a la otra pantalla": se mueve la isla.
  const target = screenOrder(t);
  if (target) return moveToScreen(target);
  // "mira / a ver mi pantalla": que lo vea Claude (pide permiso), no abrir un programa.
  if (/\bpantalla\b/.test(t)) return null;
  const close = CLOSE.exec(t);
  if (close) {
    const original = text.replace(/^[\s¡¿"'«]*\S+(?:\s+de)?\s+/i, '').replace(/^(el|la|los|las|mi)\s+/i, '');
    return closeThing(original);
  }
  const open = OPEN.exec(t);
  if (open) {
    // Se busca con el texto original (con tildes y puntos: "wikipedia.org").
    const original = text.replace(/^[\s¡¿"'«]*\S+(?:\s+(?:ver|a|en))?\s+/i, '').replace(/^(el|la|los|las|un|una|mi)\s+/i, '');
    for (const candidate of [original, open[1]]) {
      if (await canOpen(candidate)) return openThing(candidate);
    }
  }
  return null;
}
