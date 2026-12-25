import { mapHref, spotInWords } from './email-map';

/**
 * The shared look of every email (HHVC email templates v2): a navy header with the title and one line on what to do,
 * an optional colored banner, a two-column grid of facts, cards for each place, then a footer with the privacy line.
 * The same file lives in both apps; keep them in step.
 *
 * Zite cleans the HTML and sends it with the plain layout, inside its own page: the `<head>`, the `<body>` and the
 * 640px frame are Zite's. So this file is the content only. Layout is tables with inline styles, every cell names its
 * font, every block sets its own background and text color, and buttons are `<a class="button">`, which Outlook needs.
 * The `@media` rules in STYLE stack the columns on a phone and swap in the DARK colors on a dark screen. A mail app
 * that drops them still shows the whole email, in the light colors and with the columns side by side.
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
  white: '#ffffff',
  highBg: '#f5e9e5',
  highBorder: '#d9aea2',
  highText: '#9b3921',
  infoBorder: '#afccf7',
} as const;
const C = COLORS;

/**
 * The same roles on a dark screen, for mail apps that read `prefers-color-scheme` (Apple Mail, and Outlook on a Mac and
 * on the web). Other apps keep the light colors or darken them their own way. The navy header and the buttons stay as they are.
 */
export const DARK = {
  page: '#0f1722',
  card: '#1b2533',
  border: '#37445a',
  text: '#eef2f7',
  muted: '#b6c0cf',
  link: '#9ec5ff',
  blueSoft: '#12305c',
  blueText: '#e9f1fe',
  edge: '#7fb0f5',
  amberBg: '#3d2f06',
  amberText: '#f9e3a3',
  highBg: '#40190f',
  highBorder: '#9a4b38',
  highText: '#ffb9a6',
} as const;
const D = DARK;

/** Mail apps drop web fonts, so this is the reader's own system font. Every cell names it, because Outlook on Windows does not always pass a font down into a table. */
export const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";

/** A long web address in a note has to wrap. Without this it pushes the whole email sideways on a phone. */
const WRAP = 'word-break:break-word;';
const table = (style = '', classes = '') => `<table role="presentation"${classes ? ` class="${classes}"` : ''} width="100%" cellpadding="0" cellspacing="0" border="0" style="${FONT}${WRAP}${style}">`;
const LINK = `color:${C.link};text-decoration:underline;`;
/** Mail apps give a bare link their own blue, so every link outside a button gets ours. */
export const withLinkColor = (html: string) => html.replace(/<a (?!style)/g, `<a class="hhvc-link" style="${LINK}" `);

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
export const small = (value: Text) => `<span class="hhvc-muted" style="font-size:13px;line-height:18px;color:${C.muted};">${render(value)}</span>`;

/**
 * The dark colors, by class. Each rule needs `!important` to beat the inline light color on the same element.
 * It comes after the phone rules, so a border the phone rules add is dark too.
 * Zite writes the light text color onto every `<strong>` when it sends, so bold text is told to follow its block.
 * `body` is Zite's page around the email, which would stay white.
 */
const DARK_RULES = '@media (prefers-color-scheme:dark){'
  + `body{background-color:${D.page}!important;}`
  + 'strong,b{color:inherit!important;}'
  + `.hhvc-bg{background-color:${D.page}!important;}`
  + `.hhvc-card{background-color:${D.card}!important;}`
  + `.hhvc-text{color:${D.text}!important;}`
  + `.hhvc-muted{color:${D.muted}!important;}`
  + `.hhvc-link{color:${D.link}!important;}`
  + `.hhvc-line{border-color:${D.border}!important;}`
  + `.hhvc-edge{border-left-color:${D.edge}!important;}`
  + `.hhvc-rule{border-bottom-color:${D.edge}!important;}`
  + `.hhvc-blue{background-color:${D.blueSoft}!important;color:${D.blueText}!important;border-color:${D.edge}!important;}`
  + `.hhvc-amber{background-color:${D.amberBg}!important;color:${D.amberText}!important;}`
  + `.hhvc-high{background-color:${D.highBg}!important;color:${D.highText}!important;border-color:${D.highBorder}!important;}}`;

