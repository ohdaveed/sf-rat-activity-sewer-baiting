import { mapLines, spotInWords } from './email-map';

/**
 * The shared look of every email: a navy department header, one panel with the main facts, then grouped details, then a thank-you and the same privacy line.
 * The same file lives in both apps; keep them in step.
 *
 * Zite cleans the HTML and adds the outer frame, font and text color. So layout is tables with inline styles, every
 * colored block sets its own background and text color, and buttons are `<a class="button">`, which Outlook needs.
 */

const NAVY = '#043578';
const PANEL = 'background-color:#e9f1fe;color:#001d4e;';
const LINE = '1px solid #d3dae4';
/** A long web address in a note has to wrap. Without this it pushes the whole email sideways on a phone. */
const WRAP = 'word-break:break-word;';
const table = (style = '', kind: 'layout' | 'data' = 'layout') =>
  `<table${kind === 'layout' ? ' role="presentation"' : ''} width="100%" cellpadding="0" cellspacing="0" border="0" style="${WRAP}${kind === 'data' ? 'color:#202124;' : ''}${style}">`;
const LINK = 'color:#1b519e;text-decoration:underline;';
/** Mail apps give a bare link their own blue, so every link outside a button gets ours. */
export const withLinkColor = (html: string) => html.replace(/<a (?!style)/g, `<a style="${LINK}" `);

export const escapeEmail = (value: unknown) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** HTML built here or in email-map. Anything else is escaped. */
export type Html = { html: string };
type Text = string | Html;
const render = (value: Text) => (typeof value === 'string' ? escapeEmail(value) : value.html);
const isEmpty = (value: Text) => !(typeof value === 'string' ? value : value.html).trim();

export const paragraph = (value: Text) => `<p style="margin:0 0 14px;font-size:16px;line-height:24px;${WRAP}">${render(value)}</p>`;

/** Level 3 is for a section inside one location of a batch, under that location's own level 2 title. */
export const sectionTitle = (value: string, level: 2 | 3 = 2) => `<h${level} style="margin:28px 0 4px;font-size:18px;line-height:26px;font-weight:600;">${escapeEmail(value)}</h${level}>`;

/** Starts one location in an email that covers several. */
export const locationTitle = (value: string) => `<h2 style="margin:36px 0 0;padding:20px 0 0;border-top:3px solid #2a60af;font-size:22px;line-height:28px;font-weight:600;${WRAP}">${escapeEmail(value)}</h2>`;

type Rows = ReadonlyArray<readonly [string, Text]>;
/** The colon keeps the label apart from the value when the email is copied or read as plain text. */
const row = (label: string, value: Text, labelStyle: string, valueStyle: string, first: boolean) =>
  // The first row sets the column width. Rows repeat many times, and Gmail cuts off a long email, so they carry no extra styles.
  `<tr><th scope="row" align="left"${first ? ' width="36%"' : ''} valign="top" style="${labelStyle}font-weight:400;word-break:normal;">${escapeEmail(label)}: </th><td valign="top" style="${valueStyle}">${render(value)}</td></tr>`;
const CELL = 'font-size:16px;line-height:24px;';

/**
 * One label and one plain value per row, so people and programs can both read it. The label is a real header cell.
 * Rows with nothing in them are left out.
 */
export function factRows(rows: Rows): string {
  const filled = rows.filter(([, value]) => !isEmpty(value));
  if (!filled.length) return '';
  const cell = `padding:10px 0;border-bottom:${LINE};${CELL}`;
  return `${table('', 'data')}${filled.map(([label, value], index) => row(label, value, `${cell}padding-right:12px;`, cell, !index)).join('')}</table>`;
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
    withLinkColor(link),
    address ? `<span style="font-size:18px;line-height:26px;font-weight:600;">${escapeEmail(address)}</span>` : '',
    place.crossStreet?.trim() ? escapeEmail(`Near ${place.crossStreet.trim()}`) : '',
    ...rest,
  ];
  return { html: lines.filter(Boolean).join('<br>') };
}

