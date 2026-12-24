import { mapHref, spotInWords } from './email-map';

/**
 * The shared look of every email (HHVC email templates v2): a navy header with the title and one line on what to do,
 * an optional colored banner, a two-column grid of facts, cards for each place, then a footer with the privacy line.
 * The same file lives in both apps; keep them in step.
 *
 * Zite cleans the HTML and sends it with the plain layout. So layout is tables with inline styles, every colored
 * block sets its own background and text color, and buttons are `<a class="button">`, which Outlook needs.
 * On a phone the two columns stack, through the one `@media` rule in STYLE.
 */

/** The app's colors, from src/index.css. Mail apps can't read CSS variables, so the values are written out here. */
export const COLORS = {
  navy: '#043578',
  navyText: '#e9f1fe',
  blue: '#2a60af',
  link: '#1b519e',
  blueSoft: '#e9f1fe',
  blueText: '#001d4e',
  amberBorder: '#e0a81a',
  amberBg: '#f9e3a3',
  amberText: '#5c4200',
  label: '#4a5261',
  text: '#0b0c0c',
  border: '#d3dae4',
  cardBg: '#eef1f5',
  muted: '#4a5261',
} as const;
const C = COLORS;

/** A long web address in a note has to wrap. Without this it pushes the whole email sideways on a phone. */
const WRAP = 'word-break:break-word;';
const table = (style = '') => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="${WRAP}${style}">`;
const LINK = `color:${C.link};text-decoration:underline;`;
/** Mail apps give a bare link their own blue, so every link outside a button gets ours. */
export const withLinkColor = (html: string) => html.replace(/<a (?!style)/g, `<a style="${LINK}" `);

export const escapeEmail = (value: unknown) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** HTML built here or in email-map. Anything else is escaped. */
export type Html = { html: string };
export type Text = string | Html;
const render = (value: Text) => (typeof value === 'string' ? escapeEmail(value) : value.html);
const isEmpty = (value: Text) => !(typeof value === 'string' ? value : value.html).trim();
export const html = (value: string): Html => ({ html: value });
/** Bold, like every value in the grid. */
export const strong = (value: Text) => `<strong>${render(value)}</strong>`;
/** Smaller grey text under a value, such as an email address under a name. */
export const small = (value: Text) => `<span style="font-size:13px;line-height:18px;color:${C.muted};">${render(value)}</span>`;

/** The columns stack on a phone. Outlook on Windows ignores it and keeps two columns, which still read side by side. */
const STYLE = '<style type="text/css">@media only screen and (max-width:600px){'
  + '.hhvc-col{display:block!important;width:100%!important;padding-left:0!important;padding-right:0!important;}'
  + '.hhvc-pad{padding-left:16px!important;padding-right:16px!important;}}</style>';

export const paragraph = (value: Text) => `<p style="margin:0 0 14px;font-size:15px;line-height:22px;color:${C.text};${WRAP}">${render(value)}</p>`;

const PILLS = {
  neutral: `background-color:${C.cardBg};border:1px solid ${C.border};color:${C.text};`,
  high: 'background-color:#f5e9e5;border:1px solid #d9aea2;color:#9b3921;',
  info: `background-color:${C.blueSoft};border:1px solid #afccf7;color:${C.blueText};`,
};
export type PillTone = keyof typeof PILLS;
export const pill = (label: string, tone: PillTone = 'neutral') =>
  `<span style="display:inline-block;margin-top:6px;padding:2px 10px;border-radius:999px;font-size:12px;font-weight:600;line-height:18px;${PILLS[tone]}">${escapeEmail(label)}</span>`;
/** "High level" in red, anything else grey, because yellow only means someone has to act. Empty without a level. */
export function levelPill(level: string | null | undefined, word = 'level') {
  const value = level?.trim() ?? '';
  if (!value) return '';
  const tone: PillTone = /^high/i.test(value) ? 'high' : 'neutral';
  return pill(word ? `${value} ${word}` : value, tone);
}

/** The strip under the header. Amber is for a warning, such as a repeat catch basin. Blue is for the main facts. */
export function banner(content: Text, tone: 'amber' | 'blue' = 'blue') {
  if (isEmpty(content)) return '';
  const [bg, border, text] = tone === 'amber' ? [C.amberBg, C.amberBorder, C.amberText] : [C.blueSoft, C.blue, C.blueText];
  return `<tr><td class="hhvc-pad" bgcolor="${bg}" style="background-color:${bg};border-left:4px solid ${border};padding:12px 20px;font-size:14px;line-height:21px;color:${text};${WRAP}">${render(content)}</td></tr>`;
}

