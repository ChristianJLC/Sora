// Saca el texto de documentos de oficina para que Claude pueda leerlos:
//   Word (.docx), Excel (.xlsx, .xlsm), PowerPoint (.pptx) y sus equivalentes de
//   LibreOffice (.odt, .ods, .odp), además de .rtf.
// Por dentro, los formatos de Office y LibreOffice son un ZIP con XML: se descomprime
// (fflate) y se recorre el XML. Los formatos antiguos (.doc, .xls, .ppt) son binarios y no
// se leen: se le pide al usuario que los guarde en el formato nuevo.
import { strFromU8, unzipSync } from 'fflate';

export type Extracted =
  | { ok: true; text: string; kind: 'documento' | 'hoja de cálculo' | 'presentación' }
  | { ok: false; reason: 'old-format' | 'protected' | 'empty' | 'too-long'; chars?: number };

/** Unas 100 000 palabras: de ahí para arriba, mejor avisar que mandarlo recortado. */
export const MAX_EXTRACTED_CHARS = 400_000;
/** Defensa contra ZIP "bomba": lo que se descomprime tiene un tope. */
const MAX_ENTRY_BYTES = 60 * 1024 * 1024;
const MAX_TOTAL_BYTES = 200 * 1024 * 1024;

const OFFICE = new Set(['docx', 'docm', 'xlsx', 'xlsm', 'pptx', 'pptm', 'odt', 'ods', 'odp', 'rtf']);
const OLD_BINARY = new Set(['doc', 'xls', 'ppt']);

/** ¿Es un formato que se lee con este módulo (o uno antiguo del que hay que avisar)? */
export function isOfficeFile(ext: string) {
  return OFFICE.has(ext) || OLD_BINARY.has(ext);
}

// ── Utilidades XML ─────────────────────────────────────────────────────

function decode(s: string) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|apos);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[e.toLowerCase()] ?? m;
  });
}

function attrs(s: string) {
  const out: Record<string, string> = {};
  for (const m of s.matchAll(/([\w:.-]+)\s*=\s*"([^"]*)"/g)) out[m[1]] = decode(m[2]);
  return out;
}

interface TextRules {
  /** Dentro de estas etiquetas, el texto cuenta. */
  text: Set<string>;
  /** Al cerrarse, salto de línea. */
  block: Set<string>;
  /** Al cerrarse, tabulador (celdas de tabla). Dentro de una celda, los párrafos se unen con espacios. */
  cell?: Set<string>;
  /** Al cerrarse, salto de línea (filas de tabla). */
  row?: Set<string>;
  /** Etiquetas vacías que son un salto de línea o un tabulador. */
  br?: Set<string>;
  tab?: Set<string>;
  /** Etiquetas vacías que valen N espacios (ODF: <text:s text:c="3"/>). */
  space?: string;
}

/** Texto de un XML siguiendo unas reglas simples de párrafos, celdas y saltos. */
function xmlText(xml: string, r: TextRules) {
  let out = '';
  let inside = 0;
  let inCell = 0;
  for (const m of xml.matchAll(/<(\/?)([\w:.-]+)([^>]*?)(\/?)>|([^<]+)/g)) {
    const [, close, tag, rest, selfClose, text] = m;
    if (text !== undefined) {
      if (inside > 0) out += decode(text);
      continue;
    }
    if (tag.startsWith('?') || tag.startsWith('!')) continue;
    if (selfClose) {
      if (r.br?.has(tag)) out += '\n';
      else if (r.tab?.has(tag)) out += '\t';
      else if (tag === r.space) out += ' '.repeat(Math.min(100, Number(attrs(rest)['text:c'] ?? 1) || 1));
      else if (r.block.has(tag)) out += '\n';
      continue;
    }
    if (r.text.has(tag)) inside += close ? -1 : 1;
    if (r.cell?.has(tag)) inCell += close ? -1 : 1;
    if (close) {
      if (r.cell?.has(tag)) out = out.replace(/ +$/, '') + '\t';
      else if (r.row?.has(tag)) out = out.replace(/\t$/, '') + '\n';
      else if (r.block.has(tag)) out += inCell > 0 ? ' ' : '\n';
    }
  }
  return out;
}