/** The columns stack on a phone. Outlook on Windows ignores it and keeps two columns, which still read side by side. */
const STYLE = '<style type="text/css">@media only screen and (max-width:600px){'
  + '.hhvc-col{display:block!important;width:100%!important;padding-left:0!important;padding-right:0!important;}'
  + '.hhvc-pad{padding-left:16px!important;padding-right:16px!important;}'
  // A list of places: the column names go, and each row's cells stack with one line under the row.
  + '.hhvc-head{display:none!important;}'
  + '.hhvc-cell{display:block!important;width:auto!important;padding:2px 12px!important;border-bottom:0!important;}'
  + '.hhvc-first{padding-top:12px!important;}.hhvc-last{padding-bottom:12px!important;border-bottom:1px solid ' + C.border + '!important;}}'
  + DARK_RULES + '</style>';

export const paragraph = (value: Text) => `<p class="hhvc-text" style="margin:0 0 14px;font-size:15px;line-height:22px;color:${C.text};${WRAP}">${render(value)}</p>`;

const PILLS = {
  neutral: `background-color:${C.cardBg};border:1px solid ${C.border};color:${C.text};`,
  high: `background-color:${C.highBg};border:1px solid ${C.highBorder};color:${C.highText};`,
  info: `background-color:${C.blueSoft};border:1px solid ${C.infoBorder};color:${C.blueText};`,
};
const PILL_CLASSES = { neutral: 'hhvc-card hhvc-text hhvc-line', high: 'hhvc-high', info: 'hhvc-blue' };
export type PillTone = keyof typeof PILLS;
export const pill = (label: string, tone: PillTone = 'neutral') =>
  `<span class="${PILL_CLASSES[tone]}" style="display:inline-block;margin-top:6px;padding:2px 10px;border-radius:999px;font-size:12px;font-weight:600;line-height:18px;${PILLS[tone]}">${escapeEmail(label)}</span>`;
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
  return `<tr><td class="hhvc-pad ${tone === 'amber' ? 'hhvc-amber' : 'hhvc-blue'}" bgcolor="${bg}" style="${FONT}background-color:${bg};border-left:4px solid ${border};padding:12px 20px;font-size:14px;line-height:21px;color:${text};${WRAP}">${render(content)}</td></tr>`;
}

/**
 * The blue block under the header of an email that asks for something: what to do in large type, the details, then the
 * buttons. `after` goes under the buttons. An email uses this or the blue strip, not both.
 */
export function actionBlock({ headline, lines, buttons, after = '' }: { headline: string; lines: ReadonlyArray<Text>; buttons: readonly Button[]; after?: Text }) {
  const text = (value: Text) => (isEmpty(value) ? '' : `<p class="hhvc-blue" style="margin:0 0 12px;font-size:15px;line-height:22px;color:${C.blueText};${WRAP}">${render(value)}</p>`);
  return `<tr><td class="hhvc-pad hhvc-blue" bgcolor="${C.blueSoft}" style="${FONT}background-color:${C.blueSoft};padding:20px 24px 8px;color:${C.blueText};${WRAP}">`
    + (headline ? `<h2 class="hhvc-blue" style="margin:0 0 10px;font-size:20px;line-height:27px;font-weight:700;color:${C.blueText};">${escapeEmail(headline)}</h2>` : '')
    + `${lines.map(text).join('')}${emailButtons(buttons)}${text(after)}</td></tr>`;
}

export type Cell = [string, Text];
const cell = ([label, value]: readonly [string, Text], side: 'left' | 'right') =>
  `<td class="hhvc-col hhvc-text" width="50%" valign="top" style="${FONT}padding:0 ${side === 'left' ? '12px 16px 0' : '0 16px 12px'};">`
  + (label ? `<div class="hhvc-muted" style="font-size:13px;line-height:18px;color:${C.label};margin-bottom:3px;">${escapeEmail(label)}</div>`
    + `<div class="hhvc-text" style="font-size:15px;line-height:22px;color:${C.text};">${render(value)}</div>` : '')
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
  `<h2 class="hhvc-muted hhvc-line" style="margin:6px 0 10px;padding-top:14px;border-top:1px solid ${C.border};font-size:13px;line-height:18px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:${C.label};">${escapeEmail(value)}</h2>`;