export type Cell = [string, Text];
const cell = ([label, value]: readonly [string, Text], side: 'left' | 'right') =>
  `<td class="hhvc-col" width="50%" valign="top" style="padding:0 ${side === 'left' ? '12px 16px 0' : '0 16px 12px'};">`
  + (label ? `<div style="font-size:13px;line-height:18px;color:${C.label};margin-bottom:3px;">${escapeEmail(label)}</div>`
    + `<div style="font-size:15px;line-height:22px;color:${C.text};">${render(value)}</div>` : '')
  + '</td>';

/**
 * Facts two to a row, each a label over its value. Cells with nothing in them are left out, and the rest close up.
 * A plain string value is shown in bold; pass HTML to style it yourself.
 */
export function infoGrid(cells: ReadonlyArray<readonly [string, Text]>): string {
  const filled = cells.filter(([, value]) => !isEmpty(value)).map(([label, value]): Cell => [label, typeof value === 'string' ? { html: strong(value) } : value]);
  if (!filled.length) return '';
  const rows: string[] = [];
  for (let index = 0; index < filled.length; index += 2) rows.push(`<tr>${cell(filled[index]!, 'left')}${cell(filled[index + 1] ?? ['', ''], 'right')}</tr>`);
  return `${table()}${rows.join('')}</table>`;
}

/** Small capitals over a rule. Card titles sit one level under it. */
export const sectionHeading = (value: string) =>
  `<h2 style="margin:6px 0 10px;padding-top:14px;border-top:1px solid ${C.border};font-size:13px;line-height:18px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:${C.label};">${escapeEmail(value)}</h2>`;

type Rows = ReadonlyArray<readonly [string, Text]>;
/** The colon keeps the label apart from the value when the email is copied or read as plain text. */
const line = ([label, value]: readonly [string, Text]) =>
  `<span style="color:${C.label};">${escapeEmail(label)}:</span> <strong>${render(value)}</strong>`;

/**
 * One place in a list, on grey with a navy edge: a small line on top, a title, then its facts in two columns.
 * Rows with nothing in them are left out. A row labelled '' is shown as it is, such as a map link.
 */
export function placeCard({ eyebrow = '', title, rows }: { eyebrow?: string; title: string; rows: Rows }): string {
  const filled = rows.filter(([, value]) => !isEmpty(value)).map(row => (row[0] ? line(row) : render(row[1])));
  const half = Math.ceil(filled.length / 2);
  const column = (items: string[], side: 'left' | 'right') =>
    `<td class="hhvc-col" width="50%" valign="top" style="font-size:14px;line-height:22px;color:${C.text};padding-${side === 'left' ? 'right' : 'left'}:8px;">${items.join('<br>')}</td>`;
  return `${table(`margin:4px 0 12px;background-color:${C.cardBg};border-left:3px solid ${C.navy};`)}<tr><td bgcolor="${C.cardBg}" style="padding:14px 16px;background-color:${C.cardBg};color:${C.text};">`
    + (eyebrow ? `<p style="margin:0 0 4px;font-size:12px;line-height:16px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:${C.label};">${escapeEmail(eyebrow)}</p>` : '')
    + `<h3 style="margin:0 0 8px;font-size:15px;line-height:22px;font-weight:700;color:${C.text};">${escapeEmail(title)}</h3>`
    + (filled.length ? `${table()}<tr>${column(filled.slice(0, half), 'left')}${column(filled.slice(half), 'right')}</tr></table>` : '')
    + '</td></tr></table>';
}

export type Button = { href: string; label: string; look?: 'main' | 'quiet' };
const buttonStyle = (look: Button['look']) => (look === 'quiet'
  ? `background-color:${C.blueSoft};color:${C.blueText};border-radius:6px;`
  : `background-color:${C.blue};color:#ffffff;border-radius:6px;`);
/** The main action first. Zite turns each into an Outlook-safe button; they sit side by side where there is room and wrap on a phone. */
export function emailButtons(buttons: readonly Button[]): string {
  if (!buttons.length) return '';
  const link = (button: Button) => `<a class="button" href="${escapeEmail(button.href)}" style="${buttonStyle(button.look)}">${escapeEmail(button.label)}</a>`;
  return `<div style="text-align:left;padding:0 0 10px;line-height:52px;">${buttons.map(link).join('&nbsp; ')}</div>`;
}
export const emailButton = (href: string, label: string, look: Button['look'] = 'main') => emailButtons([{ href, label, look }]);

/** Small grey words, such as how long the buttons work. */
export const fineNote = (value: Text) => `<p style="margin:2px 0 18px;font-size:13px;line-height:19px;color:${C.muted};">${render(value)}</p>`;