function tidy(text: string) {
  return text
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function unzip(data: Uint8Array, want: (name: string) => boolean): Map<string, string> {
  let total = 0;
  const files = unzipSync(data, {
    filter: (f) => {
      if (!want(f.name)) return false;
      total += f.originalSize;
      if (f.originalSize > MAX_ENTRY_BYTES || total > MAX_TOTAL_BYTES) throw new Error('demasiado grande al descomprimir');
      return true;
    },
  });
  return new Map(Object.entries(files).map(([name, bytes]) => [name, strFromU8(bytes)]));
}

/** Relaciones de un XML de Office: id → ruta dentro del ZIP. */
function relations(xml: string | undefined, baseDir: string) {
  const map = new Map<string, string>();
  for (const m of (xml ?? '').matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
    const a = attrs(m[1]);
    if (!a.Id || !a.Target) continue;
    map.set(a.Id, a.Target.startsWith('/') ? a.Target.slice(1) : normalize(baseDir + a.Target));
  }
  return map;
}

function normalize(p: string) {
  const parts: string[] = [];
  for (const seg of p.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg && seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}

// ── Word ───────────────────────────────────────────────────────────────

const WORD: TextRules = {
  text: new Set(['w:t']),
  block: new Set(['w:p']),
  cell: new Set(['w:tc']),
  row: new Set(['w:tr']),
  br: new Set(['w:br', 'w:cr']),
  tab: new Set(['w:tab']),
};

function docx(data: Uint8Array) {
  const files = unzip(data, (n) => n === 'word/document.xml' || /^word\/(footnotes|endnotes)\.xml$/.test(n));
  const body = files.get('word/document.xml');
  if (body === undefined) throw new Error('no es un .docx');
  let text = xmlText(body, WORD);
  const notes = ['word/footnotes.xml', 'word/endnotes.xml']
    .map((n) => tidy(xmlText(files.get(n) ?? '', WORD)))
    .filter(Boolean);
  if (notes.length) text += '\n\nNotas al pie:\n' + notes.join('\n');
  return tidy(text);
}

// ── PowerPoint ─────────────────────────────────────────────────────────

const SLIDE: TextRules = {
  text: new Set(['a:t']),
  block: new Set(['a:p']),
  cell: new Set(['a:tc']),
  row: new Set(['a:tr']),
  br: new Set(['a:br']),
};

function pptx(data: Uint8Array) {
  const files = unzip(data, (n) => /^ppt\/(presentation\.xml|_rels\/presentation\.xml\.rels|slides\/[^/]+\.xml(\.rels)?|slides\/_rels\/[^/]+\.rels|notesSlides\/[^/]+\.xml)$/.test(n));
  const pres = files.get('ppt/presentation.xml');
  if (pres === undefined) throw new Error('no es un .pptx');
  // El orden de las diapositivas es el de la presentación, no el de los nombres de archivo.
  const rels = relations(files.get('ppt/_rels/presentation.xml.rels'), 'ppt/');
  const order = [...pres.matchAll(/<p:sldId\b([^>]*?)\/?>/g)]
    .map((m) => rels.get(attrs(m[1])['r:id'] ?? ''))
    .filter((p): p is string => !!p);

  const out: string[] = [];
  order.forEach((slidePath, i) => {
    const slide = tidy(xmlText(files.get(slidePath) ?? '', SLIDE));
    // Notas del orador: la relación de la diapositiva apunta a su notesSlide.
    const dir = slidePath.slice(0, slidePath.lastIndexOf('/') + 1);
    const slideRels = relations(files.get(`${dir}_rels/${slidePath.slice(dir.length)}.rels`), dir);
    const notesPath = [...slideRels.values()].find((p) => p.includes('notesSlides/'));
    const notes = notesPath ? tidy(xmlText(files.get(notesPath) ?? '', SLIDE)).replace(/^\d+$/m, '').trim() : '';
    out.push(`--- Diapositiva ${i + 1} ---\n${slide || '(sin texto)'}${notes ? `\nNotas del orador: ${notes}` : ''}`);
  });
  return tidy(out.join('\n\n'));
}

// ── Excel ──────────────────────────────────────────────────────────────

const BUILTIN_DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 30, 36, 45, 46, 47, 50, 57]);

function isDateFormat(code: string) {
  const plain = code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
  return /[dmyhs]/i.test(plain) && !/^general$/i.test(plain);
}

