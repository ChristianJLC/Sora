// ¿La frase es para Sora? Se compara por cómo SUENA, no por cómo lo escribió Whisper:
// "Oye Sora" le sale a menudo "Hoy es hora", "¡Oyesora!" u "Oye, Zora", y todo suena igual.

// Dicho bajito, la "r" suave suena a "d": Whisper escribe "Oyes, Oda" u "Oh, yes, Oda".
// Y "Oye, es hora" es como oye muchas veces "Oye Sora".
const CALLS = ['oyesora', 'oyeesora', 'oysora', 'oigasora', 'eysora', 'eisora', 'olasora', 'aysora', 'oyesoda', 'oysoda', 'sora'];

/**
 * Cómo le sale el nombre a Whisper cuando te oye mal. Solo valen si son la frase ENTERA:
 * dentro de una conversación serían palabras normales. ("Oye sola" no: lo dicen canciones.)
 */
const MISHEARD = ['sona', 'oyesona', 'oyesolo', 'oyesera'];

/** Cómo suena una letra: sin tildes, sin "h" (muda), "z" y "c" suave como "s". null: no es letra. */
function sound(text: string, i: number): string | null {
  const ch = text[i].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (!/[a-zñ]/.test(ch)) return null;
  if (ch === 'h') return '';
  if (ch === 'z') return 's';
  if (ch === 'c' && /[eéií]/i.test(text[i + 1] ?? '')) return 's';
  return ch;
}

/** Clave sonora del texto y, para cada letra de la clave, dónde acaba en el original. */
function soundKey(text: string) {
  let key = '';
  const ends: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const s = sound(text, i);
    if (s === null || s === '') continue;
    // Dos "s" seguidas suenan como una: "Oyes Sora" es "Oye Sora".
    if (s === 's' && key.endsWith('s')) {
      ends[ends.length - 1] = i + 1;
      continue;
    }
    key += s;
    ends.push(i + 1);
  }
  return { key, ends };
}

/** Si el texto EMPIEZA llamándola, dónde acaba la llamada. Si no, null. */
function callEnd(text: string): number | null {
  const { key, ends } = soundKey(text);
  for (const call of CALLS) {
    if (!key.startsWith(call)) continue;
    const cut = ends[call.length - 1];
    // Que termine ahí la palabra: "Sora, abre…" sí; "Soraya" o "Sorata" no.
    if (cut < text.length && sound(text, cut) !== null) continue;
    // "Hoy es hora de irnos" es una frase normal, no una llamada.
    if (/hora$/i.test(text.slice(0, cut)) && /^\s+de\s/i.test(text.slice(cut))) continue;
    return cut;
  }
  return MISHEARD.includes(key) ? text.length : null;
}

/** Quita la llamada, aunque la repitas ("Sora, oye Sora, abre…"). null: no empieza llamándola. */
export function afterCall(text: string): string | null {
  let cut = callEnd(text);
  if (cut === null) return null;
  let rest = text;
  while (cut !== null && rest) {
    rest = rest.slice(cut);
    cut = callEnd(rest);
  }
  return tidy(rest);
}

/**
 * La orden que sigue a su nombre ('' si solo la llamaste) o null si no era para Sora.
 * Con gente hablando alrededor, la llamada queda en medio de una frase larga. Ahí vale:
 *   · al empezar otra oración: "…ya lo pasé. Oye Sora, abre Spotify";
 *   · en cualquier sitio, si Whisper escribió su nombre tras "oye", "hey"…
 * "Le dije a Sora que…" no la despierta.
 */
export function forSora(text: string): string | null {
  const direct = afterCall(text);
  if (direct !== null) return direct;
  const starts = /[.?!…]+\s*|(?<!\p{L})(?=(?:oyes?|oiga|hey|ey|hola)[\s,]+[sz]ora(?!\p{L}))/giu;
  for (const m of text.matchAll(starts)) {
    const rest = text.slice(m.index + m[0].length);
    const end = callEnd(rest);
    // Las formas mal oídas solo valen como frase entera, no como final de otra.
    if (end === null || MISHEARD.includes(soundKey(rest).key)) continue;
    return afterCall(rest);
  }
  return null;
}

/** Quita signos sueltos del principio y pone la mayúscula. */
export function tidy(text: string) {
  const t = text.replace(/^[^\p{L}\p{N}]+/u, '').trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}