export type EmailPlace = {
  location?: string | null;
  crossStreet?: string | null;
  zipCode?: string | null;
  exactSpot?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  /** The signed map picture from emailMapImage, or null for none. */
  mapImage?: string | null;
};

const hasPin = (place: EmailPlace) => place.latitude != null && place.longitude != null;
/** "Open in Google Maps", or empty without a pin. */
export const mapLink = (place: EmailPlace, label = 'Open in Google Maps') =>
  (hasPin(place) ? `<a href="${mapHref(place.latitude!, place.longitude!)}" style="${LINK}">${escapeEmail(label)}</a>` : '');

/**
 * The map picture under the coordinates, linked to Google Maps, with the OpenStreetMap credit its tiles need.
 * Mail apps often hide pictures until asked, so the alt text says where the pin is and the coordinates stay as text.
 */
function mapPicture(place: EmailPlace, where: string) {
  if (!place.mapImage || !hasPin(place)) return '';
  const alt = `Map with a red dot on the pin${where ? ` at ${where}` : ''}`;
  return `<div style="padding:10px 0 0;"><a href="${mapHref(place.latitude!, place.longitude!)}" style="${LINK}">`
    + `<img src="${escapeEmail(place.mapImage)}" width="256" height="192" alt="${escapeEmail(alt)}" style="display:block;width:256px;max-width:100%;height:auto;border:1px solid ${C.border};border-radius:4px;"></a></div>`
    + `<div style="padding:4px 0 0;font-size:13px;line-height:18px;color:${C.muted};">Map &copy; <a href="https://www.openstreetmap.org/copyright" style="color:${C.muted};text-decoration:underline;">OpenStreetMap</a> contributors</div>`;
}

/** Where to go, said once: the address and corner in bold, the cross street, then the map link. */
export function placeCells(place: EmailPlace, label = 'Where (Location / Cross Streets)'): Cell[] {
  const where = [place.location?.trim(), spotInWords(place.exactSpot), place.zipCode?.trim()].filter(Boolean).join(', ');
  const lines = [
    where ? strong(where) : '',
    place.crossStreet?.trim() ? escapeEmail(`Near ${place.crossStreet.trim()}`) : '',
    mapLink(place),
  ].filter(Boolean);
  return [
    [label, { html: lines.join('<br>') }],
    ['GPS Coordinates', { html: hasPin(place) ? `Latitude: <strong>${place.latitude}</strong><br>Longitude: <strong>${place.longitude}</strong>${mapPicture(place, where)}` : '' }],
  ];
}

export const PRIVACY_NOTE = 'This email does not include complaint details.';

/**
 * The whole email. `preview` is the line an inbox shows beside the subject. `subtitle` says what to do, in the header.
 * `banner` comes from banner(). `body` is HTML built with the helpers above. `footer` lines come before the privacy line.
 */
export function emailPage({ preview, title, subtitle, banner: strip = '', body, footer = [] }: {
  preview: string; title: string; subtitle: Text; banner?: string; body: string; footer?: ReadonlyArray<Text>;
}): string {
  const foot = [...footer.filter(value => !isEmpty(value)).map(render), PRIVACY_NOTE];
  return STYLE
    + `<div style="display:none;max-height:0;overflow:hidden;">${escapeEmail(preview)}</div>`
    + `${table(`color:${C.text};`)}`
    + `<tr><td class="hhvc-pad" bgcolor="${C.navy}" style="background-color:${C.navy};color:#ffffff;padding:22px 24px 20px;">`
    + `<p style="margin:0;font-size:13px;line-height:18px;color:${C.navyText};">San Francisco Department of Public Health</p>`
    + `<p style="margin:0 0 10px;font-size:13px;line-height:18px;color:${C.navyText};">Healthy Housing and Vector Control</p>`
    + `<h1 style="margin:0;font-size:22px;line-height:29px;font-weight:700;color:#ffffff;${WRAP}">${escapeEmail(title)}</h1>`
    + (isEmpty(subtitle) ? '' : `<p style="margin:8px 0 0;font-size:14px;line-height:21px;color:${C.navyText};${WRAP}">${render(subtitle)}</p>`)
    + '</td></tr>'
    + strip
    + `<tr><td class="hhvc-pad" style="padding:22px 24px 8px;">${body}</td></tr>`
    + `<tr><td class="hhvc-pad" style="border-top:1px solid ${C.border};padding:14px 24px 18px;">`
    + foot.map(value => `<p style="margin:0 0 2px;font-size:13px;line-height:19px;color:${C.muted};">${value}</p>`).join('')
    + '</td></tr></table>';
}
