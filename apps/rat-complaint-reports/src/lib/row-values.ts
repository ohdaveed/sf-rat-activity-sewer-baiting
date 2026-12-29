/** Reads values out of raw database rows, where a list or a number can arrive as text. */

export const text = (value: unknown) =>
  value === null || value === undefined ? '' : value instanceof Date ? value.toISOString() : String(value);

export const maybeNum = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

/** Text that isn't a JSON list is one item. */
export const stringList = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.map(item => String(item)).filter(Boolean);
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.map(item => String(item)).filter(Boolean);
      // A plain value such as "5" or "true" also parses as JSON, and is still one item.
      return typeof parsed === 'string' ? [parsed.trim()].filter(Boolean) : [value.trim()];
    } catch {
      return [value.trim()];
    }
  }
  return [];
};

/** A list of rows built by the database, which can arrive as text. */
export const jsonList = (value: unknown): Array<Record<string, unknown>> => (typeof value === 'string' ? JSON.parse(value) : value) ?? [];
