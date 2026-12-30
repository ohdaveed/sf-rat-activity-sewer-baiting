import { describe, expect, it } from 'bun:test';
import { FIXED_PDF_BOXES, findRedactionBoxes, rotateBox, type RedactionBox, type TextPiece } from './redaction-boxes';

// Everyone here is made up.
const CHAR = 0.008;
const at = (text: string, left: number, top: number): TextPiece => ({ text, left, top, right: left + text.length * CHAR, bottom: top + 0.009 });

const formPage = (name = 'Marisol Quade', phone = '(415) 555-0142', email = 'mquade@example.com', address = '88 Fable St Apt 4'): TextPiece[] => [
  at('Complaint ID 101002345678', 0.067, 0.1),
  at('Address 88 Fable St', 0.067, 0.2),
  at('Facility Contact Phone (415) 555-0177', 0.067, 0.3),
  at('Complainant Name', 0.067, 0.397), at(name, 0.2, 0.397),
  at('Complainant Email', 0.5, 0.397), at(email, 0.65, 0.397),
  at('Complainant Phone', 0.067, 0.433), at(phone, 0.21, 0.433),
  at('Complainant Address', 0.5, 0.433), at(address, 0.66, 0.433),
  at('Complainant Contact Dates', 0.067, 0.474),
  at('Rats seen by the bins', 0.067, 0.55),
];

/** True when the middle of `part` inside `piece` is under a box. */
const covered = (boxes: readonly RedactionBox[], piece: TextPiece, part = piece.text) => {
  const from = piece.text.indexOf(part);
  const each = (piece.right - piece.left) / piece.text.length;
  const y = (piece.top + piece.bottom) / 2;
  return [...part].every((char, i) => char === ' ' || boxes.some(box => {
    const x = piece.left + (from + i + 0.5) * each;
    return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
  }));
};
const check = (pieces: TextPiece[], form = formPage()) => findRedactionBoxes([form, pieces]).boxes[1] ?? [];

describe('the complainant section', () => {
  it('covers every answer and leaves the rest of the form readable', () => {
    const page = formPage();
    const { boxes, labelsFound } = findRedactionBoxes([page]);
    expect(labelsFound).toBe(true);
    for (const text of ['Marisol Quade', 'mquade@example.com', '(415) 555-0142', '88 Fable St Apt 4']) {
      expect(covered(boxes[0]!, page.find(piece => piece.text === text)!)).toBe(true);
    }
    for (const text of ['Complaint ID 101002345678', 'Address 88 Fable St', 'Facility Contact Phone (415) 555-0177', 'Rats seen by the bins']) {
      const piece = page.find(item => item.text === text)!;
      expect(covered(boxes[0]!, piece, text.split(' ').at(-1)!)).toBe(false);
    }
  });
  it('finds it wherever it sits, on any page, and when label and answer are one piece of text', () => {
    const moved = [at('Complainant Name: Marisol Quade', 0.1, 0.7), at('Complainant Phone: 415.555.0142', 0.1, 0.74), at('Complainant Email:', 0.1, 0.78), at('Complainant Address:', 0.1, 0.82)];
    const { boxes, labelsFound } = findRedactionBoxes([[at('Cover sheet', 0.1, 0.1)], moved]);
    expect(labelsFound).toBe(true);
    expect(covered(boxes[1]!, moved[0]!, 'Marisol Quade')).toBe(true);
    expect(covered(boxes[1]!, moved[1]!, '415.555.0142')).toBe(true);
  });
  it('covers an answer that wraps under its label', () => {
    const second = at('San Francisco 94110', 0.5, 0.447);
    const page = [...formPage(), second];
    expect(covered(findRedactionBoxes([page]).boxes[0]!, second)).toBe(true);
  });
  it('reads an answer that overlaps its label, or follows it with no space', () => {
    const note = at('Quade will be home, or call Orrin', 0.1, 0.1);
    const overlap = [at('Complainant Name', 0.067, 0.397), at('Marisol Quade', 0.12, 0.397)];
    expect(covered(check([note], overlap), note, 'Quade')).toBe(true);
    const joined = [at('Complainant NameOrrin Vale', 0.067, 0.397)];
    expect(covered(check([note], joined), note, 'Orrin')).toBe(true);
  });
  it('asks staff to check, and adds the old boxes, when any of the four labels is missing', () => {
    const page = formPage().filter(piece => !piece.text.startsWith('Complainant Email'));
    const { boxes, labelsFound } = findRedactionBoxes([page]);
    expect(labelsFound).toBe(false);
    for (const box of FIXED_PDF_BOXES) expect(boxes[0]).toContainEqual({ ...box });
    // A mention in the notes is not the form.
    expect(findRedactionBoxes([[at('Asked for the complainant name again', 0.1, 0.1)]]).labelsFound).toBe(false);
  });
  it('covers the complainant\'s own phone and email even where the form asks for the facility\'s', () => {
    const page = [...formPage(), at('Facility Contact Email mquade@example.com', 0.067, 0.33), at('Facility Contact Phone 415 555 0142', 0.5, 0.33)];
    const boxes = findRedactionBoxes([page]).boxes[0]!;
    expect(covered(boxes, page.at(-2)!, 'mquade@example.com')).toBe(true);
    expect(covered(boxes, page.at(-1)!, '415 555 0142')).toBe(true);
  });
  it('covers owner, inspector and facility contacts in the notes', () => {
    const lines = [at('Owner phone: 415-555-0123', 0.1, 0.1), at('Facility contact phone: 415-555-0124', 0.1, 0.15)];
    const boxes = check(lines);
    expect(covered(boxes, lines[0]!, '415-555-0123')).toBe(true);
    expect(covered(boxes, lines[1]!, '415-555-0124')).toBe(true);
    const below = [...formPage(), at('Owner phone 415-555-0123', 0.067, 0.6)];
    expect(covered(findRedactionBoxes([below]).boxes[0]!, below.at(-1)!, '415-555-0123')).toBe(true);
  });
  it('says so when the labels are missing, and starts from the old boxes', () => {
    const { boxes, labelsFound } = findRedactionBoxes([[], []]);
    expect(labelsFound).toBe(false);
    expect(boxes[0]).toEqual(FIXED_PDF_BOXES.map(box => ({ ...box })));
    expect(boxes[1]).toEqual([]);
  });
});

