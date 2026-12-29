import { PESTEC_APP_URL } from './app-id';
import { mapHref, spotInWords } from './email-map';

/**
 * The shared look of every email (HHVC email templates v2): a navy header with the title and one line on what to do,
 * an optional colored banner, a two-column grid of facts, cards for each place, then a footer with the privacy line.
 * The two emails Pestec gets (design of Dec 25, 2026) add the city seal, buttons in the middle, a wide map, facts in
 * one column and small pictures of the photos. Both apps use this file.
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
/**
 * The city seal in the header of the emails Pestec gets, light grey on clear. The Pestec app serves it from its
 * `public` folder, because that app is the one open to people who are not signed in, and mail apps load pictures that way.
 */
export const EMAIL_SEAL_URL = `${PESTEC_APP_URL}/email-seal.png`;
/** The widest a picture can be: Zite's 640px column less the 24px on each side. */
const BODY_WIDTH = 592;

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
  + `.hhvc-ghost{background-color:${D.card}!important;color:${D.blueText}!important;border-color:${D.edge}!important;}`
  + `.hhvc-amber{background-color:${D.amberBg}!important;color:${D.amberText}!important;}`
  + `.hhvc-high{background-color:${D.highBg}!important;color:${D.highText}!important;border-color:${D.highBorder}!important;}}`;

/** The columns stack on a phone. Outlook on Windows ignores it and keeps two columns, which still read side by side. */
const STYLE = '<style type="text/css">@media only screen and (max-width:600px){'
  + '.hhvc-col{display:block!important;width:100%!important;padding-left:0!important;padding-right:0!important;}'
  + '.hhvc-pad{padding-left:16px!important;padding-right:16px!important;}'
  // A card for one place: its four parts stack, each under its own small label.
  + '.hhvc-cell{display:block!important;width:auto!important;padding:0 14px 12px!important;}'
  + '.hhvc-first{padding-top:14px!important;}'
  // The seal sits over the header text, small. The photos go one under the other, as wide as the email.
  + '.hhvc-seal{display:block!important;width:100%!important;padding:0 0 10px!important;}.hhvc-seal img{width:48px!important;height:48px!important;}'
  + '.hhvc-photo{display:block!important;width:100%!important;padding:0 0 14px!important;}.hhvc-photo img{max-width:100%!important;}}'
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
 * buttons. `after` goes under the buttons. `centered` puts the buttons in the middle, one under the other.
 * An email uses this or the blue strip, not both.
 */
export function actionBlock({ headline, lines, buttons, after = '', centered = false }: { headline: string; lines: ReadonlyArray<Text>; buttons: readonly Button[]; after?: Text; centered?: boolean }) {
  const text = (value: Text) => (isEmpty(value) ? '' : `<p class="hhvc-blue" style="margin:0 0 12px;font-size:15px;line-height:22px;color:${C.blueText};${WRAP}">${render(value)}</p>`);
  return `<tr><td class="hhvc-pad hhvc-blue" bgcolor="${C.blueSoft}" style="${FONT}background-color:${C.blueSoft};padding:20px 24px 8px;color:${C.blueText};${WRAP}">`
    + (headline ? `<h2 class="hhvc-blue" style="margin:0 0 10px;font-size:20px;line-height:27px;font-weight:700;color:${C.blueText};">${escapeEmail(headline)}</h2>` : '')
    + `${lines.map(text).join('')}${centered ? centeredButtons(buttons) : emailButtons(buttons)}${text(after)}</td></tr>`;
}

export type Cell = [string, Text];
const cell = ([label, value]: readonly [string, Text], side: 'left' | 'right') =>
  `<td class="hhvc-col hhvc-text" width="50%" valign="top" style="${FONT}padding:0 ${side === 'left' ? '12px 16px 0' : '0 16px 12px'};${WRAP}">`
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

