/** Sub-page forms with their own sticky save bar hide the phone bottom nav; primary tabs (/log included) keep it. */
export const hidesBottomNav = (pathname: string): boolean =>
  pathname === '/complaints/new' || /^\/complaints\/[^/]+\/inspect\/?$/.test(pathname);

/**
 * How many leading header tabs fit on one row inside `availableWidth`.
 * Returns `itemWidths.length` when every tab fits without a More button (or before widths are measured).
 * Otherwise reserves `moreWidth` + `gap` for the More button and keeps at least one tab inline.
 */
export function fitNavItems(
  availableWidth: number,
  itemWidths: readonly number[],
  moreWidth: number,
  gap: number,
): number {
  const count = itemWidths.length;
  if (count === 0 || availableWidth <= 0) return count;
  const totalAll = itemWidths.reduce((sum, width) => sum + width, 0) + Math.max(0, count - 1) * gap;
  if (totalAll <= availableWidth) return count;

  let used = moreWidth;
  let fit = 0;
  for (let index = 0; index < count - 1; index += 1) {
    const next = used + gap + itemWidths[index];
    if (next > availableWidth) break;
    used = next;
    fit = index + 1;
  }
  return Math.max(1, fit);
}