/** A section heading in larger type, for an email with a few big sections. */
export const largeHeading = (value: string) =>
  `<h2 class="hhvc-text" style="margin:14px 0 12px;font-size:18px;line-height:24px;font-weight:700;color:${C.text};">${escapeEmail(value)}</h2>`;

export type PlaceRow = { title: string; lines?: ReadonlyArray<string>; found: string; severity: string; observed: ReadonlyArray<string>; map: Text };
/** A real table, not a layout one, so a screen reader can name each column. On a phone each row's cells stack. */
export function placeTable(heading: string, rows: ReadonlyArray<PlaceRow>): string {
  const base = `${FONT}text-align:left;vertical-align:top;border-bottom:1px solid ${C.border};${WRAP}`;
  const head = (label: string, width: string) =>
    `<th scope="col" class="hhvc-head hhvc-card hhvc-muted hhvc-line" width="${width}" bgcolor="${C.cardBg}" style="${base}padding:8px 10px;background-color:${C.cardBg};font-size:13px;line-height:18px;font-weight:700;color:${C.label};">${escapeEmail(label)}</th>`;
  const body = `${base}padding:12px 10px;font-size:14px;line-height:20px;color:${C.text};`;
  const lines = (values: ReadonlyArray<string>) => values.filter(value => value.trim()).map(escapeEmail).join('<br>');
  return `<table class="hhvc-line" width="100%" cellpadding="0" cellspacing="0" border="0" style="${FONT}border-collapse:separate;border:1px solid ${C.border};border-bottom:0;margin:0 0 14px;">`
    + `<thead><tr>${head(heading, '29%')}${head('What we found', '33%')}${head('Observed', '20%')}${head('Map', '18%')}</tr></thead><tbody>`
    + rows.map(row => `<tr><th scope="row" class="hhvc-cell hhvc-first hhvc-text hhvc-line" style="${body}font-weight:400;"><strong style="font-size:15px;">${escapeEmail(row.title)}</strong>${row.lines?.some(value => value.trim()) ? `<br>${lines(row.lines)}` : ''}</th>`
      + `<td class="hhvc-cell hhvc-text hhvc-line" style="${body}">${[escapeEmail(row.found), levelPill(row.severity, 'severity')].filter(Boolean).join('<br>')}</td>`
      + `<td class="hhvc-cell hhvc-text hhvc-line" style="${body}">${lines(row.observed)}</td>`
      + `<td class="hhvc-cell hhvc-last hhvc-text hhvc-line" style="${body}">${render(row.map)}</td></tr>`).join('')
    + '</tbody></table>';
}

type Rows = ReadonlyArray<readonly [string, Text]>;
/** The colon keeps the label apart from the value when the email is copied or read as plain text. */
const line = ([label, value]: readonly [string, Text]) =>
  `<span class="hhvc-muted" style="color:${C.label};">${escapeEmail(label)}:</span> <strong>${render(value)}</strong>`;

/**
 * One place in a list, on grey with a navy edge: a small line on top, a title, then its facts in two columns.
 * Rows with nothing in them are left out. A row labelled '' is shown as it is, such as a map link.
 */
export function placeCard({ eyebrow = '', title, rows }: { eyebrow?: string; title: string; rows: Rows }): string {
  const filled = rows.filter(([, value]) => !isEmpty(value)).map(row => (row[0] ? line(row) : render(row[1])));
  const half = Math.ceil(filled.length / 2);
  const column = (items: string[], side: 'left' | 'right') =>
    `<td class="hhvc-col hhvc-text" width="50%" valign="top" style="${FONT}font-size:14px;line-height:22px;color:${C.text};padding-${side === 'left' ? 'right' : 'left'}:8px;">${items.join('<br>')}</td>`;
  return `${table(`margin:4px 0 12px;background-color:${C.cardBg};border-left:3px solid ${C.navy};`, 'hhvc-card hhvc-edge')}<tr><td class="hhvc-card hhvc-text" bgcolor="${C.cardBg}" style="${FONT}padding:14px 16px;background-color:${C.cardBg};color:${C.text};">`
    + (eyebrow ? `<p class="hhvc-muted" style="margin:0 0 4px;font-size:12px;line-height:16px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:${C.label};">${escapeEmail(eyebrow)}</p>` : '')
    + `<h3 class="hhvc-text" style="margin:0 0 8px;font-size:15px;line-height:22px;font-weight:700;color:${C.text};">${escapeEmail(title)}</h3>`
    + (filled.length ? `${table()}<tr>${column(filled.slice(0, half), 'left')}${column(filled.slice(half), 'right')}</tr></table>` : '')
    + '</td></tr></table>';
}

