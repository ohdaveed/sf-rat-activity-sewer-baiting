const OTHER_PEST_TAGS = ['catch basin: mosquito larvae observed', 'catch basin: cockroaches observed'];

/** Pestec treats rats and mice. The same rule as the staff app: any sign counts, and so does a report with nothing recorded. */
export function isRatActivity(area: { pestsObserved?: readonly string[] | null; signsObserved?: readonly string[] | null; otherActivity?: string | null }) {
  const pests = area.pestsObserved ?? [];
  if (area.signsObserved?.length || pests.includes('Rats') || pests.includes('Mice')) return true;
  const tagged = (area.otherActivity ?? '').split(/\r?\n/).some(line => OTHER_PEST_TAGS.includes(line.trim().toLowerCase()));
  return !pests.length && !tagged;
}