describe('the notes', () => {
  it('covers the name in other capitals, a first or last name alone, and the phone in other punctuation', () => {
    const lines = [at('Spoke with MARISOL QUADE today', 0.1, 0.1), at('Ms. Quade called from 415-555-0142', 0.1, 0.15), at('Marisol is home at 88 Fable St', 0.1, 0.2)];
    const boxes = check(lines);
    expect(covered(boxes, lines[0]!, 'MARISOL QUADE')).toBe(true);
    expect(covered(boxes, lines[1]!, 'Quade')).toBe(true);
    expect(covered(boxes, lines[1]!, '415-555-0142')).toBe(true);
    expect(covered(boxes, lines[2]!, 'Marisol')).toBe(true);
    expect(covered(boxes, lines[2]!, '88 Fable St')).toBe(true);
    expect(covered(boxes, lines[0]!, 'Spoke')).toBe(false);
  });
  it('covers anyone else\'s phone and email', () => {
    const lines = [at('Owner: +1 415 555 0199, owner.two@example.com', 0.1, 0.1), at('Alt 4155550188 or 555-0111', 0.1, 0.15)];
    const boxes = check(lines);
    for (const part of ['+1 415 555 0199', 'owner.two@example.com']) expect(covered(boxes, lines[0]!, part)).toBe(true);
    for (const part of ['4155550188', '555-0111']) expect(covered(boxes, lines[1]!, part)).toBe(true);
  });
  it('covers phones next to slashes, dashes and other phones', () => {
    const line = at('415-555-0123/415-555-0124 -415-555-0125- 415/555/0126', 0.1, 0.1);
    const boxes = check([line]);
    for (const part of ['415-555-0123', '415-555-0124', '415-555-0125', '415/555/0126']) expect(covered(boxes, line, part)).toBe(true);
  });
  it('covers the complainant\'s own number however it is written, with or without the area code', () => {
    const lines = [at('call 555 0142', 0.1, 0.1), at('or 5550142 or 415,555,0142', 0.1, 0.15)];
    const boxes = check(lines);
    expect(covered(boxes, lines[0]!, '555 0142')).toBe(true);
    expect(covered(boxes, lines[1]!, '5550142')).toBe(true);
    expect(covered(boxes, lines[1]!, '415,555,0142')).toBe(true);
  });
  it('covers a name, phone or email split across two lines', () => {
    const lines = [at('I called Marisol', 0.1, 0.1), at('Quade at (415)', 0.1, 0.12), at('555-0142 or mquade@', 0.1, 0.14), at('example.com today', 0.1, 0.16)];
    const boxes = check(lines);
    expect(covered(boxes, lines[0]!, 'Marisol')).toBe(true);
    expect(covered(boxes, lines[1]!, 'Quade')).toBe(true);
    expect(covered(boxes, lines[1]!, '(415)')).toBe(true);
    expect(covered(boxes, lines[2]!, '555-0142')).toBe(true);
    expect(covered(boxes, lines[2]!, 'mquade@')).toBe(true);
    expect(covered(boxes, lines[3]!, 'example.com')).toBe(true);
    expect(covered(boxes, lines[3]!, 'today')).toBe(false);
  });
  it('covers all of a match when letters have different widths', () => {
    // Real fonts: an i is about a quarter as wide as an M.
    const wide = (char: string) => (/[MWQUD@]/.test(char) ? 0.012 : /[il.,: ]/.test(char) ? 0.003 : 0.008);
    const line = (text: string, measured: boolean) => {
      const stops = [0];
      for (const char of text) stops.push(stops.at(-1)! + wide(char));
      const total = stops.at(-1)!;
      const piece: TextPiece = { text, left: 0.1, right: 0.1 + total, top: 0.1, bottom: 0.109, ...(measured ? { stops: stops.map(stop => stop / total) } : {}) };
      return { piece, spanOf: (part: string) => { const from = text.indexOf(part); return [0.1 + stops[from]!, 0.1 + stops[from + part.length]!] as const; } };
    };
    for (const [text, part] of [['Ms. QUADE asked me to call 415.555.0142 after five', '415.555.0142'], ['Ms. QUADE asked me to call', 'QUADE'], ['ill, ill, ill: MARISOL QUADE', 'MARISOL']] as const) {
      const { piece, spanOf } = line(text, true);
      const [from, to] = spanOf(part);
      expect(check([piece]).some(box => box.left <= from && box.right >= to)).toBe(true);
    }
    // Close is not enough, so there is room to spare on both sides.
    const { piece, spanOf } = line('Ms. QUADE asked', true);
    const [from, to] = spanOf('QUADE');
    const box = check([piece])[0]!;
    expect(from - box.left).toBeGreaterThan(0.004);
    expect(box.right - to).toBeGreaterThan(0.004);
  });
  it('covers a match that is split into several pieces of text', () => {
    const pieces = [at('415', 0.1, 0.1), at('-555', 0.1 + 3 * CHAR, 0.1), at('-0142', 0.1 + 7 * CHAR, 0.1)];
    for (const piece of pieces) expect(covered(check(pieces), piece)).toBe(true);
  });
  it('covers a short name only as its own capitalized word', () => {
    const line = at('Li listed the lights, said Bo Li', 0.1, 0.1);
    const boxes = check([line], formPage('Bo Li'));
    expect(covered(boxes, line, 'Bo Li')).toBe(true);
    expect(covered(boxes, line, 'listed')).toBe(false);
    expect(covered(boxes, line, 'lights')).toBe(false);
  });
  it('doesn\'t treat a stand-in answer as a name', () => {
    const line = at('Unknown caller, none of the tenants', 0.1, 0.1);
    for (const name of ['Unknown', 'None', 'Anonymous Tenant', 'N/A', '']) expect(check([line], formPage(name))).toEqual([]);
  });
  it('leaves case numbers, block and lot, dates and codes readable', () => {
    const line = at('Case 101002345678 lot 1234/056 on 12/24/2026 at 94110-1234', 0.1, 0.1);
    expect(check([line])).toEqual([]);
  });
});

