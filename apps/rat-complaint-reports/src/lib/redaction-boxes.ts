// Decides which parts of a complaint form to cover, from the text on its pages.
// Staff check the result before anything uploads, so when in doubt this covers more.

/** A run of text and where it sits. Sides are fractions of the page, from the top left. */
export type TextPiece = {
  text: string; left: number; top: number; right: number; bottom: number;
  /** Where each letter starts, and the last one ends, from 0 to 1 across the piece. Without it, letters count as equally wide. */
  stops?: readonly number[];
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
const NOT_A_NAME = new Set(['unknown', 'anonymous', 'anon', 'none', 'refused', 'declined', 'tenant', 'resident', 'neighbor', 'caller', 'owner', 'manager', 'the', 'and', 'not', 'given', 'provided', 'n/a', 'na', 'mr', 'mrs', 'ms', 'dr']);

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
        text += piece.text[c];
        places.push({ line: from + index, left: stop(c), right: stop(c + 1), each });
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
function cellOf(label: Label, labels: readonly Label[]): RedactionBox {
  const beside = labels.filter(other => other.line === label.line && other.left > label.left).map(other => other.left);
  const below = labels.filter(other => other.line > label.line).map(other => other.top);
  const right = beside.length ? Math.min(...beside) - PAD_X : RIGHT_EDGE;
  const bottom = Math.min(label.bottom + MAX_CELL_HEIGHT, ...below.map(top => top - PAD_Y * 2));
  return { left: clamp(label.left - PAD_X), top: clamp(label.top - PAD_Y), right, bottom: Math.max(bottom, label.bottom + PAD_Y) };
}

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

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Words in order, with any punctuation or line break between them. */
const phrase = (words: readonly string[]) => words.map(escaped).join('[^\\p{L}\\p{N}]+');
const wholeWord = (pattern: string, flags: string) => new RegExp(`(?<![\\p{L}\\p{N}])${pattern}(?![\\p{L}\\p{N}])`, flags);

function patternsFor(field: string, answer: string): RegExp[] {
  const words = answer.match(/[\p{L}\p{N}]+/gu) ?? [];
  if (field === 'name') {
    const names = words.filter(word => word.length > 1 && !NOT_A_NAME.has(word.toLowerCase()) && !/^\d+$/.test(word));
    // Two letters could be an ordinary word, so those have to match exactly.
    return names.map(word => wholeWord(escaped(word), word.length > 2 ? 'giu' : 'gu'));
  }
  if (field === 'address') {
    // House number and street name. Notes often leave out the unit and city.
    const street = words.slice(0, 3);
    return street.length > 1 && /^\d/.test(street[0]!) ? [wholeWord(phrase(street.slice(0, 2)) + (street[2] ? `(?:[^\\p{L}\\p{N}]+${escaped(street[2])})?` : ''), 'giu')] : [];
  }
  if (field === 'phone') {
    // Any punctuation, and with or without the area code.
    const digits = answer.replace(/\D/g, '').slice(-10);
    if (digits.length < 7) return [];
    const spaced = (run: string) => [...run].join('[^\\p{L}\\p{N}]*');
    return [new RegExp(`(?<!\\d)${digits.length === 10 ? `(?:\\(?${spaced(digits.slice(0, 3))}[^\\p{L}\\p{N}]*)?` : ''}${spaced(digits.slice(-7))}(?!\\d)`, 'gu')];
  }
  if (field === 'email') return (answer.match(EMAIL) ?? []).map(email => new RegExp([...email.replace(/\s/g, '')].map(escaped).join('\\s?'), 'gi'));
  return [];
}

/** Boxes for each page. `labelsFound` is false when the complainant section can't be found, so staff must cover it. */
export function findRedactionBoxes(pages: readonly (readonly TextPiece[])[]): { boxes: RedactionBox[][]; labelsFound: boolean } {
  const read = pages.map(pieces => {
    const lines = linesOf(pieces);
    const labels = labelsOf(lines);
    return { lines, labels, cells: labels.filter(label => label.field !== 'contact').map(label => ({ label, box: cellOf(label, labels) })) };
  });
  // The form has all four. Fewer could be a changed form, or notes that only mention one.
  const labelsFound = read.some(page => FIELDS.every(field => page.cells.some(cell => cell.label.field === field)));
  const patterns = read.flatMap(page => page.cells.flatMap(({ label, box }) => (
    patternsFor(label.field, answerIn(box, label, page.lines)).map(pattern => ({ field: label.field, pattern }))
  )));

  const boxes = read.map(({ lines, cells }) => {
    const found = cells.map(cell => cell.box);
    const flow = flowOf(lines);
    const formTop = cells.length ? Math.min(...cells.map(cell => cell.box.top)) : null;
    const add = (start: number, length: number) => {
      for (const box of boxesFor(flow, lines, start, start + length)) {
        const inside = found.some(other => box.left >= other.left && box.right <= other.right && box.top >= other.top && box.bottom <= other.bottom);
        if (!inside) found.push(box);
      }
    };
    for (const { field, pattern } of patterns) {
      for (const match of flow.text.matchAll(pattern)) {
        const place = flow.places[match.index];
        // Above the complainant section is the complaint's own address, which the app needs to read.
        if (field === 'address' && formTop !== null && place && lines[place.line]!.top < formTop) continue;
        add(match.index, match[0].length);
      }
    }
    for (const pattern of [PHONE, EMAIL]) {
      for (const match of flow.text.matchAll(pattern)) {
        // The complainant's own were covered above, wherever they are.
        const place = flow.places[match.index];
        const onForm = formTop !== null && place && lines[place.line]!.top < formTop;
        if (onForm && FACILITY_CONTACT.test(flow.text.slice(Math.max(0, match.index - 60), match.index))) continue;
        add(match.index, match[0].length);
      }
    }
    return found;
  });
  if (!labelsFound && boxes.length) {
    // On the page that looks most like the form, or else the first.
    const most = Math.max(...read.map(page => page.cells.length));
    const page = Math.max(0, read.findIndex(({ cells }) => cells.length === most));
    boxes[page] = [...FIXED_PDF_BOXES.map(box => ({ ...box })), ...boxes[page]!];
  }
  return { boxes, labelsFound };
}

/** Where a box ends up when its photo is turned a quarter turn clockwise. */
export const rotateBox = (box: RedactionBox): RedactionBox => ({ left: 1 - box.bottom, top: box.left, right: 1 - box.top, bottom: box.right });
