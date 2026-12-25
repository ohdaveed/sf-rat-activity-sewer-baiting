import { sfDayOf } from './pestec-timing';

/** "pestec-awaiting-2026-12-24.csv", with the day in San Francisco. */
export const csvFileName = (name: string, now = new Date()) => `${name}-${sfDayOf(now)}.csv`;

/** Excel reads accents correctly only when the file starts with this mark. */
export const withExcelMark = (csv: string) => (csv.startsWith('\uFEFF') ? csv : `\uFEFF${csv}`);

/** Downloads CSV text under a dated name. */
export function saveCsv(name: string, csv: string) {
  const url = URL.createObjectURL(new Blob([withExcelMark(csv)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = csvFileName(name);
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