export type Button = { href: string; label: string; look?: 'main' | 'quiet' | 'outline' };
const buttonStyle = (look: Button['look']) => (look === 'quiet'
  ? `background-color:${C.blueSoft};color:${C.blueText};border-radius:6px;`
  : look === 'outline'
    ? `background-color:#ffffff;color:${C.blueText};border:1px solid ${C.blue};border-radius:6px;`
    : `background-color:${C.blue};color:#ffffff;border-radius:6px;`);
/** The main action first. Zite turns each into an Outlook-safe button; they sit side by side where there is room and wrap on a phone. */
export function emailButtons(buttons: readonly Button[]): string {
  if (!buttons.length) return '';
  const link = (button: Button) => `<a class="button" href="${escapeEmail(button.href)}" style="${buttonStyle(button.look)}">${escapeEmail(button.label)}</a>`;
  return `<div style="text-align:left;padding:0 0 10px;line-height:52px;">${buttons.map(link).join('&nbsp; ')}</div>`;
}
export const emailButton = (href: string, label: string, look: Button['look'] = 'main') => emailButtons([{ href, label, look }]);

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
export const mapLink = (place: EmailPlace, label = 'Open in Google Maps', spoken = '') =>
  (hasPin(place) ? `<a href="${mapHref(place.latitude!, place.longitude!)}"${spoken ? ` aria-label="${escapeEmail(spoken)}"` : ''} class="hhvc-link" style="${LINK}">${escapeEmail(label)}</a>` : '');

/**
 * The map picture under the coordinates, linked to Google Maps, with the OpenStreetMap credit its tiles need.
 * Mail apps often hide pictures until asked, so the alt text says where the pin is and the coordinates stay as text.
 */
function mapPicture(place: EmailPlace, where: string) {
  if (!place.mapImage || !hasPin(place)) return '';
  const alt = `Map with a red dot on the pin${where ? ` at ${where}` : ''}`;
  return `<div style="padding:10px 0 0;"><a href="${mapHref(place.latitude!, place.longitude!)}" class="hhvc-link" style="${LINK}">`
    + `<img src="${escapeEmail(place.mapImage)}" width="256" height="192" alt="${escapeEmail(alt)}" class="hhvc-line" style="display:block;width:256px;max-width:100%;height:auto;border:1px solid ${C.border};border-radius:4px;"></a></div>`
    + `<div class="hhvc-muted" style="padding:4px 0 0;font-size:13px;line-height:18px;color:${C.muted};">Map &copy; <a href="https://www.openstreetmap.org/copyright" class="hhvc-muted" style="color:${C.muted};text-decoration:underline;">OpenStreetMap</a> contributors</div>`;
}

