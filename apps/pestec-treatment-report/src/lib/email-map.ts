/** The map part of an email. The same file lives in both apps; keep them in step. */

const escapeText = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** "2800 24th St" is a street address. A corner such as "20th St and Valencia St" is not. */
export const streetAddress = (location: string | null | undefined) => {
  const text = location?.trim() ?? '';
  return /^\d+[A-Za-z]?\s/.test(text) ? text : '';
};

/** "Open in Google Maps", then the street address if there is one, then the coordinates. Empty without a pin. */
export function mapLines(latitude: number | null | undefined, longitude: number | null | undefined, location?: string | null): string {
  if (latitude == null || longitude == null) return '';
  const link = `<a href="https://www.google.com/maps/search/?api=1&amp;query=${latitude},${longitude}">Open in Google Maps</a>`;
  return [link, escapeText(streetAddress(location)), `${latitude}, ${longitude}`].filter(Boolean).join('<br>');
}
