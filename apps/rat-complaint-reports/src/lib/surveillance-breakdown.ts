// Backfill the dashboard breakdown only when an explicit answer is missing.
// These are internal SQL fragments, built from the fixed dashboard labels.
export function legacyBreakdownFilter(
  label: string,
  fallbackLabel: string,
  missingSql: string,
  legacySql: string,
  explicitFilter: (label: string) => string,
): string {
  if (label === 'Not recorded') return `((${missingSql}) AND NOT (${legacySql}))`;
  if (label === fallbackLabel) return `((${explicitFilter(label)}) OR ((${missingSql}) AND (${legacySql})))`;
  return explicitFilter(label);
}