function colIndex(ref: string) {
  let n = 0;
  for (const ch of ref.replace(/\d+$/, '').toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function serialToDate(serial: number, date1904: boolean) {
  const ms = Math.round((serial + (date1904 ? 1462 : 0)) * 86_400_000) + Date.UTC(1899, 11, 30);
  const iso = new Date(ms).toISOString();
  return serial % 1 === 0 ? iso.slice(0, 10) : iso.slice(0, 16).replace('T', ' ');
}

function number(v: string) {
  const n = Number(v);
  return Number.isFinite(n) ? String(parseFloat(n.toPrecision(12))) : v;
}

function xlsx(data: Uint8Array) {
  const files = unzip(data, (n) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|worksheets\/[^/]+\.xml)$/.test(n));
  const wb = files.get('xl/workbook.xml');
  if (wb === undefined) throw new Error('no es un .xlsx');
  const date1904 = /<workbookPr\b[^>]*date1904="(1|true)"/.test(wb);
  const rels = relations(files.get('xl/_rels/workbook.xml.rels'), 'xl/');

  // Textos compartidos (sin las guías fonéticas <rPh>).
  const shared = [...(files.get('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
    decode([...m[1].replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')),
  );

  // Qué estilos de celda son fechas.
  const styles = files.get('xl/styles.xml') ?? '';
  const custom = new Map<number, string>();
  for (const m of styles.matchAll(/<numFmt\b([^>]*?)\/?>/g)) {
    const a = attrs(m[1]);
    custom.set(Number(a.numFmtId), a.formatCode ?? '');
  }
  const xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(styles)?.[1] ?? '';
  const dateStyle = [...xfs.matchAll(/<xf\b([^>]*?)(?:\/>|>)/g)].map((m) => {
    const id = Number(attrs(m[1]).numFmtId ?? 0);
    return BUILTIN_DATE_FORMATS.has(id) || (custom.has(id) && isDateFormat(custom.get(id)!));
  });

  const out: string[] = [];
  for (const m of wb.matchAll(/<sheet\b([^>]*?)\/?>/g)) {
    const a = attrs(m[1]);
    const xml = files.get(rels.get(a['r:id'] ?? '') ?? '');
    if (xml === undefined) continue;
    const rows: string[] = [];
    for (const row of xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const cells: string[] = [];
      let next = 0;
      for (const c of (row[1] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ca = attrs(c[1]);
        const inner = c[2] ?? '';
        const col = ca.r ? colIndex(ca.r) : next;
        next = col + 1;
        const cached = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
        // Fórmula sin resultado guardado (archivo generado por un programa): se muestra la fórmula.
        const formula = /<f\b[^>]*>([\s\S]*?)<\/f>/.exec(inner)?.[1];
        const raw = cached || (formula ? undefined : cached);
        let value = '';
        if (ca.t === 's') value = shared[Number(raw)] ?? '';
        else if (ca.t === 'inlineStr') value = decode([...inner.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join(''));
        else if (ca.t === 'b') value = raw === '1' ? 'VERDADERO' : 'FALSO';
        else if (raw === undefined && formula) value = '=' + decode(formula);
        else if (raw !== undefined) {
          const v = decode(raw);
          value = ca.t === 'str' || ca.t === 'e' ? v : dateStyle[Number(ca.s ?? 0)] && Number.isFinite(Number(v)) ? serialToDate(Number(v), date1904) : number(v);
        }
        if (col < 16_384) cells[col] = value.replace(/[\t\r\n]+/g, ' ');
      }
      const line = Array.from(cells, (v) => v ?? '').join('\t').replace(/\t+$/, '');
      if (line.trim()) rows.push(line);
    }
    out.push(`--- Hoja: ${a.name ?? 'sin nombre'} ---\n${rows.length ? rows.join('\n') : '(vacía)'}`);
  }
  return tidy(out.join('\n\n'));
}

// ── LibreOffice (OpenDocument) ─────────────────────────────────────────

const ODF: TextRules = {
  text: new Set(['text:p', 'text:h']),
  block: new Set(['text:p', 'text:h']),
  cell: new Set(['table:table-cell']),
  row: new Set(['table:table-row']),
  br: new Set(['text:line-break']),
  tab: new Set(['text:tab']),
  space: 'text:s',
};

function odf(data: Uint8Array, ext: string) {
  const content = unzip(data, (n) => n === 'content.xml').get('content.xml');
  if (content === undefined) throw new Error('no es OpenDocument');
  if (ext === 'odp') {
    const pages = [...content.matchAll(/<draw:page\b[^>]*>([\s\S]*?)<\/draw:page>/g)];
    return tidy(pages.map((p, i) => `--- Diapositiva ${i + 1} ---\n${tidy(xmlText(p[1], ODF)) || '(sin texto)'}`).join('\n\n'));
  }
  if (ext === 'ods') {
    const out: string[] = [];
    for (const t of content.matchAll(/<table:table\b([^>]*)>([\s\S]*?)<\/table:table>/g)) {
      const rows: string[] = [];
      for (const r of t[2].matchAll(/<table:table-row\b[^>]*?(?:\/>|>([\s\S]*?)<\/table:table-row>)/g)) {
        const cells: string[] = [];
        for (const c of (r[1] ?? '').matchAll(/<table:(?:covered-)?table-cell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/table:(?:covered-)?table-cell>)/g)) {
          const a = attrs(c[1]);
          const value = (a['office:date-value'] ?? tidy(xmlText(c[2] ?? '', ODF))).replace(/[\t\r\n]+/g, ' ');
          const repeat = Math.min(Number(a['table:number-columns-repeated'] ?? 1) || 1, value ? 200 : 1);
          for (let i = 0; i < repeat; i++) cells.push(value);
        }
        const line = cells.join('\t').replace(/\t+$/, '');
        if (line.trim()) rows.push(line);
      }
      out.push(`--- Hoja: ${attrs(t[1])['table:name'] ?? 'sin nombre'} ---\n${rows.length ? rows.join('\n') : '(vacía)'}`);
    }
    return tidy(out.join('\n\n'));
  }
  return tidy(xmlText(content, ODF));
}

// ── RTF ────────────────────────────────────────────────────────────────

function rtf(data: Uint8Array) {
  const src = strFromU8(data, true);
  if (!src.startsWith('{\\rtf')) throw new Error('no es RTF');
  let out = '';
  let skip = 0; // profundidad de grupos que no son texto (tablas de fuentes, imágenes…)
  let depth = 0;
  const skipStack: number[] = [];
  for (const m of src.matchAll(/\\'([0-9a-f]{2})|\\u(-?\d+) ?\??|\\([a-z]+)(-?\d+)? ?|\\([^a-z])|([{}])|([^\\{}\r\n]+)/gi)) {
    const [, hex, uni, word, , sym, brace, text] = m;
    if (brace === '{') {
      depth++;
      skipStack.push(skip);
    } else if (brace === '}') {
      depth--;
      skip = skipStack.pop() ?? 0;
    } else if (skip) continue;
    else if (sym === '*') skip = depth;
    else if (word && /^(fonttbl|colortbl|stylesheet|info|pict|header|footer|themedata|datastore|xmlnstbl|listtable|listoverridetable|rsidtbl|generator)$/.test(word)) skip = depth;
    else if (word === 'par' || word === 'line') out += '\n';
    else if (word === 'tab' || word === 'cell') out += '\t';
    else if (word === 'row') out += '\n';
    else if (hex) out += String.fromCharCode(parseInt(hex, 16));
    else if (uni) out += String.fromCharCode(((Number(uni) % 65536) + 65536) % 65536);
    else if (sym && '\\{}'.includes(sym)) out += sym;
    else if (text) out += text;
  }
  return tidy(out);
}

// ── Entrada ────────────────────────────────────────────────────────────

const KIND: Record<string, 'documento' | 'hoja de cálculo' | 'presentación'> = {
  docx: 'documento', docm: 'documento', odt: 'documento', rtf: 'documento',
  xlsx: 'hoja de cálculo', xlsm: 'hoja de cálculo', ods: 'hoja de cálculo',
  pptx: 'presentación', pptm: 'presentación', odp: 'presentación',
};

export function extractOffice(data: Uint8Array, ext: string): Extracted {
  if (OLD_BINARY.has(ext)) return { ok: false, reason: 'old-format' };
  // Los archivos de Office con contraseña no son ZIP: van cifrados dentro de un contenedor antiguo.
  const isZip = data[0] === 0x50 && data[1] === 0x4b;
  if (ext !== 'rtf' && !isZip) return { ok: false, reason: data[0] === 0xd0 && data[1] === 0xcf ? 'protected' : 'empty' };
  let text: string;
  try {
    if (ext === 'docx' || ext === 'docm') text = docx(data);
    else if (ext === 'pptx' || ext === 'pptm') text = pptx(data);
    else if (ext === 'xlsx' || ext === 'xlsm') text = xlsx(data);
    else if (ext === 'rtf') text = rtf(data);
    else text = odf(data, ext);
  } catch (error) {
    console.warn('[isla] no se pudo leer el documento:', error instanceof Error ? error.message : error);
    return { ok: false, reason: 'empty' };
  }
  if (!text.replace(/---.*---|\(vacía\)|\(sin texto\)/g, '').trim()) return { ok: false, reason: 'empty' };
  if (text.length > MAX_EXTRACTED_CHARS) return { ok: false, reason: 'too-long', chars: text.length };
  return { ok: true, text, kind: KIND[ext] };
}
