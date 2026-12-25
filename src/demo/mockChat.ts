// Respuestas de prueba del chat (esta versión no tiene IA real).
import { CHAT } from '../tokens';

const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

export async function mockAnswer(question: string, { file }: { file: string | null }): Promise<string> {
  await sleep(CHAT.mockThinkMs);
  const q = question.toLowerCase();

  if (/\b(hola|buenas|hey)\b/.test(q)) {
    return '¡Hola! Soy Sora. Todavía funciono con datos de prueba, pero ya puedo charlar un poco.';
  }
  if (file && /total|precio|cu[aá]nto|importe/.test(q)) {
    return `Según ${file}, el total es de 1.240 € sin IVA (1.500,40 € con IVA). El presupuesto vale hasta el 30 de enero.`;
  }
  if (file && /resum|de qu[eé] trata|qu[eé] es/.test(q)) {
    return `${file} es un presupuesto de tres páginas: diseño, desarrollo y un año de mantenimiento.`;
  }
  return file
    ? `Aún no puedo leer ${file} de verdad: esta versión usa datos de prueba. Cuando me conecten a la IA, te responderé sobre su contenido.`
    : 'Aún uso datos de prueba, así que no puedo responderte de verdad. Cuando me conecten a la IA, lo haré.';
}
