/**
 * Zero-dependency first-worksheet reader for standard .xlsx files (OOXML ZIP).
 * Uses standard Web DecompressionStream('deflate-raw') so it runs cleanly in
 * modern browsers and Bun tests without adding third-party spreadsheet packages.
 */

const textDecoder = new TextDecoder('utf-8');

/** The biggest file the import pages open. */
const MAX_FILE_BYTES = 10 * 1024 * 1024;
/** An .xlsx is a zip, so a small file can unpack to gigabytes and freeze the page. */
const MAX_UNPACKED_BYTES = 60 * 1024 * 1024;
const MAX_COLUMNS = 500;
const MAX_FILLED_ROWS = 20_000;
const TOO_BIG = 'This spreadsheet is too big to open here. Split it into smaller files, or save only the rows you need as CSV.';

/** Call before reading an uploaded .csv or .xlsx into memory. */
export function checkFileSize(bytes: number) {
  if (bytes > MAX_FILE_BYTES) throw new Error('This file is over 10 MB. Split it into smaller files and import them one at a time.');
}

type Budget = { left: number };

type ZipEntry = {
  name: string;
  compressionMethod: number;
  compressedSize: number;
  localHeaderOffset: number;
};

function readUint16LE(view: DataView, offset: number): number {
  return view.getUint16(offset, true);
}

function readUint32LE(view: DataView, offset: number): number {
  return view.getUint32(offset, true);
}

function findEndOfCentralDirectory(bytes: Uint8Array): number {
  const minOffset = Math.max(0, bytes.length - 65_557);
  for (let i = bytes.length - 22; i >= minOffset; i -= 1) {
    if (
      bytes[i] === 0x50
      && bytes[i + 1] === 0x4b
      && bytes[i + 2] === 0x05
      && bytes[i + 3] === 0x06
    ) {
      return i;
    }
  }
  return -1;
}

function parseZipDirectory(bytes: Uint8Array): Map<string, ZipEntry> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocdOffset = findEndOfCentralDirectory(bytes);
  if (eocdOffset < 0) throw new Error('Invalid .xlsx file: ZIP directory not found.');

  const entryCount = readUint16LE(view, eocdOffset + 10);
  const centralDirOffset = readUint32LE(view, eocdOffset + 16);
  const entries = new Map<string, ZipEntry>();

  let offset = centralDirOffset;
  for (let i = 0; i < entryCount; i += 1) {
    if (offset + 46 > bytes.length || readUint32LE(view, offset) !== 0x02014b50) break;
    const compressionMethod = readUint16LE(view, offset + 10);
    const compressedSize = readUint32LE(view, offset + 20);
    const nameLen = readUint16LE(view, offset + 28);
    const extraLen = readUint16LE(view, offset + 30);
    const commentLen = readUint16LE(view, offset + 32);
    const localHeaderOffset = readUint32LE(view, offset + 42);
    const name = textDecoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLen));
    entries.set(name, { name, compressionMethod, compressedSize, localHeaderOffset });
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function inflateRaw(compressed: Uint8Array, budget: Budget): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This browser does not support direct .xlsx reading. Save the spreadsheet as CSV and upload the .csv file.');
  }
  const stream = new Blob([compressed as unknown as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    budget.left -= value.length;
    if (budget.left < 0) {
      await reader.cancel().catch(() => undefined);
      throw new Error(TOO_BIG);
    }
    chunks.push(value);
    size += value.length;
  }
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

async function readZipText(bytes: Uint8Array, entries: Map<string, ZipEntry>, name: string, budget: Budget): Promise<string | null> {
  const entry = entries.get(name);
  if (!entry) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const offset = entry.localHeaderOffset;
  if (offset + 30 > bytes.length || readUint32LE(view, offset) !== 0x04034b50) {
    throw new Error(`Invalid ZIP entry header for ${name}.`);
  }
  const nameLen = readUint16LE(view, offset + 26);
  const extraLen = readUint16LE(view, offset + 28);
  const dataStart = offset + 30 + nameLen + extraLen;
  const raw = bytes.subarray(dataStart, dataStart + entry.compressedSize);

  if (entry.compressionMethod === 0) return textDecoder.decode(raw);
  if (entry.compressionMethod === 8) {
    const inflated = await inflateRaw(raw, budget);
    return textDecoder.decode(inflated);
  }
  throw new Error(`Unsupported ZIP compression method (${entry.compressionMethod}) in .xlsx file.`);
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/_x000[dD]_\r?\n?/g, '\n');
}

