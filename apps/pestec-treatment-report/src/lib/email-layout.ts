import { mapLines, spotInWords } from './email-map';

/**
 * The shared look of every email: a navy department header, one panel with the main facts, then grouped details.
 * The same file lives in both apps; keep them in step.
 *
 * Zite cleans the HTML and adds the outer frame, font and text color. So layout is tables with inline styles, every
 * colored block sets its own background and text color, and buttons are `<a class="button">`, which Outlook needs.
 */

const NAVY = '#043578';
const PANEL = 'background-color:#e9f1fe;color:#001d4e;';
const LINE = '1px solid #d3dae4';
const TABLE = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"';
const DATA_TABLE = TABLE.replace(' role="presentation"', '');

export const escapeEmail = (value: unknown) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** HTML built here or in email-map. Anything else is escaped. */
export type Html = { html: string };
type Text = string | Html;
const render = (value: Text) => (typeof value === 'string' ? escapeEmail(value) : value.html);
const isEmpty = (value: Text) => !(typeof value === 'string' ? value : value.html).trim();

export const paragraph = (value: Text) => `<p style="margin:0 0 14px;font-size:16px;line-height:24px;">${render(value)}</p>`;

export const sectionTitle = (value: string) => `<h2 style="margin:28px 0 4px;font-size:18px;line-height:26px;font-weight:600;">${escapeEmail(value)}</h2>`;

/** Starts one location in an email that covers several. */
export const locationTitle = (value: string) => `<h2 style="margin:36px 0 0;padding:20px 0 0;border-top:3px solid #2a60af;font-size:22px;line-height:28px;font-weight:600;">${escapeEmail(value)}</h2>`;

/**
 * One label and one plain value per row, so people and programs can both read it. The label is a real header cell.
 * Rows with nothing in them are left out.
 */
export function factRows(rows: ReadonlyArray<readonly [string, Text]>): string {
  const filled = rows.filter(([, value]) => !isEmpty(value));
  if (!filled.length) return '';
  const cell = `padding:10px 0;border-bottom:${LINE};font-size:15px;line-height:22px;vertical-align:top;`;
  return `${DATA_TABLE}>${filled.map(([label, value]) => `<tr><th scope="row" align="left" width="36%" valign="top" style="${cell}padding-right:12px;font-weight:400;text-align:left;">${escapeEmail(label)}</th><td valign="top" style="${cell}">${render(value)}</td></tr>`).join('')}</table>`;
}

export type EmailPlace = {
  location?: string | null;
  crossStreet?: string | null;
  zipCode?: string | null;
  exactSpot?: string | null;
  latitude?: number | null;
  longitude?: number | null;
};

/** Where to go, said once: the corner, then the map link, the address and the coordinates. */
export function placeLines(place: EmailPlace): Html {
  const address = [place.location?.trim(), place.zipCode?.trim()].filter(Boolean).join(', ');
  const [link = '', ...rest] = mapLines(place.latitude, place.longitude).split('<br>');
  const lines = [
    place.exactSpot?.trim() ? escapeEmail(spotInWords(place.exactSpot)) : '',
    link.replace('<a ', '<a style="color:#1b519e;text-decoration:underline;" '),
    address ? `<span style="font-size:18px;line-height:26px;font-weight:600;">${escapeEmail(address)}</span>` : '',
    place.crossStreet?.trim() ? escapeEmail(`Near ${place.crossStreet.trim()}`) : '',
    ...rest,
  ];
  return { html: lines.filter(Boolean).join('<br>') };
}

/** The same place as rows, one fact in each, always with these labels in this order. */
export const placeFacts = (place: EmailPlace): Array<[string, Text]> => {
  const [link = '', ...rest] = mapLines(place.latitude, place.longitude).split('<br>');
  return [
    ['Address', place.location ?? ''],
    ['Cross street', place.crossStreet ?? ''],
    ['ZIP code', place.zipCode ?? ''],
    ['Where exactly', spotInWords(place.exactSpot)],
    ['Coordinates', { html: rest.join('') }],
    ['Map', { html: link }],
  ];
};

