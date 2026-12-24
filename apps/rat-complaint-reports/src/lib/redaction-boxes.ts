// Decides which parts of a complaint form to cover, from the text on its pages.
// Staff check the result before anything uploads, so when in doubt this covers more.

/** A run of text and where it sits. Sides are fractions of the page, from the top left. */
export type TextPiece = {
  text: string; left: number; top: number; right: number; bottom: number;
  /** Where each letter starts, and the last one ends, from 0 to 1 across the piece. Without it, letters count as equally wide. */
  stops?: readonly number[];
  /** The text is somewhere inside this area, but not exactly where. A match covers all of it. */
  whole?: boolean;
  /** Reads up, down or upside down on the page. */
  sideways?: boolean;
};
export type RedactionBox = { left: number; top: number; right: number; bottom: number };

/** Where the complainant's answers sit on the standard form. Used when a PDF has no text to search. */
export const FIXED_PDF_BOXES: readonly RedactionBox[] = [
  { left: 0.063, top: 0.39, right: 0.943, bottom: 0.42 },
  { left: 0.063, top: 0.427, right: 0.943, bottom: 0.457 },
];
/** A starting point for photos. Staff move it to where the details are. */
export const PHOTO_BOX: RedactionBox = { left: 0.04, top: 0.38, right: 0.96, bottom: 0.465 };

const RIGHT_EDGE = 0.96;
/** The most an answer can run below its label when no other label follows. */
const MAX_CELL_HEIGHT = 0.045;
const PAD_X = 0.004;
const PAD_Y = 0.003;

