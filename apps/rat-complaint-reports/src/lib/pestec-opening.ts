type RequestedPlace = { treat: boolean; hasTable: boolean; pests: readonly string[]; signs: readonly string[] };

const RODENTS = ['Rats', 'Mice'];

/** Every sign staff can pick points to rodents, except "Other". A record with no pest and no sign counts as rodent activity, as it does in the activity table. */
function activityFound(places: readonly RequestedPlace[]) {
  const rodent = places.some(({ pests, signs }) => signs.some(sign => sign !== 'Other') || pests.length === 0 || pests.some(pest => RODENTS.includes(pest)));
  const other = places.some(({ pests }) => pests.some(pest => !RODENTS.includes(pest)));
  if (rodent && other) return 'Rodent and other pest activity';
  return other ? 'Pest activity' : 'Rodent activity';
}

/** The first sentence of a baiting request email: what was found, and what Pestec should do about it. */
export function pestecOpening(places: readonly RequestedPlace[]): string {
  const toTreat = places.filter(place => place.treat);
  if (!toTreat.length) return 'Rodent and pest activity observed during a field investigation.';
  const found = activityFound(places);
  // A source placed on the map has no activity table, so there is no Treat column to point to.
  return toTreat.some(place => !place.hasTable)
    ? `${found} was found nearby. Please treat the place described below.`
    : `${found} was found at the places below. Please apply pesticide at each burrow, catch basin or PG&E vault marked in the Treat column.`;
}
