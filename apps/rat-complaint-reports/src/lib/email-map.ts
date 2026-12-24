/** The map part of an email. The same file lives in both apps; keep them in step. */

const escapeText = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** "2800 24th St" is a street address. A corner such as "20th St and Valencia St" is not. */
export const streetAddress = (location: string | null | undefined) => {
  const text = location?.trim() ?? '';
  return /^\d+[A-Za-z]?\s/.test(text) ? text : '';
};

/** A Google Maps search for one pin, already escaped for an href. */
export const mapHref = (latitude: number, longitude: number) => `https://www.google.com/maps/search/?api=1&amp;query=${latitude},${longitude}`;

/** "Open in Google Maps", then the street address if there is one, then the coordinates. Empty without a pin. */
export function mapLines(latitude: number | null | undefined, longitude: number | null | undefined, location?: string | null): string {
  if (latitude == null || longitude == null) return '';
  const link = `<a href="${mapHref(latitude, longitude)}">Open in Google Maps</a>`;
  return [link, escapeText(streetAddress(location)), `${latitude}, ${longitude}`].filter(Boolean).join('<br>');
}

const CORNERS: Record<string, string> = { NW: 'northwest', NE: 'northeast', SW: 'southwest', SE: 'southeast' };

/** "NW corner, by the bus stop" becomes "Northwest corner, by the bus stop". */
export function spotInWords(spot: string | null | undefined): string {
  const text = (spot ?? '').trim().replace(/\b(NW|NE|SW|SE) corner\b/gi, (_, corner: string) => `${CORNERS[corner.toUpperCase()]} corner`);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** For a sentence: "a catch basin at the northwest corner near 100 Test St". With no corner recorded it says "a catch basin near 100 Test St". */
export function basinPlace(spot: string | null | undefined, location: string): string {
  const corners = [...new Set(spotInWords(spot).toLowerCase().match(/\b(?:northwest|northeast|southwest|southeast) corner\b|\b(?:north|south|east|west) side\b/g) ?? [])];
  if (!corners.length) return location.trim() ? `a catch basin near ${location}` : 'a catch basin';
  const where = corners.map(corner => `the ${corner}`).join(corners.length > 2 ? ', ' : ' and ');
  return `${corners.length > 1 ? 'catch basins' : 'a catch basin'} at ${where} ${/ (?:and|&) /i.test(location) ? 'of' : 'near'} ${location}`;
}
