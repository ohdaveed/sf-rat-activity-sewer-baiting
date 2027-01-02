/** The map part of an email. Both apps use this file. */

/** A Google Maps search for one pin, already escaped for an href. */
export const mapHref = (latitude: number, longitude: number) => `https://www.google.com/maps/search/?api=1&amp;query=${latitude},${longitude}`;

const CORNERS: Record<string, string> = { NW: 'northwest', NE: 'northeast', SW: 'southwest', SE: 'southeast' };

/** "NW corner, by the bus stop" becomes "Northwest corner, by the bus stop". */
export function spotInWords(spot: string | null | undefined): string {
  const text = (spot ?? '').trim().replace(/\b(NW|NE|SW|SE) corner\b/gi, (_, corner: string) => `${CORNERS[corner.toUpperCase()]} corner`);
  return text.charAt(0).toUpperCase() + text.slice(1);
}
