// Lo que Sora contesta en la isla pequeña cuando le hablas: cuánto ocupa, cuánto dura, y las
// frases que solo quieren decir "nada, déjalo".
import { VOICE_TEXT } from '../layout';
import { ISLAND, VOICE_REPLY } from '../tokens';

/** Alto que necesita la isla para que quepa `text` (se mide con el mismo estilo que se verá). */
export function replyHeight(text: string) {
  const box = document.createElement('div');
  box.className = 'voice-text voice-reply';
  Object.assign(box.style, { width: `${VOICE_TEXT.replyW}px`, visibility: 'hidden' });
  const span = document.createElement('span');
  span.textContent = text;
  box.append(span);
  document.body.append(box);
  const h = box.offsetHeight;
  box.remove();
  return Math.max(ISLAND.voice.h, h + VOICE_REPLY.padY * 2);
}

/** Cuánto se deja a la vista: lo justo para leerla. */
export const viewMs = (text: string) =>
  Math.min(VOICE_REPLY.maxMs, VOICE_REPLY.minMs + text.split(/\s+/).filter(Boolean).length * VOICE_REPLY.perWordMs);

const NOTHING =
  /^(?:(?:no|ah|ay|ya|bueno|ok|okey|vale|perdon|sora|oye|por ahora|de momento) )*(?:no|nada(?: nada)*(?: mas)?|(?:no )?(?:quiero|necesito|dije|es) nada(?: mas)?|olvidalo|dejalo(?: asi| ahi)?|no importa|no era (?:nada|a ti|contigo|para ti)|no te (?:hable|llame|llamaba|dije nada)|falsa alarma|ya no|ya esta|me equivoque|gracias|muchas gracias)(?: (?:gracias|sora|perdon|olvidalo|dejalo|no|por ahora|de momento))*$/;

/** "Nada", "olvídalo", "no", "gracias"… (la frase entera): no hay nada que hacer ni que preguntar. */
export function nothingToDo(text: string): string | null {
  const t = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!NOTHING.test(t)) return null;
  return /^(?:muchas )?gracias/.test(t) ? '¡De nada!' : 'Vale, aquí estoy';
}