/** Fits half the email in two lines or fewer. Each line of an HTML value is measured on its own, without its tags. */
const isShort = (value: Text) => render(value).split(/<br\s*\/?>/).every(part => part.replace(/<[^>]+>/g, '').length <= 60);

/**
 * The facts in the emails Pestec gets, in order: two short ones share a row, and a long one gets the whole row.
 * On a phone they stack, left then right.
 */
export function factList(cells: ReadonlyArray<readonly [string, Text]>): string {
  const filled = cells.filter(([, value]) => !isEmpty(value)).map(([label, value]): Cell => [label, typeof value === 'string' ? { html: strong(value) } : value]);
  if (!filled.length) return '';
  const rows: string[] = [];
  for (let index = 0; index < filled.length; index += 1) {
    const [label, value] = filled[index]!;
    const next = filled[index + 1];
    if (next && isShort(value) && isShort(next[1])) {
      rows.push(`<tr>${cell([label, value], 'left')}${cell(next, 'right')}</tr>`);
      index += 1;
    } else {
      rows.push(`<tr><td class="hhvc-text" colspan="2" valign="top" style="${FONT}padding:0 0 16px;font-size:15px;line-height:22px;color:${C.text};${WRAP}">`
        + `<div class="hhvc-muted" style="font-size:13px;line-height:18px;color:${C.label};margin-bottom:3px;">${escapeEmail(label)}</div>${render(value)}</td></tr>`);
    }
  }
  return `${table()}${rows.join('')}</table>`;
}

/** Small capitals over a rule. Card titles sit one level under it. */
export const sectionHeading = (value: string) =>
  `<h2 class="hhvc-muted hhvc-line" style="margin:6px 0 10px;padding-top:14px;border-top:1px solid ${C.border};font-size:13px;line-height:18px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:${C.label};">${escapeEmail(value)}</h2>`;

/** A section heading over a thin rule, for the emails Pestec gets. `rule` is false for the first one in the email. */
export const ruledHeading = (value: string, rule = true) =>
  `<h2 class="hhvc-text hhvc-line" style="margin:${rule ? `22px 0 14px;padding-top:20px;border-top:1px solid ${C.border}` : '4px 0 14px'};font-size:20px;line-height:27px;font-weight:700;color:${C.text};">${escapeEmail(value)}</h2>`;

/** A grey box for a note that is not a fact, such as what to do after the visit. */
export const noteBox = (value: Text) => (isEmpty(value) ? '' : `${table('margin:8px 0 14px;')}<tr><td class="hhvc-card hhvc-text" bgcolor="${C.cardBg}" style="${FONT}background-color:${C.cardBg};border-radius:8px;padding:16px 20px;font-size:14px;line-height:22px;color:${C.text};${WRAP}">${render(value)}</td></tr></table>`);

export type PlaceRow = { title: string; lines?: ReadonlyArray<string>; found: string; severity: string; observed: ReadonlyArray<string>; map: Text };
/**
 * One outlined card for each place. Its four parts sit side by side, each under a small label, and stack on a phone.
 * The label is in every card, so the email reads the same with the columns stacked or with styles turned off.
 */
