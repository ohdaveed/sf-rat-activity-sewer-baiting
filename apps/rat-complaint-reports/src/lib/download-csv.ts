/** Spreadsheet-safe CSV: quotes every cell and defuses cells that start like a formula (people typed some of this text). */
export function downloadCsv<T>(name: string, columns: ReadonlyArray<{ header: string; csv: (row: T) => string | number }>, rows: readonly T[]) {
  const cell = (value: string | number) => {
    let text = String(value ?? '');
    // A negative number, such as a longitude, is not a formula.
    if (typeof value !== 'number' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  const lines = [columns.map(column => cell(column.header)).join(','), ...rows.map(row => columns.map(column => cell(column.csv(row))).join(','))];
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${name}-${new Date().toISOString().slice(0, 10)}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}