function extractTextFromTagRuns(xml: string): string {
  const parts: string[] = [];
  const tRegex = /<t(?:\s+[^>]*)?>([\s\S]*?)<\/t>/g;
  let match: RegExpExecArray | null;
  while ((match = tRegex.exec(xml)) !== null) {
    parts.push(decodeXmlEntities(match[1] ?? ''));
  }
  return parts.join('');
}

function parseSharedStrings(xml: string | null): string[] {
  if (!xml) return [];
  const items: string[] = [];
  const siRegex = /<si(?:\s+[^>]*)?>([\s\S]*?)<\/si>/g;
  let match: RegExpExecArray | null;
  while ((match = siRegex.exec(xml)) !== null) {
    items.push(extractTextFromTagRuns(match[1] ?? ''));
  }
  return items;
}

function parseDateStyleIndices(stylesXml: string | null): Set<number> {
  const dateStyleIndexes = new Set<number>();
  if (!stylesXml) return dateStyleIndexes;

  // Custom date number formats declared in <numFmts>.
  const customDateFmtIds = new Set<number>();
  const numFmtRegex = /<numFmt\s+([^>]*?)\/?>/g;
  let fmtMatch: RegExpExecArray | null;
  while ((fmtMatch = numFmtRegex.exec(stylesXml)) !== null) {
    const attrs = fmtMatch[1] ?? '';
    const idMatch = /numFmtId="(\d+)"/.exec(attrs);
    const codeMatch = /formatCode="([^"]*)"/.exec(attrs);
    if (!idMatch || !codeMatch) continue;
    // Drops quoted words, escaped and spacing characters, and brackets such as [Red], [$-F800] or [$USD]. [h] is a time.
    const code = decodeXmlEntities(codeMatch[1] ?? '').replace(/"[^"]*"|[\\_*].|\[(?!h+\]|m+\]|s+\])[^\]]*\]/gi, '');
    if (/[ymdh]/i.test(code)) {
      customDateFmtIds.add(Number(idMatch[1]));
    }
  }

  // Standard built-in Excel date numFmtIds: 14-22, 45-47.
  const isDateNumFmt = (id: number) =>
    (id >= 14 && id <= 22) || (id >= 45 && id <= 47) || customDateFmtIds.has(id);

  const cellXfsMatch = /<cellXfs(?:\s+[^>]*)?>([\s\S]*?)<\/cellXfs>/.exec(stylesXml);
  if (!cellXfsMatch) return dateStyleIndexes;
  const xfRegex = /<xf\s+([^>]*?)(?:\/>|>[\s\S]*?<\/xf>)/g;
  let xfMatch: RegExpExecArray | null;
  let idx = 0;
  while ((xfMatch = xfRegex.exec(cellXfsMatch[1] ?? '')) !== null) {
    const numFmtMatch = /numFmtId="(\d+)"/.exec(xfMatch[1] ?? '');
    if (numFmtMatch && isDateNumFmt(Number(numFmtMatch[1]))) {
      dateStyleIndexes.add(idx);
    }
    idx += 1;
  }
  return dateStyleIndexes;
}

/** Days between Excel's two starting points. Older Mac files count from 1904. */
const DAYS_TO_1904 = 1462;
const countsFrom1904 = (workbookXml: string | null) => /<workbookPr\b[^>]*\bdate1904="(?:1|true)"/.test(workbookXml ?? '');

function excelSerialToIsoDate(serial: number): string {
  // Excel 1900 date system (accounts for the 1900 leap year bug: epoch 1899-12-30).
  const wholeDays = Math.floor(serial);
  if (!Number.isFinite(wholeDays) || wholeDays < 1 || wholeDays > 295_8465) return String(serial);
  const utcMs = Date.UTC(1899, 11, 30) + wholeDays * 86_400_000;
  const date = new Date(utcMs);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function colRefToIndex(ref: string): number {
  const letters = ref.replace(/[^A-Za-z]/g, '').toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i += 1) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

function resolveFirstSheetPath(entries: Map<string, ZipEntry>, workbookXml: string | null, relsXml: string | null): string {
  if (workbookXml && relsXml) {
    const firstSheetMatch = /<sheet\s+[^>]*r:id="([^"]+)"/.exec(workbookXml);
    if (firstSheetMatch) {
      const relId = firstSheetMatch[1];
      const relRegex = new RegExp(`<Relationship\\s+[^>]*Id="${relId}"[^>]*Target="([^"]+)"`, 'i');
      const relMatch = relRegex.exec(relsXml);
      if (relMatch?.[1]) {
        const target = relMatch[1].replace(/^\/+/, '');
        const candidate = target.startsWith('xl/') ? target : `xl/${target}`;
        if (entries.has(candidate)) return candidate;
      }
    }
  }
  if (entries.has('xl/worksheets/sheet1.xml')) return 'xl/worksheets/sheet1.xml';
  const fallback = [...entries.keys()].find(name => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name));
  if (!fallback) throw new Error('No worksheet found inside .xlsx file.');
  return fallback;
}

