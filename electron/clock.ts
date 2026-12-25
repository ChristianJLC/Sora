/** Fecha y hora del PC en palabras, con su zona horaria: "viernes, 25 de diciembre de 2026, 15:04 (America/Lima)". */
export function nowText(date = new Date()): string {
  const day = date.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const time = date.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit', hour12: false });
  return `${day}, ${time} (${Intl.DateTimeFormat().resolvedOptions().timeZone})`;
}