const LABEL = /complainant(?:'s)?\s+(name|e-?mail|phone|address|contact\s+dates)(?:\s+(?:number|address))?\s*:?/gi;
const PHONE = /(?<!\d)(?:\+?1[\s./-]*)?(?:\(\d{3}\)|[2-9]\d{2})[\s./-]*\d{3}[\s./-]*\d{4}(?!\d)|(?<!\d)\d{3}[.-]\d{4}(?!\d)/g;
const EMAIL = /[\w.+-]+\s?@\s?[\w-]+(?:\s?\.\s?[\w-]+)*\.[a-z]{2,}/gi;
/** The app fills these two in from the form, so they stay readable there. */
const FACILITY_CONTACT = /facility\s+contact\s+(?:phone|e-?mail)[^\d@]{0,12}$/i;
const FIELDS = ['name', 'email', 'phone', 'address'];
const NOT_A_NAME = new Set(['unknown', 'anonymous', 'anon', 'none', 'refused', 'declined', 'tenant', 'resident', 'neighbor', 'caller', 'owner', 'manager', 'the', 'and', 'not', 'given', 'provided', 'n/a', 'na', 'withheld', 'confidential', 'private', 'mr', 'mrs', 'ms', 'dr']);

type Line = { pieces: TextPiece[]; top: number; bottom: number };
/** `each` is the average letter width around it. */
type Place = { line: number; left: number; right: number; each: number };
/** Text with the place of every character. Joins between pieces have none. */
type Flow = { text: string; places: (Place | null)[] };

const middle = (piece: TextPiece) => (piece.top + piece.bottom) / 2;

function linesOf(pieces: readonly TextPiece[]): Line[] {
  const lines: Line[] = [];
  for (const piece of [...pieces].filter(item => item.text.trim()).sort((a, b) => middle(a) - middle(b))) {
    const line = lines.at(-1);
    if (line && middle(piece) >= line.top && middle(piece) <= line.bottom) {
      line.pieces.push(piece);
      line.top = Math.min(line.top, piece.top);
      line.bottom = Math.max(line.bottom, piece.bottom);
    } else lines.push({ pieces: [piece], top: piece.top, bottom: piece.bottom });
  }
  for (const line of lines) line.pieces.sort((a, b) => a.left - b.left);
  return lines;
}

/**
 * One letter, written the plain way, so José matches Jose and any kind of dash or apostrophe matches the usual one.
 * An accent stored on its own gives nothing.
 */
const plain = (char: string) => char.normalize('NFKD').replace(/[\p{M}\u00ad\u200b-\u200d]/gu, '').replace(/[\u2010-\u2015\u2212]/g, '-').replace(/[\u2018\u2019\u02bc`\u00b4]/g, "'");

function flowOf(lines: readonly Line[], from = 0): Flow {
  let text = '';
  const places: Flow['places'] = [];
  const space = () => { if (text && !/\s$/.test(text)) { text += ' '; places.push(null); } };
  lines.forEach((line, index) => {
    if (index) space();
    line.pieces.forEach((piece, i) => {
      const width = piece.right - piece.left;
      const each = width / piece.text.length;
      const stop = (c: number) => piece.left + (piece.stops?.[c] ?? c / piece.text.length) * width;
      const before = line.pieces[i - 1];
      // A PDF can split one word into several pieces, so only a real gap is a space.
      if (before && piece.left - before.right > Math.max(0.0015, Math.abs(each) * 0.3)) space();
      for (let c = 0; c < piece.text.length; c += 1) {
        for (const char of plain(piece.text[c]!)) {
          text += char;
          places.push({ line: from + index, left: stop(c), right: stop(c + 1), each });
        }
      }
    });
  });
  return { text, places };
}

/** One box for each line that the characters from `start` to `end` touch. */
function boxesFor(flow: Flow, lines: readonly Line[], start: number, end: number): RedactionBox[] {
  const byLine = new Map<number, { left: number; right: number; spare: number }>();
  for (const place of flow.places.slice(start, end)) {
    if (!place) continue;
    const span = byLine.get(place.line);
    byLine.set(place.line, { left: Math.min(span?.left ?? 1, place.left), right: Math.max(span?.right ?? 0, place.right), spare: Math.max(span?.spare ?? 0, place.each) });
  }
  return [...byLine].map(([index, span]) => {
    const line = lines[index]!;
    // Letter positions are measured with a similar font, not the PDF's own, so go most of a letter past each end.
    const spare = span.spare * 0.8;
    return padded({ left: span.left - spare, right: span.right + spare, top: line.top, bottom: line.bottom });
  });
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const padded = (box: RedactionBox): RedactionBox => ({
  left: clamp(box.left - PAD_X), top: clamp(box.top - PAD_Y), right: clamp(box.right + PAD_X), bottom: clamp(box.bottom + PAD_Y),
});

type Label = { field: string; line: number; left: number; right: number; top: number; bottom: number };

function labelsOf(lines: readonly Line[]): Label[] {
  return lines.flatMap((line, index) => {
    const flow = flowOf([line], index);
    return [...flow.text.matchAll(LABEL)].flatMap(match => {
      const spots = flow.places.slice(match.index, match.index + match[0].trimEnd().length).filter(place => place !== null);
      if (!spots.length) return [];
      const field = match[1]!.toLowerCase().replace('-', '').split(/\s/)[0]!;
      return [{ field, line: index, left: spots[0]!.left, right: spots.at(-1)!.right, top: line.top, bottom: line.bottom }];
    });
  });
}

/** The space for a label's answer: across to the next label, and down to the next row of labels. */
function cellOf(label: Label, labels: readonly Label[], lines: readonly Line[]): RedactionBox {
  const beside = labels.filter(other => other.line === label.line && other.left > label.left).map(other => other.left);
  const below = labels.filter(other => other.line > label.line).map(other => other.top);
  const right = beside.length ? Math.min(...beside) - PAD_X : RIGHT_EDGE;
  // A long answer goes on for as long as its lines follow each other.
  let end = label.bottom;
  for (const line of lines.slice(label.line + 1)) {
    if (!line.pieces.some(piece => piece.left < right && piece.right > label.left)) continue;
    if (line.top - end > (line.bottom - line.top) * 0.8) break;
    end = line.bottom;
  }
  const bottom = Math.min(Math.max(label.bottom + MAX_CELL_HEIGHT, end + PAD_Y), ...below.map(top => top - PAD_Y * 2));
  return { left: clamp(label.left - PAD_X), top: clamp(label.top - PAD_Y), right, bottom: Math.max(bottom, label.bottom + PAD_Y) };
}

const isInside = (piece: TextPiece, box: RedactionBox) => {
  const x = (piece.left + piece.right) / 2;
  return x >= box.left && x <= box.right && middle(piece) >= box.top && middle(piece) <= box.bottom;
};

/** What was typed in a cell, without its label. */
function answerIn(cell: RedactionBox, label: Label, lines: readonly Line[]): string {
  const flow = flowOf(lines);
  // Told apart by order, not position: some forms print an answer partly over its label.
  const labelText = new Set([...flow.text.matchAll(LABEL)].flatMap(match => Array.from(match[0], (_, i) => match.index + i)));
  let answer = '';
  flow.places.forEach((place, i) => {
    if (labelText.has(i)) return;
    if (!place) { if (answer && !answer.endsWith(' ')) answer += ' '; return; }
    const line = lines[place.line]!;
    const x = (place.left + place.right) / 2;
    const y = (line.top + line.bottom) / 2;
    if (x < cell.left || x > cell.right || y < cell.top || y > cell.bottom) return;
    if (place.line < label.line) return;
    answer += flow.text[i];
  });
  return answer.trim();
}

const plainText = (text: string) => Array.from(text, plain).join('');
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const GAP = '[^\\p{L}\\p{N}]+';
const wholeWord = (pattern: string, flags: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}\\p{N}])`, flags);
const DIRECTION = '(?:north|south|east|west|[nsew])';
/** A house number, maybe a range or with a letter, then the street. "Apt 4, 88 Fable St" is number 88. */
const STREET = new RegExp(`(?<![\\p{L}\\p{N}])(\\d+)\\s?[a-z]?(?:\\s*-\\s*(\\d+)[a-z]?)?\\.?\\s+(?:${DIRECTION}\\.?\\s+(?=\\S*\\p{L}))?((?=[\\p{N}]*\\p{L})[\\p{L}\\p{N}]+(?:${GAP}[\\p{L}\\p{N}]+){0,4})`, 'giu');

function patternsFor(field: string, answer: string): RegExp[] {
  if (field === 'name') {
    const words = answer.match(/[\p{L}\p{N}]+(?:'[\p{L}]+)*/gu) ?? [];
    const names = words.map(word => word.replace(/'/g, '')).filter(word => word.length > 1 && !NOT_A_NAME.has(word.toLowerCase()) && !/^\d+$/.test(word));
    return names.map(name => {
      const spelled = (word: string) => [...word].map(escaped).join("'?");
      if (name.length > 2) return wholeWord(spelled(name), 'giu');
      // Two letters could be an ordinary word, so those have to look like a name.
      return wholeWord([name, name.toUpperCase(), name[0]!.toUpperCase() + name.slice(1).toLowerCase()].map(spelled).join('|'), 'gu');
    });
  }
  if (field === 'address') {
    return [...answer.matchAll(STREET)].map(([, first, last, street]) => {
      const [name, ...rest] = street!.split(new RegExp(GAP, 'u')).map(escaped);
      const number = `(?:${last ? `${first}|${last}` : first})(?:\\s*-\\s*\\d+)?\\s?[a-z]?`;
      return wholeWord(`${number}${GAP}(?:${DIRECTION}${GAP})?${name}${rest.reduceRight((after, word) => `(?:${GAP}${word}${after})?`, '')}`, 'giu');
    });
  }
  if (field === 'phone') {
    // Every number given, in any punctuation, with or without the area code. An extension comes after the number.
    const given = (answer.match(PHONE) ?? [answer]).map(phone => phone.replace(/\D/g, '').replace(/^1(?=\d{10})/, '').slice(0, 10)).filter(digits => digits.length >= 7);
    const spaced = (run: string) => [...run].join('[^\\p{L}\\p{N}]*');
    return given.map(digits => new RegExp(`(?<!\\d)${digits.length === 10 ? `(?:\\(?${spaced(digits.slice(0, 3))}[^\\p{L}\\p{N}]*)?` : ''}${spaced(digits.slice(-7))}(?!\\d)`, 'gu'));
  }
  if (field === 'email') return (answer.match(EMAIL) ?? []).map(email => new RegExp([...email.replace(/\s/g, '')].map(escaped).join('\\s?'), 'gi'));
  return [];
}

type Page = { lines: Line[]; whole: TextPiece[]; cells: { label: Label; box: RedactionBox }[]; isForm: boolean; unread: boolean };

function readPage(pieces: readonly TextPiece[]): Page {
  const lines = linesOf(pieces.filter(piece => !piece.whole));
  const labels = labelsOf(lines);
  const cells = labels.filter(label => label.field !== 'contact').map(label => ({ label, box: cellOf(label, labels, lines) }));
  const letters = (some: readonly TextPiece[]) => some.reduce((sum, piece) => sum + piece.text.replace(/\s/g, '').length, 0);
  const upright = letters(pieces.filter(piece => !piece.sideways));
  return {
    lines, cells,
    whole: pieces.filter(piece => piece.whole && piece.text.trim()),
    // The form has all four labels. Fewer could be a changed form, or notes that only mention one.
    isForm: FIELDS.every(field => cells.some(cell => cell.label.field === field)),
    unread: upright < 12 || upright < letters(pieces) / 2,
  };
}

/** The form's own four cells. Notes further down can mention a label again. */
const formCells = (page: Page) => FIELDS.flatMap(field => page.cells.find(cell => cell.label.field === field) ?? []);

/**
 * Boxes for each page. `labelsFound` is false when the complainant section can't be found, so staff must cover it.
 * `unread` marks pages with little or no text the app could read, such as a scan.
 */
export function findRedactionBoxes(pages: readonly (readonly TextPiece[])[]): { boxes: RedactionBox[][]; labelsFound: boolean; unread: boolean[] } {
  const read = pages.map(readPage);
  const labelsFound = read.some(page => page.isForm);
  const patterns = read.filter(page => page.isForm || !labelsFound).flatMap(page => formCells(page).flatMap(({ label, box }) => {
    const answers = [answerIn(box, label, page.lines), ...page.whole.filter(piece => isInside(piece, box)).map(piece => plainText(piece.text))];
    return answers.flatMap(answer => patternsFor(label.field, answer).map(pattern => ({ field: label.field, pattern })));
  }));

  const boxes = read.map(({ lines, whole, cells, isForm }, index) => {
    const found = cells.map(cell => cell.box);
    const flow = flowOf(lines);
    const formTop = isForm ? Math.min(...formCells(read[index]!).map(cell => cell.box.top)) : null;
    const add = (box: RedactionBox) => {
      const inside = found.some(other => box.left >= other.left && box.right <= other.right && box.top >= other.top && box.bottom <= other.bottom);
      if (!inside) found.push(box);
    };
    const eachMatch = (text: string, topAt: (at: number) => number, before: (at: number) => string, cover: (start: number, end: number) => void) => {
      const all = [...patterns, { field: 'any', pattern: PHONE }, { field: 'any', pattern: EMAIL }];
      for (const { field, pattern } of all) {
        for (const match of text.matchAll(pattern)) {
          // Above the complainant section are the complaint's own address and the facility's contact, which the app
          // needs to read. The complainant's own phone and email have their own patterns, so those are covered anywhere.
          const above = formTop !== null && topAt(match.index) < formTop;
          if (above && (field === 'address' || (field === 'any' && FACILITY_CONTACT.test(before(match.index))))) continue;
          cover(match.index, match.index + match[0].length);
        }
      }
    };
    eachMatch(
      flow.text,
      at => { const place = flow.places[at]; return place ? lines[place.line]!.top : 1; },
      at => flow.text.slice(Math.max(0, at - 60), at),
      (start, end) => boxesFor(flow, lines, start, end).forEach(add),
    );
    for (const piece of whole) {
      const area = padded(piece);
      if (cells.some(cell => isInside(piece, cell.box))) add(area);
      const text = plainText(piece.text);
      // What the form says just before this field.
      const beside = lines.filter(line => (line.top + line.bottom) / 2 >= piece.top && (line.top + line.bottom) / 2 <= piece.bottom)
        .map(line => flowOf([{ ...line, pieces: line.pieces.filter(other => (other.left + other.right) / 2 < piece.left) }]).text).join(' ');
      eachMatch(text, () => piece.top, at => `${beside} ${text.slice(0, at)}`.slice(-60), () => add(area));
    }
    return found;
  });
  if (!labelsFound && boxes.length) {
    // On the page that looks most like the form, or else the first.
    const most = Math.max(...read.map(page => page.cells.length));
    const page = Math.max(0, read.findIndex(({ cells }) => cells.length === most));
    boxes[page] = [...FIXED_PDF_BOXES.map(box => ({ ...box })), ...boxes[page]!];
  }
  return { boxes, labelsFound, unread: read.map(page => page.unread) };
}

/** Where a box ends up when its photo is turned a quarter turn clockwise. */
export const rotateBox = (box: RedactionBox): RedactionBox => ({ left: 1 - box.bottom, top: box.left, right: 1 - box.top, bottom: box.right });
