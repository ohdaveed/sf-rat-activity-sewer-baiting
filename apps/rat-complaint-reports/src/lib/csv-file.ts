import { sfDayOf } from './pestec-timing';

/** "pestec-awaiting-2026-12-24.csv", with the day in San Francisco. */
export const csvFileName = (name: string, now = new Date()) => `${name}-${sfDayOf(now)}.csv`;

/** Excel reads accents correctly only when the file starts with this mark. */
export const withExcelMark = (csv: string) => (csv.startsWith('\uFEFF') ? csv : `\uFEFF${csv}`);

/** An uploaded CSV as text. Excel on Windows saves plain "CSV" files in Windows-1252, where accents and curly quotes aren't UTF-8. */
export function decodeCsv(bytes: ArrayBuffer | Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Downloads CSV text under a dated name. */
export const saveCsv = (name: string, csv: string) => saveFile(csvFileName(name), new Blob([withExcelMark(csv)], { type: 'text/csv;charset=utf-8' }));

export function saveFile(fileName: string, file: Blob) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