describe('details written another way in the notes', () => {
  const cases: [string, Parameters<typeof formPage>, string, string][] = [
    ['accents dropped', ['José Muñoz'], 'Met Jose Munoz there', 'Jose Munoz'],
    ['accents added', ['Jose Munoz'], 'Met José Muñoz there', 'José Muñoz'],
    ['accents stored as separate marks', ['José Muñoz'], 'Met Jose\u0301 there', 'Jos'],
    ['a two-letter name in capitals on the form', ['WEI NG'], 'Then Ng called', 'Ng'],
    ['a two-letter name in capitals in the notes', ['Li Wu'], 'Then LI WU called', 'LI WU'],
    ['no apostrophe', ["Sean O'Brien"], 'Then OBrien called', 'OBrien'],
    ['a curly apostrophe', ["Sean O'Brien"], 'Then O’Brien called', 'O’Brien'],
    ['a phone with an extension', [undefined, '415-555-0142 x204'], 'Call 555 0142 now', '555 0142'],
    ['the first of two phones', [undefined, '415-555-0142 / 628-555-0177'], 'Call 555 0142 now', '555 0142'],
    ['a phone with long dashes', [undefined], 'Call 415–555–0199 now', '415–555–0199'],
    ['a phone with non-breaking hyphens', [undefined], 'Call 415‑555‑0199 now', '415‑555‑0199'],
    ['the unit first', [undefined, undefined, undefined, 'Apt 4, 88 Fable St'], 'Went to 88 Fable St today', '88 Fable St'],
    ['a # unit first', [undefined, undefined, undefined, '#4 88 Fable St'], 'Went to 88 Fable St today', '88 Fable St'],
    ['a number range', [undefined, undefined, undefined, '88-90 Fable St'], 'Went to 88 Fable St today', '88 Fable St'],
    ['a letter on the number', [undefined, undefined, undefined, '88A Fable St'], 'Went to 88 Fable St today', '88 Fable St'],
    ['a direction', [undefined, undefined, undefined, '88 N Fable St'], 'Went to 88 Fable St today', '88 Fable St'],
    ['a letter only in the notes', [undefined], 'Went to 88A Fable St today', '88A Fable St'],
  ];
  for (const [what, form, text, part] of cases) {
    it(`covers ${what}`, () => { const line = at(text, 0.1, 0.1); expect(covered(check([line], formPage(...form)), line, part)).toBe(true); });
  }
  it('takes names only from the form, not from notes that mention one', () => {
    const later = at('Went by the unit at the request of staff', 0.1, 0.1);
    const notes = [at('Complainant name withheld by request of the tenant in unit 5', 0.067, 0.6)];
    const { boxes } = findRedactionBoxes([[...formPage(), ...notes], notes, [later]]);
    expect(boxes[2]).toEqual([]);
  });
  it('covers the address above a line that only mentions a label', () => {
    const line = at('Complainant lives at 88 Fable St, unit 4', 0.1, 0.1);
    expect(covered(check([line, at('Complainant phone number changed', 0.1, 0.5)]), line, '88 Fable St')).toBe(true);
  });
});