/** The same place as rows, one fact in each, always with these labels in this order. */
export const placeFacts = (place: EmailPlace): Array<[string, Text]> => {
  // A row is often read alone, so its link says where it goes. The panel's link has the address beside it.
  const [link = '', ...rest] = mapLines(place.latitude, place.longitude).split('<br>');
  const named = place.location?.trim() ? link.replace('Open in Google Maps', () => `Open ${escapeEmail(place.location!.trim())} in Google Maps`) : link;
  return [
    ['Address', place.location ?? ''],
    ['Cross street', place.crossStreet ?? ''],
    ['ZIP code', place.zipCode ?? ''],
    ['Where exactly', spotInWords(place.exactSpot)],
    ['Coordinates', { html: rest.join('') }],
    ['Map', { html: withLinkColor(named) }],
  ];
};

/** The one thing to notice first, on light blue. */
export function keyPanel({ label, headline, lines }: { label: string; headline: string; lines: ReadonlyArray<Text> }): string {
  const line = (value: Text) => `<p style="margin:12px 0 0;font-size:16px;line-height:24px;color:#001d4e;">${render(value)}</p>`;
  return `${table('margin:20px 0;')}<tr><td bgcolor="#e9f1fe" style="${PANEL}padding:18px 20px;border-left:4px solid #2a60af;">`
    + `<p style="margin:0;font-size:14px;line-height:20px;color:#001d4e;">${escapeEmail(label)}</p>`
    + `<p style="margin:2px 0 0;font-size:22px;line-height:28px;font-weight:600;color:#001d4e;">${escapeEmail(headline)}</p>`
    + `${lines.filter(value => !isEmpty(value)).map(line).join('')}</td></tr></table>`;
}

/** One place in a list, with what was found or done there. The first row stands out. Its title sits one level under the section's. */
export function itemCard({ title, rows, level = 3 }: { title: string; rows: Rows; level?: 3 | 4 }): string {
  const cell = `padding:0 0 8px;${CELL}`;
  return `${table('margin:12px 0 0;')}<tr><td style="padding:14px 16px 6px;border:${LINE};">`
    + `<h${level} style="margin:0;font-size:16px;line-height:24px;font-weight:600;">${escapeEmail(title)}</h${level}>`
    + `${table('margin:6px 0 0;', 'data')}${rows.filter(([, value]) => !isEmpty(value)).map(([label, value], index) => row(label, value, `${cell}padding-right:12px;`, index ? cell : `${cell}font-weight:600;`, !index)).join('')}</table></td></tr></table>`;
}

/** Quiet is for a second button beside the main one. */
export const emailButton = (href: string, label: string, look: 'main' | 'quiet' = 'main') =>
  `<div style="text-align:left;padding:4px 0 12px;"><a class="button" href="${escapeEmail(href)}" style="${look === 'main' ? 'background-color:#2a60af;color:#ffffff;' : 'background-color:#e9f1fe;color:#001d4e;'}border-radius:4px;">${escapeEmail(label)}</a></div>`;

/** How every email ends. Emails to Pestec are signed. */
export const emailClosing = (thanks: string, signed: 'signed' | 'unsigned' = 'unsigned') => `<div style="height:20px;line-height:20px;">&nbsp;</div>${paragraph(thanks)}`
  + (signed === 'signed' ? '<p style="margin:16px 0 0;font-size:16px;line-height:24px;">San Francisco Department of Public Health<br>Healthy Housing and Vector Control</p>' : '');

export const PRIVACY_NOTE = 'This email does not include complaint details.';

/** The whole email. `preview` is the line an inbox shows beside the subject. `body` is HTML built with the helpers above. */
export function emailPage({ preview, title, body }: { preview: string; title: string; body: string }): string {
  return `<div style="display:none;max-height:0;overflow:hidden;">${escapeEmail(preview)}</div>`
    + `${table()}<tr><td bgcolor="${NAVY}" style="background-color:${NAVY};color:#ffffff;padding:14px 20px;">`
    + '<p style="margin:0;font-size:16px;line-height:22px;font-weight:600;color:#ffffff;">San Francisco Department of Public Health</p>'
    + '<p style="margin:0;font-size:14px;line-height:20px;color:#ffffff;">Healthy Housing and Vector Control</p></td></tr></table>'
    + `<h1 style="margin:24px 0 14px;font-size:24px;line-height:32px;font-weight:600;">${escapeEmail(title)}</h1>${body}`
    + `<p style="margin:20px 0 0;padding:12px 0 0;border-top:${LINE};font-size:14px;line-height:20px;">${PRIVACY_NOTE}</p>`;
}