export function placeCards(heading: string, rows: ReadonlyArray<PlaceRow>): string {
  const lines = (values: ReadonlyArray<string>) => values.filter(value => value.trim()).map(escapeEmail).join('<br>');
  const part = (label: string, width: string, content: string, first = false) =>
    `<td class="hhvc-cell${first ? ' hhvc-first' : ''} hhvc-text" width="${width}" style="${FONT}text-align:left;vertical-align:top;padding:14px 12px;font-size:15px;line-height:22px;color:${C.text};${WRAP}">`
    + `<div class="hhvc-muted" style="font-size:13px;line-height:18px;color:${C.label};margin-bottom:4px;">${escapeEmail(label)}</div>${content}</td>`;
  return rows.map(row => `<table role="presentation" class="hhvc-line" width="100%" cellpadding="0" cellspacing="0" border="0" style="${FONT}border-collapse:separate;border:1px solid ${C.border};border-radius:8px;margin:0 0 12px;"><tr>`
    + part(heading, '30%', `<strong>${escapeEmail(row.title)}</strong>${row.lines?.some(value => value.trim()) ? `<br>${lines(row.lines)}` : ''}`, true)
    + part('What we found', '30%', [escapeEmail(row.found), levelPill(row.severity, 'severity')].filter(Boolean).join('<br>'))
    + part('Observed', '22%', lines(row.observed))
    + part('Map', '18%', `<span style="white-space:nowrap;">${render(row.map)}</span>`)
    + '</tr></table>').join('');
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

/**
 * Buttons in the middle, one under the other: the main one filled, the rest outlined. These are built by hand, because
 * Zite turns `<a class="button">` into a full-width button on the left and drops its outline. Outlook on Windows
 * ignores padding on a link, so `mso-padding-alt` gives the cell the same padding there.
 */
export function centeredButtons(buttons: readonly Button[]): string {
  const one = ({ href, label, look = 'main' }: Button) => {
    const main = look === 'main';
    const [ground, ink] = main ? [C.blue, '#ffffff'] : ['#ffffff', C.link];
    return `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="${FONT}margin:0 auto 12px;"><tr>`
      + `<td align="center"${main ? '' : ' class="hhvc-ghost"'} bgcolor="${ground}" style="${FONT}background-color:${ground};border:2px solid ${C.blue};border-radius:6px;mso-padding-alt:11px 28px;">`
      + `<a href="${escapeEmail(href)}"${main ? '' : ' class="hhvc-ghost"'} style="display:block;min-width:190px;padding:11px 28px;font-size:16px;line-height:24px;font-weight:700;color:${ink};text-decoration:none;text-align:center;">${escapeEmail(label)}</a></td></tr></table>`;
  };
  return buttons.length ? `<div style="padding:6px 0 4px;">${buttons.map(one).join('')}</div>` : '';
}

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
function mapPicture(place: EmailPlace, where: string, wide = false) {
  if (!place.mapImage || !hasPin(place)) return '';
  const alt = `Map with a red dot on the pin${where ? ` at ${where}` : ''}`;
  // The Pestec app draws the wide picture when the signed address ends in `size=wide`.
  const [src, size] = wide
    ? [`${place.mapImage}&size=wide`, `width="${BODY_WIDTH}" alt="${escapeEmail(alt)}" class="hhvc-line" style="display:block;width:100%;max-width:${BODY_WIDTH}px;height:auto;border:1px solid ${C.border};border-radius:8px;"`]
    : [place.mapImage, `width="256" height="192" alt="${escapeEmail(alt)}" class="hhvc-line" style="display:block;width:256px;max-width:100%;height:auto;border:1px solid ${C.border};border-radius:4px;"`];
  return `<div style="padding:${wide ? '0' : '10px 0 0'};"><a href="${mapHref(place.latitude!, place.longitude!)}" class="hhvc-link" style="${LINK}">`
    + `<img src="${escapeEmail(src)}" ${size}></a></div>`
    + `<div class="hhvc-muted" style="padding:4px 0 0;font-size:13px;line-height:18px;color:${C.muted};">Map &copy; <a href="https://www.openstreetmap.org/copyright" class="hhvc-muted" style="color:${C.muted};text-decoration:underline;">OpenStreetMap</a> contributors</div>`;
}

const whereOf = (place: EmailPlace) => [place.location?.trim(), spotInWords(place.exactSpot), place.zipCode?.trim()].filter(Boolean).join(', ');
/** The map picture across the whole email, with its credit, or empty without a picture or a pin. */
export const wideMap = (place: EmailPlace) => {
  const picture = mapPicture(place, whereOf(place), true);
  return picture && `<div style="padding:0 0 14px;">${picture}</div>`;
};

/**
 * The place on its own: the map picture on the left when there is one, then the address, coordinates and map link.
 * On a phone they stack. `wide` puts the picture across the top at every size.
 */
export function placeBlock(place: EmailPlace, wide = false): string {
  const where = whereOf(place);
  const parts = [
    [where ? strong(where) : '', place.crossStreet?.trim() ? escapeEmail(`Near ${place.crossStreet.trim()}`) : ''].filter(Boolean).join('<br>'),
    hasPin(place) ? `${small('GPS coordinates')}<br>Latitude: <strong>${place.latitude}</strong><br>Longitude: <strong>${place.longitude}</strong>` : '',
    mapLink(place),
  ].filter(Boolean);
  if (!parts.length) return '';
  const facts = parts.map(part => `<p class="hhvc-text" style="margin:0 0 12px;font-size:15px;line-height:22px;color:${C.text};">${part}</p>`).join('');
  if (wide) return wideMap(place) + facts;
  const picture = mapPicture(place, where);
  return `${table('margin:0 0 6px;')}<tr>${picture ? `<td class="hhvc-col hhvc-text" width="276" valign="top" style="${FONT}padding:0 20px 12px 0;">${picture}</td>` : ''}<td class="hhvc-col hhvc-text" valign="top" style="${FONT}">${facts}</td></tr></table>`;
}

/** Where to go, said once: the address and corner in bold, the cross street, then the map link. `picture` is false when the email shows a wide map instead. */
export function placeCells(place: EmailPlace, label = 'Where (Location / Cross Streets)', picture = true): Cell[] {
  const where = whereOf(place);
  const lines = [
    where ? strong(where) : '',
    place.crossStreet?.trim() ? escapeEmail(`Near ${place.crossStreet.trim()}`) : '',
    mapLink(place),
  ].filter(Boolean);
  return [
    [label, { html: lines.join('<br>') }],
    ['GPS Coordinates', { html: hasPin(place) ? `Latitude: <strong>${place.latitude}</strong><br>Longitude: <strong>${place.longitude}</strong>${picture ? mapPicture(place, where) : ''}` : '' }],
  ];
}

/** A US phone number that phones can tap to call. */
export const emailPhone = (number: string) => `<a href="tel:+1${number.replace(/\D/g, '')}" class="hhvc-link" style="${LINK}white-space:nowrap;">${escapeEmail(number)}</a>`;

/** A web link with its own short words. */
export const emailLink = (href: string, label: string) => `<a href="${escapeEmail(href)}" class="hhvc-link" style="${LINK}white-space:nowrap;">${escapeEmail(label)}</a>`;

export type EmailPhoto = { url: string };
/**
 * Small pictures of the photos, up to three across, each linked to the full photo. The files are attached as well,
 * because many mail apps hide pictures until asked. Nobody writes captions, so each is "Photo 1", "Photo 2".
 */
export function photoGallery(photos: ReadonlyArray<EmailPhoto>, label: string, note: string): string {
  if (!photos.length) return '';
  const across = Math.min(photos.length, 3);
  const size = across === 3 ? 176 : 270;
  const one = (photo: EmailPhoto, index: number) => `<td class="hhvc-photo hhvc-text" width="${size + 12}" valign="top" style="${FONT}padding:0 12px 12px 0;font-size:13px;line-height:18px;color:${C.text};">`
    + `<a href="${escapeEmail(photo.url)}" class="hhvc-link" style="${LINK}"><img src="${escapeEmail(photo.url)}" width="${size}" alt="Photo ${index + 1} of ${photos.length}" style="display:block;width:100%;max-width:${size}px;height:auto;border:0;border-radius:6px;"></a>`
    + `<div style="padding:6px 0 0;"><strong>Photo ${index + 1}</strong></div></td>`;
  const rows: string[] = [];
  for (let index = 0; index < photos.length; index += across) rows.push(`<tr>${photos.slice(index, index + across).map((photo, at) => one(photo, index + at)).join('')}</tr>`);
  return `<div class="hhvc-muted" style="font-size:13px;line-height:18px;color:${C.label};margin-bottom:6px;">${escapeEmail(label)}</div>`
    + `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="${FONT}">${rows.join('')}</table>`
    + `<p class="hhvc-muted" style="margin:0 0 14px;font-size:13px;line-height:19px;color:${C.muted};">${escapeEmail(note)}</p>`;
}

export const PRIVACY_NOTE = 'This email does not include complaint details.';

/**
 * The whole email. `preview` is the line an inbox shows beside the subject. `subtitle` says what to do, in the header.
 * `place` is the address in bold under a larger title, for an email that asks for work there; its footer is grey.
 * `banner` comes from banner() or actionBlock(). `body` is HTML built with the helpers above. `footer` lines come before the privacy line.
 * `seal` puts the city seal beside the header text, and above it, smaller, on a phone.
 */
export function emailPage({ preview, title, place, subtitle, banner: strip = '', body, footer = [], seal = false }: {
  preview: string; title: string; place?: string; subtitle: Text; banner?: string; body: string; footer?: ReadonlyArray<Text>; seal?: boolean;
}): string {
  const foot = [...footer.filter(value => !isEmpty(value)).map(render), PRIVACY_NOTE];
  // The footer of an email that asks for work, and of every email Pestec gets, is grey. Every part sets its own background, so no text sits on a color the mail app chose.
  const grey = place !== undefined || seal;
  const ground = grey ? C.cardBg : C.white;
  const heading = `<p style="margin:0;font-size:13px;line-height:18px;color:${C.navyText};">San Francisco Department of Public Health</p>`
    + `<p style="margin:0 0 10px;font-size:13px;line-height:18px;color:${C.navyText};">Healthy Housing and Vector Control</p>`
    + `<h1 style="margin:0;font-size:${place === undefined ? '22px;line-height:29px' : '26px;line-height:32px'};font-weight:700;color:#ffffff;${WRAP}">${escapeEmail(title)}</h1>`
    + (place ? `<p style="margin:8px 0 0;font-size:18px;line-height:25px;font-weight:700;color:#ffffff;${WRAP}">${escapeEmail(place)}</p>` : '')
    + (isEmpty(subtitle) ? '' : `<p style="margin:8px 0 0;font-size:14px;line-height:21px;color:${C.navyText};${WRAP}">${render(subtitle)}</p>`);
  return STYLE
    + `<div style="display:none;max-height:0;overflow:hidden;">${escapeEmail(preview)}</div>`
    + `${table(`background-color:${C.white};color:${C.text};`, 'hhvc-bg hhvc-text')}`
    + `<tr><td class="hhvc-pad" bgcolor="${C.navy}" style="${FONT}background-color:${C.navy};color:#ffffff;padding:22px 24px 20px;">`
    // The seal only decorates the department's name beside it, so it has no alt text for a screen reader to read out.
    + (seal ? `${table()}<tr><td class="hhvc-seal" width="96" valign="top" style="${FONT}padding:0 20px 0 0;"><img src="${EMAIL_SEAL_URL}" width="76" height="76" alt="" style="display:block;width:76px;height:76px;border:0;"></td><td class="hhvc-col" valign="top" style="${FONT}color:#ffffff;">${heading}</td></tr></table>` : heading)
    + '</td></tr>'
    + strip
    + `<tr><td class="hhvc-pad hhvc-bg hhvc-text" bgcolor="${C.white}" style="${FONT}background-color:${C.white};color:${C.text};padding:22px 24px 8px;">${body}</td></tr>`
    + `<tr><td class="hhvc-pad hhvc-line ${grey ? 'hhvc-card' : 'hhvc-bg'}" bgcolor="${ground}" style="${FONT}background-color:${ground};color:${C.muted};border-top:1px solid ${C.border};padding:14px 24px 18px;">`
    + foot.map(value => `<p class="hhvc-muted" style="margin:0 0 2px;font-size:13px;line-height:19px;color:${C.muted};">${value}</p>`).join('')
    + '</td></tr></table>';
}