describe('text the app can\'t place exactly', () => {
  const field = (text: string): TextPiece => ({ text, left: 0.1, right: 0.9, top: 0.2, bottom: 0.4, whole: true });
  it('covers a whole form field or typed comment when any of it matches', () => {
    for (const text of ['Called Marisol at noon', 'Seen today\nCall 415-555-0199\nThanks']) {
      const boxes = check([at('Notes', 0.1, 0.1), field(text)]);
      expect(boxes.some(box => box.left <= 0.1 && box.right >= 0.9 && box.top <= 0.2 && box.bottom >= 0.4)).toBe(true);
    }
    expect(check([at('Notes', 0.1, 0.1), field('Rats by the bins')])).toEqual([]);
  });
  it('reads the answers of a fillable form, and leaves the facility phone and complaint address', () => {
    const typed = ['Marisol Quade', '(415) 555-0142', 'mquade@example.com', '88 Fable St Apt 4'];
    const page: TextPiece[] = formPage().map(piece => (typed.includes(piece.text) ? { ...piece, whole: true } : piece));
    page.push(at('Facility Contact Phone', 0.067, 0.33));
    page.push({ ...at('415-555-0177', 0.4, 0.33), whole: true }, { ...at('88 Fable St', 0.4, 0.2), whole: true });
    const note = at('Marisol called', 0.1, 0.1);
    const { boxes } = findRedactionBoxes([page, [note]]);
    expect(covered(boxes[1]!, note, 'Marisol')).toBe(true);
    for (const text of typed) expect(covered(boxes[0]!, page.find(piece => piece.text === text)!)).toBe(true);
    for (const piece of page.slice(-2)) expect(boxes[0]!.some(box => box.left <= piece.left && box.right >= piece.right && box.top <= piece.top && box.bottom >= piece.bottom)).toBe(false);
  });
  it('says which pages it could not read', () => {
    const sideways = formPage().map(piece => ({ ...piece, whole: true, sideways: true }));
    expect(findRedactionBoxes([formPage(), [], [at('Rats seen by the bins again', 0.1, 0.1)]]).unread).toEqual([false, true, false]);
    const turned = findRedactionBoxes([sideways]);
    expect(turned.unread).toEqual([true]);
    expect(turned.labelsFound).toBe(false);
  });
  it('covers every line of a long answer', () => {
    const page = formPage().filter(piece => piece.text !== 'Complainant Contact Dates' && piece.top < 0.5);
    const lines = ['c/o Fable Hall', 'Room 4', 'Floor 2', 'San Francisco CA 94110'].map((text, i) => at(text, 0.5, 0.446 + i * 0.013));
    const { boxes } = findRedactionBoxes([[...page, ...lines, at('Rats seen by the bins', 0.5, 0.56)]]);
    for (const line of lines) expect(covered(boxes[0]!, line)).toBe(true);
    expect(boxes[0]!.every(box => box.bottom < 0.55)).toBe(true);
  });
});

describe('rotateBox', () => {
  it('turns a box clockwise with its photo, and four turns bring it back', () => {
    const box: RedactionBox = { left: 0.1, top: 0.2, right: 0.4, bottom: 0.3 };
    const once = rotateBox(box);
    expect(Object.values(once).map(value => Number(value.toFixed(3)))).toEqual([0.7, 0.1, 0.8, 0.4]);
    const back = rotateBox(rotateBox(rotateBox(once)));
    for (const side of ['left', 'top', 'right', 'bottom'] as const) expect(back[side]).toBeCloseTo(box[side], 6);
  });
});
