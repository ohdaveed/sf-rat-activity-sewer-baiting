// Sorting for the work lists on Pestec results. The rows are already on the page, so nothing is loaded again.

export type TableSort = { header: string; direction: 'ascending' | 'descending' };

/** What pressing a column header does: newest or highest first, then the reverse, then back to the list's own order. */
export function nextSort(sort: TableSort | null, header: string): TableSort | null {
  if (sort?.header !== header) return { header, direction: 'descending' };
  return sort.direction === 'descending' ? { header, direction: 'ascending' } : null;
}

/** Sorts by a number or a YYYY-MM-DD date. Rows with neither stay last both ways, and ties keep their old order. */
export function sortRows<T>(rows: readonly T[], value: (row: T) => string | number, direction: TableSort['direction']): T[] {
  const sign = direction === 'ascending' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const [left, right] = [value(a), value(b)];
    if (left === right) return 0;
    if (left === '') return 1;
    if (right === '') return -1;
    return (left < right ? -1 : 1) * sign;
  });
}