export async function readXlsxRows(buffer: ArrayBuffer): Promise<string[][]> {
  checkFileSize(buffer.byteLength);
  const bytes = new Uint8Array(buffer);
  const entries = parseZipDirectory(bytes);
  const budget: Budget = { left: MAX_UNPACKED_BYTES };

  const [sharedXml, stylesXml, workbookXml, relsXml] = await Promise.all([
    readZipText(bytes, entries, 'xl/sharedStrings.xml', budget),
    readZipText(bytes, entries, 'xl/styles.xml', budget),
    readZipText(bytes, entries, 'xl/workbook.xml', budget),
    readZipText(bytes, entries, 'xl/_rels/workbook.xml.rels', budget),
  ]);

  const sheetPath = resolveFirstSheetPath(entries, workbookXml, relsXml);
  const sheetXml = await readZipText(bytes, entries, sheetPath, budget);
  if (!sheetXml) throw new Error('Worksheet XML could not be read from .xlsx file.');

  const sharedStrings = parseSharedStrings(sharedXml);
  const dateStyles = parseDateStyleIndices(stylesXml);
  const extraDays = countsFrom1904(workbookXml) ? DAYS_TO_1904 : 0;

  const rows: string[][] = [];
  let filledRows = 0;
  const rowRegex = /<row(?:\s+[^>]*)?>([\s\S]*?)<\/row>/g;
  const cellRegex = /<c\s+([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowRegex.exec(sheetXml)) !== null) {
    const rowBody = rowMatch[1] ?? '';
    const cells: string[] = [];
    let nextColumn = 0;
    let cellMatch: RegExpExecArray | null;
    cellRegex.lastIndex = 0;

    while ((cellMatch = cellRegex.exec(rowBody)) !== null) {
      const attrs = cellMatch[1] ?? '';
      const body = cellMatch[2] ?? '';
      const refMatch = /\br="([A-Za-z]+\d+)"/.exec(attrs);
      const colIndex = refMatch ? colRefToIndex(refMatch[1] ?? 'A1') : nextColumn;
      nextColumn = colIndex + 1;
      const typeMatch = /\bt="([^"]+)"/.exec(attrs);
      const styleMatch = /\bs="(\d+)"/.exec(attrs);
      const cellType = typeMatch?.[1] ?? '';
      const styleIdx = styleMatch ? Number(styleMatch[1]) : -1;

      let value = '';
      if (cellType === 's') {
        const vMatch = /<v>([\s\S]*?)<\/v>/.exec(body);
        const idx = vMatch ? Number(vMatch[1]) : -1;
        value = sharedStrings[idx] ?? '';
      } else if (cellType === 'inlineStr') {
        value = extractTextFromTagRuns(body);
      } else if (cellType === 'b') {
        const vMatch = /<v>([\s\S]*?)<\/v>/.exec(body);
        value = vMatch?.[1]?.trim() === '1' ? 'TRUE' : 'FALSE';
      } else {
        const vMatch = /<v>([\s\S]*?)<\/v>/.exec(body);
        const raw = vMatch ? decodeXmlEntities(vMatch[1] ?? '') : '';
        if (raw && cellType !== 'str' && styleIdx >= 0 && dateStyles.has(styleIdx) && /^\d+(?:\.\d+)?$/.test(raw.trim())) {
          const serial = Number(raw.trim());
          // Under 1 is a time of day with no date.
          value = excelSerialToIsoDate(serial < 1 ? serial : serial + extraDays);
        } else {
          value = raw;
        }
      }

      // Excel keeps cells that have only formatting, out to column 16,384. They hold nothing, so they take no space here.
      if (!value) continue;
      if (colIndex >= MAX_COLUMNS) throw new Error(`This spreadsheet has data past column ${MAX_COLUMNS}. Delete the extra columns and try again.`);
      while (cells.length < colIndex) cells.push('');
      cells[colIndex] = value;
    }

    if (cells.length && (filledRows += 1) > MAX_FILLED_ROWS) throw new Error(TOO_BIG);
    rows.push(cells);
  }

  return rows;
}