/** The place on its own: the map picture on the left when there is one, then the address, coordinates and map link. On a phone they stack. */
export function placeBlock(place: EmailPlace): string {
  const where = [place.location?.trim(), spotInWords(place.exactSpot), place.zipCode?.trim()].filter(Boolean).join(', ');
  const parts = [
    [where ? strong(where) : '', place.crossStreet?.trim() ? escapeEmail(`Near ${place.crossStreet.trim()}`) : ''].filter(Boolean).join('<br>'),
    hasPin(place) ? `${small('GPS coordinates')}<br>Latitude: <strong>${place.latitude}</strong><br>Longitude: <strong>${place.longitude}</strong>` : '',
    mapLink(place),
  ].filter(Boolean);
  if (!parts.length) return '';
  const facts = parts.map(part => `<p class="hhvc-text" style="margin:0 0 12px;font-size:15px;line-height:22px;color:${C.text};">${part}</p>`).join('');
  const picture = mapPicture(place, where);
  return `${table('margin:0 0 6px;')}<tr>${picture ? `<td class="hhvc-col hhvc-text" width="276" valign="top" style="${FONT}padding:0 20px 12px 0;">${picture}</td>` : ''}<td class="hhvc-col hhvc-text" valign="top" style="${FONT}">${facts}</td></tr></table>`;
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

/** A US phone number that phones can tap to call. */
export const emailPhone = (number: string) => `<a href="tel:+1${number.replace(/\D/g, '')}" class="hhvc-link" style="${LINK}white-space:nowrap;">${escapeEmail(number)}</a>`;

/** A web link with its own short words. */
export const emailLink = (href: string, label: string) => `<a href="${escapeEmail(href)}" class="hhvc-link" style="${LINK}white-space:nowrap;">${escapeEmail(label)}</a>`;

export const PRIVACY_NOTE = 'This email does not include complaint details.';

/**
 * The whole email. `preview` is the line an inbox shows beside the subject. `subtitle` says what to do, in the header.
 * `place` is the address in bold under a larger title, for an email that asks for work there; its footer is grey.
 * `banner` comes from banner() or actionBlock(). `body` is HTML built with the helpers above. `footer` lines come before the privacy line.
 */
export function emailPage({ preview, title, place, subtitle, banner: strip = '', body, footer = [] }: {
  preview: string; title: string; place?: string; subtitle: Text; banner?: string; body: string; footer?: ReadonlyArray<Text>;
}): string {
  const foot = [...footer.filter(value => !isEmpty(value)).map(render), PRIVACY_NOTE];
  // The footer of an email that asks for work is grey. Every part sets its own background, so no text sits on a color the mail app chose.
  const ground = place === undefined ? C.white : C.cardBg;
  return STYLE
    + `<div style="display:none;max-height:0;overflow:hidden;">${escapeEmail(preview)}</div>`
    + `${table(`background-color:${C.white};color:${C.text};`, 'hhvc-bg hhvc-text')}`
    + `<tr><td class="hhvc-pad" bgcolor="${C.navy}" style="${FONT}background-color:${C.navy};color:#ffffff;padding:22px 24px 20px;">`
    + `<p style="margin:0;font-size:13px;line-height:18px;color:${C.navyText};">San Francisco Department of Public Health</p>`
    + `<p style="margin:0 0 10px;font-size:13px;line-height:18px;color:${C.navyText};">Healthy Housing and Vector Control</p>`
    + `<h1 style="margin:0;font-size:${place === undefined ? '22px;line-height:29px' : '26px;line-height:32px'};font-weight:700;color:#ffffff;${WRAP}">${escapeEmail(title)}</h1>`
    + (place ? `<p style="margin:8px 0 0;font-size:18px;line-height:25px;font-weight:700;color:#ffffff;${WRAP}">${escapeEmail(place)}</p>` : '')
    + (isEmpty(subtitle) ? '' : `<p style="margin:8px 0 0;font-size:14px;line-height:21px;color:${C.navyText};${WRAP}">${render(subtitle)}</p>`)
    + '</td></tr>'
    + strip
    + `<tr><td class="hhvc-pad hhvc-bg hhvc-text" bgcolor="${C.white}" style="${FONT}background-color:${C.white};color:${C.text};padding:22px 24px 8px;">${body}</td></tr>`
    + `<tr><td class="hhvc-pad hhvc-line ${place === undefined ? 'hhvc-bg' : 'hhvc-card'}" bgcolor="${ground}" style="${FONT}background-color:${ground};color:${C.muted};border-top:1px solid ${C.border};padding:14px 24px 18px;">`
    + foot.map(value => `<p class="hhvc-muted" style="margin:0 0 2px;font-size:13px;line-height:19px;color:${C.muted};">${value}</p>`).join('')
    + '</td></tr></table>';
}