/** The one thing to notice first, on light blue. */
export function keyPanel({ label, headline, lines }: { label: string; headline: string; lines: ReadonlyArray<Text> }): string {
  const line = (value: Text) => `<p style="margin:12px 0 0;font-size:16px;line-height:24px;color:#001d4e;">${render(value)}</p>`;
  return `${TABLE} style="margin:20px 0;"><tr><td bgcolor="#e9f1fe" style="${PANEL}padding:18px 20px;border-left:4px solid #2a60af;">`
    + `<p style="margin:0;font-size:14px;line-height:20px;color:#001d4e;">${escapeEmail(label)}</p>`
    + `<p style="margin:2px 0 0;font-size:22px;line-height:28px;font-weight:600;color:#001d4e;">${escapeEmail(headline)}</p>`
    + `${lines.filter(value => !isEmpty(value)).map(line).join('')}</td></tr></table>`;
}

/** One place in a list, with what was found or done there. The first row stands out. */
export function itemCard({ title, note, rows }: { title: string; note?: string; rows: ReadonlyArray<readonly [string, Text]> }): string {
  return `${TABLE} style="margin:12px 0 0;"><tr><td style="padding:14px 16px 6px;border:${LINE};">`
    + `<p style="margin:0;font-size:16px;line-height:24px;font-weight:600;">${escapeEmail(title)}</p>`
    + `${note ? `<p style="margin:0;font-size:14px;line-height:20px;">${escapeEmail(note)}</p>` : ''}`
    + `${DATA_TABLE} style="margin:6px 0 0;">${rows.filter(([, value]) => !isEmpty(value)).map(([label, value], index) => `<tr><th scope="row" align="left" width="36%" valign="top" style="padding:0 12px 8px 0;font-size:15px;line-height:22px;vertical-align:top;font-weight:400;text-align:left;">${escapeEmail(label)}</th><td valign="top" style="padding:0 0 8px;font-size:15px;line-height:22px;vertical-align:top;${index ? '' : 'font-weight:600;'}">${render(value)}</td></tr>`).join('')}</table></td></tr></table>`;
}

/** Quiet is for a second button beside the main one. */
export const emailButton = (href: string, label: string, look: 'main' | 'quiet' = 'main') =>
  `<div style="text-align:left;padding:4px 0 12px;"><a class="button" href="${escapeEmail(href)}" style="${look === 'main' ? 'background-color:#2a60af;color:#ffffff;' : 'background-color:#e9f1fe;color:#001d4e;'}border-radius:4px;">${escapeEmail(label)}</a></div>`;

export const EMAIL_SIGNATURE = '<p style="margin:16px 0 0;font-size:16px;line-height:24px;">San Francisco Department of Public Health<br>Healthy Housing and Vector Control</p>';

/** The whole email. `preview` is the line an inbox shows beside the subject. `body` is HTML built with the helpers above. */
export function emailPage({ preview, title, body, note }: { preview: string; title: string; body: string; note?: string }): string {
  return `<div style="display:none;max-height:0;overflow:hidden;">${escapeEmail(preview)}</div>`
    + `${TABLE}><tr><td bgcolor="${NAVY}" style="background-color:${NAVY};color:#ffffff;padding:14px 20px;">`
    + '<p style="margin:0;font-size:16px;line-height:22px;font-weight:600;color:#ffffff;">San Francisco Department of Public Health</p>'
    + '<p style="margin:0;font-size:14px;line-height:20px;color:#ffffff;">Healthy Housing and Vector Control</p></td></tr></table>'
    + `<h1 style="margin:24px 0 14px;font-size:26px;line-height:32px;font-weight:600;">${escapeEmail(title)}</h1>${body}`
    + `${note ? `<p style="margin:20px 0 0;padding:12px 0 0;border-top:${LINE};font-size:14px;line-height:20px;">${escapeEmail(note)}</p>` : ''}`;
}
