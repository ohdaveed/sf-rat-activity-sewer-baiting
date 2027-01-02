// Turns the words on Pestec's invoice into visits. Words come from the PDF itself, or from reading a picture of the page,
// and this file doesn't care which. It holds no names: the technician line on the sheet is never read.
import { ouncesFor } from './bait-ounces';
import { BLOCKED, noneBesideSigns } from '../../../pestec-treatment-report/src/lib/pestec-form';
import {
  normalizePestecDate,
  normalizeRequestNumber,
  type NormalizedPestecLocationImport,
  type NormalizedPestecVisitImport,
  type PestecEvidenceValue,
  type PestecVisitType,
} from './pestec-csv';
import { isNodeId } from './structure-ids';

/** A piece of text and its box, in any unit, with y growing down the page. `sure` is 0 to 100. Text from the PDF itself is 100. */
export type Word = { text: string; x0: number; y0: number; x1: number; y1: number; sure: number };

export const INVOICE_FIELDS = ['nodeId', 'pucId', 'address', 'applied', 'consumed', 'evidence'] as const;
export type InvoiceField = (typeof INVOICE_FIELDS)[number];
/** One line of the log sheet, as text a supervisor can correct. */
export type InvoiceRow = Record<InvoiceField, string> & {
  id: string;
  /** The row number printed on the sheet, or null when it couldn't be read. */
  number: number | null;
  /** What the reader wasn't sure of. */
  unsure: InvoiceField[];
  /** Kept empty for the shared upload payload; invoice review no longer asks these questions. */
  mosquitoesSeen: string;
  mosquitoLevel: string;
};
export type LogSheet = { orderNumber: string; day: string; units: number | null; rows: InvoiceRow[] };
/** `units` is the invoice's "Finished Qty" in Each, and `ounces` its "Undiluted Qty" in Ounce. */
export type ReportPage = { orderNumber: string; day: string; units: number | null; ounces: number | null; place: string; suggestedVisitType: PestecVisitType | null };
export type InvoiceOrder = {
  orderNumber: string;
  day: string;
  /** The day on the log sheet, when the report page has another one. */
  otherDay: string;
  /** How much bait Pestec says it used, to check the rows against. */
  units: number | null;
  /** What that bait weighs, undiluted. Null when the report page doesn't say. */
  ounces: number | null;
  /** Where the job was, such as "3501 California Street". */
  place: string;
  suggestedVisitType?: PestecVisitType | null;
  rows: InvoiceRow[];
};

export const PRODUCT = 'Take Down II Soft Bait';
export const NO_TECHNICIAN = 'Pestec (invoice)';
/** A visit saved from an invoice has a key that starts with this, so the order number is only ever saved once. */
const KEY = 'inv-';
export const invoiceKey = (orderNumber: string) => `${KEY}${orderNumber}`;
export const isInvoiceKey = (submissionKey: string) => submissionKey.startsWith(KEY);

/** Under this, the reader was guessing. */
const SURE_ENOUGH = 80;

/** Groups words that sit on the same line, top to bottom, each line left to right. */
function linesOf(words: readonly Word[]): Word[][] {
  const lines: Word[][] = [];
  for (const word of words.filter(item => item.text.trim()).sort((a, b) => a.y0 + a.y1 - b.y0 - b.y1)) {
    const line = lines.at(-1);
    const last = line?.at(-1);
    const middle = (item: Word) => (item.y0 + item.y1) / 2;
    if (line && last && middle(word) - middle(last) < Math.max(word.y1 - word.y0, last.y1 - last.y0) / 2) line.push(word);
    else lines.push([word]);
  }
  return lines.map(line => line.sort((a, b) => a.x0 - b.x0));
}
const textOf = (words: readonly Word[]) => words.map(word => word.text.trim()).join(' ').replace(/\s+/g, ' ').trim();

/** "12 /02/2026" to 2026-12-02. */
const dayIn = (text: string | undefined) => normalizePestecDate((text ?? '').replace(/\s+/g, '')) ?? '';
const amountIn = (text: string | undefined) => (text === undefined ? null : Number(text.replace(/,/g, '')));
const wholeNumber = (text: string | undefined) => { const amount = amountIn(text); return amount === null ? null : Math.round(amount); };

/** The page before each log sheet: the order, the day, how much bait, and where. Null for any other page. */
export function readReportPage(words: readonly Word[]): ReportPage | null {
  const lines = linesOf(words).map(textOf);
  const text = lines.join('\n');
  const orderNumber = text.match(/INVOICE #:\s*A?(\d{4,8})\b/i)?.[1];
  if (!orderNumber || !/WORK DATE/i.test(text)) return null;
  const place = words.map(word => word.text.match(/^\s*(.+?)\.?\s*Job mh:/i)?.[1]).find(Boolean) ?? '';
  return {
    orderNumber,
    day: dayIn(text.match(/WORK DATE:\s*(\d{1,2}\s*\/\s*\d{1,2}\s*\/\s*\d{4})/i)?.[1]),
    units: wholeNumber(text.match(/([\d,]+(?:\.\d+)?) Each\b/i)?.[1]),
    ounces: amountIn(text.match(/([\d,]+(?:\.\d+)?) Ounces?\b/i)?.[1]),
    place: place.trim(),
    suggestedVisitType: /\bGOV\s+RECURRENT\b/i.test(text) ? 'Recurrent' : null,
  };
}

const COLUMNS = ['number', ...INVOICE_FIELDS] as const;
type Column = (typeof COLUMNS)[number];

/** Where each column starts, from the heading line. Null when this isn't the heading line. */
function columnStarts(line: readonly Word[]): Array<[Column, number]> | null {
  // One piece of text can hold a whole heading, or one word of it.
  const height = Math.max(...line.map(word => word.y1 - word.y0));
  const at = (pattern: RegExp) => line.findIndex(word => pattern.test(word.text));
  const node = at(/^NODE/i);
  const puc = at(/^MH\b|PUC/i);
  const address = at(/^ADDRESS/i);
  const applied = at(/APPLIED$/i);
  const consumed = at(/CONS(?:UMED)?\.?$/i);
  const evidence = at(/^EVIDENCE/i);
  if ([node, puc, address, applied, consumed, evidence].some(index => index < 0)) return null;
  // "# BAIT APPLIED" starts at its "#", which can be three pieces back.
  const start = (index: number) => {
    let first = index;
    while (first > 0 && /^(?:#|BAIT|# ?BAIT)$/i.test(line[first - 1]!.text.trim()) && line[first]!.x0 - line[first - 1]!.x1 < height * 1.5) first -= 1;
    return line[first]!.x0;
  };
  return [
    ['number', 0], ['nodeId', line[node]!.x0], ['pucId', line[puc]!.x0], ['address', line[address]!.x0],
    ['applied', start(applied)], ['consumed', start(consumed)], ['evidence', line[evidence]!.x0],
  ];
}

const cleanAddress = (text: string) => text.replace(/[\s,]*San Francisco(?:[\s,]+CA)?(?:\s+\d{5})?\s*$/i, '').trim();

let made = 0;
export const blankRow = (): InvoiceRow => ({ id: `row-${made += 1}`, number: null, nodeId: '', pucId: '', address: '', applied: '', consumed: '', evidence: '', unsure: [], mosquitoesSeen: '', mosquitoLevel: '' });

/** Reads one "Pestec Manhole Log Sheet". Null when the page isn't one. */
export function readLogSheet(words: readonly Word[]): LogSheet | null {
  const lines = linesOf(words);
  let columns: Array<[Column, number]> | null = null;
  let heading = -1;
  for (const [index, line] of lines.entries()) {
    columns = columnStarts(line);
    if (columns) { heading = index; break; }
  }
  if (!columns) return null;
  const above = lines.slice(0, heading).map(textOf).join('\n');
  const rows: InvoiceRow[] = [];

  for (const line of lines.slice(heading + 1)) {
    const slack = Math.max(...line.map(word => word.y1 - word.y0));
    const cells = new Map<Column, Word[]>();
    for (const word of line) {
      const column = columns.filter(([, start]) => start <= word.x0 + slack).at(-1)![0];
      cells.set(column, [...(cells.get(column) ?? []), word]);
    }
    const cell = (column: Column) => textOf(cells.get(column) ?? []);
    const number = cell('number').match(/^\d{1,3}$/)?.[0];
    const fields = INVOICE_FIELDS.filter(field => cells.has(field));
    const previous = rows.at(-1);
    // A long address or list of signs runs on to a second line, with nothing in the other columns.
    if (!cells.has('number') && previous && fields.length && fields.every(field => field === 'address' || field === 'evidence')) {
      for (const field of fields) previous[field] = field === 'address' ? cleanAddress(`${previous.address} ${cell(field)}`) : `${previous.evidence} ${cell(field)}`.trim();
      continue;
    }
    if (!fields.length || (!number && fields.length < 2)) continue;
    const row = { ...blankRow(), number: number ? Number(number) : null };
    for (const field of fields) row[field] = field === 'address' ? cleanAddress(cell(field)) : cell(field);
    // The city name was cut off, so a guess there doesn't matter.
    row.unsure = fields.filter(field => cells.get(field)!.some(word => word.sure < SURE_ENOUGH && row[field].includes(word.text.trim().replace(/,$/, ''))));
    rows.push(row);
  }

  return {
    orderNumber: above.match(/Order Number:?\s*(\d{4,8})\b/i)?.[1] ?? '',
    day: dayIn(above.match(/Order Date:?\s*(\d{1,2}\s*\/\s*\d{1,2}\s*\/\s*\d{4})/i)?.[1]),
    units: wholeNumber(above.match(/Units\s*:?\s*(\d{1,5})\b/i)?.[1]),
    rows,
  };
}

/** Puts each log sheet with its report page. An order missing one of the two is still listed, so nothing is lost quietly. */
export function buildOrders(pages: readonly ReportPage[], sheets: readonly LogSheet[]): InvoiceOrder[] {
  const orders = new Map<string, InvoiceOrder>();
  for (const page of pages) orders.set(page.orderNumber, { orderNumber: page.orderNumber, day: page.day, otherDay: '', units: page.units, ounces: page.ounces, place: page.place, suggestedVisitType: page.suggestedVisitType, rows: [] });
  for (const sheet of sheets) {
    const order = orders.get(sheet.orderNumber) ?? { orderNumber: sheet.orderNumber, day: '', otherDay: '', units: null, ounces: null, place: '', rows: [] };
    order.otherDay = order.day && sheet.day && order.day !== sheet.day ? sheet.day : order.otherDay;
    order.day ||= sheet.day;
    order.units ??= sheet.units;
    // The same rows can come twice when a sheet runs over a page break.
    const said = (row: InvoiceRow) => [row.number, ...INVOICE_FIELDS.map(field => row[field])].join('|');
    const have = new Set(order.rows.map(said));
    order.rows = [...order.rows, ...sheet.rows.filter(row => !have.has(said(row)))];
    orders.set(sheet.orderNumber, order);
  }
  return [...orders.values()];
}

type Signs = { evidence: PestecEvidenceValue[]; missingWire: boolean; moldy: boolean; mosquitoes: boolean; cockroaches: boolean; notReached: boolean; notFound: boolean; unknown: string[] };
/** Pestec's words, each one whole. */
const SIGNS: Array<[RegExp, (signs: Signs) => void]> = [
  [/^none$/, signs => { signs.evidence.push('None seen'); }],
  [/^gnaw/, signs => { signs.evidence.push('Gnawing'); }],
  [/^dropping/, signs => { signs.evidence.push('Droppings'); }],
  [/^no wire$/, signs => { signs.missingWire = true; signs.evidence.push('No wire'); }],
  [/^mou?ldy bait$/, signs => { signs.moldy = true; signs.evidence.push('Moldy bait'); }],
  [/^mosquito/, signs => { signs.mosquitoes = true; signs.evidence.push('Mosquitoes'); }],
  [/^inaccessible$/, signs => { signs.notReached = true; signs.evidence.push('Inaccessible'); }],
  [/^not found$/, signs => { signs.notFound = true; signs.evidence.push('Not found'); }],
  [/cockroach/, signs => { signs.cockroaches = true; signs.evidence.push('American cockroaches'); }],
  [/^sighting/, signs => { signs.evidence.push('Sightings'); }],
];
const SIGN_WORDS = /\b(?:none|gnaw(?:ing)?s?|droppings?|no wire|mou?ldy bait|mosquito(?:e?s)?|inaccessible|not found|(?:american )?cockroach(?:es)?|sightings?)\b/gi;

/** Pestec's "Evidence of activity" mixes signs, missing parts, and why a manhole was skipped. Every word is saved as it is, and some also answer another question. */
export function readEvidence(text: string): Signs {
  const signs: Signs = { evidence: [], missingWire: false, moldy: false, mosquitoes: false, cockroaches: false, notReached: false, notFound: false, unknown: [] };
  for (const part of text.replace(/\s+/g, ' ').split(/[,;]/)) {
    // A list that runs on to a second line can lose its comma, so a part can hold more than one sign.
    for (const [found] of part.matchAll(SIGN_WORDS)) SIGNS.find(([word]) => word.test(found.toLowerCase()))![1](signs);
    // Whatever is left was not understood, and is never dropped quietly.
    const left = part.replace(SIGN_WORDS, ' ').replace(/\s+/g, ' ').trim();
    if (/[^\s.]/.test(left)) signs.unknown.push(left);
  }
  return { ...signs, evidence: [...new Set(signs.evidence)] };
}

const NUMBER = /^\d{1,4}$/;
/** `field` is where to fix it. */
export type RowProblem = { field: InvoiceField; message: string };

/** What a supervisor has to settle before this row can be saved. */
export function rowProblems(row: InvoiceRow): RowProblem[] {
  const problems: RowProblem[] = [];
  const problem = (field: RowProblem['field'], message: string) => problems.push({ field, message });
  const signs = readEvidence(row.evidence);
  const skipped = signs.notReached || signs.notFound;
  if (row.nodeId.trim() && !isNodeId(row.nodeId)) problem('nodeId', 'A node ID has only numbers.');
  if (row.pucId.trim() && !/^(?:N-)?\d{3,8}$/i.test(row.pucId.trim())) problem('pucId', 'A PUC ID looks like N-12345.');
  if (!row.address.trim() && !signs.notReached) problem('address', 'The sheet has no address. Type one, or type “Unknown”.');
  const [applied, consumed] = [row.applied.trim(), row.consumed.trim()];
  if (applied && !NUMBER.test(applied)) problem('applied', 'Enter a whole number.');
  else if (!applied && !skipped) problem('applied', 'Enter the bait applied. Use 0 for none.');
  else if (Number(applied) > 0 && skipped) problem('applied', 'The sheet says Pestec didn’t get to this manhole, but it has bait. Fix one of them.');
  if (consumed && !NUMBER.test(consumed)) problem('consumed', 'Enter a whole number.');
  if (signs.unknown.length) problem('evidence', `This page doesn’t know “${signs.unknown.join('”, “')}”. Fix the spelling or take it out.`);
  else if (noneBesideSigns(signs.evidence)) problem('evidence', '“None” can’t go with other signs.');
  return problems;
}

export const isBaited = (row: InvoiceRow) => Number(row.applied.trim()) > 0;
export const reasonNotBaited = (row: InvoiceRow): 'Inaccessible' | 'Not found' | null => {
  if (isBaited(row)) return null;
  const signs = readEvidence(row.evidence);
  return signs.notReached ? 'Inaccessible' : signs.notFound ? 'Not found' : null;
};
export const unitsIn = (rows: readonly InvoiceRow[]) => rows.reduce((sum, row) => sum + (NUMBER.test(row.applied.trim()) ? Number(row.applied) : 0), 0);

/** Problems with the list as a whole: rows that were missed or read twice, or a total that doesn't add up. */
export function listProblems({ rows, units }: Pick<InvoiceOrder, 'rows' | 'units'>): string[] {
  const problems: string[] = [];
  const numbers = rows.map(row => row.number).filter(number => number !== null);
  const seen = new Set(numbers);
  const missing = Array.from({ length: Math.max(0, ...numbers) }, (_, index) => index + 1).filter(number => !seen.has(number));
  const twice = [...seen].filter(number => numbers.filter(item => item === number).length > 1);
  const list = (items: number[]) => `${items.length === 1 ? 'Row' : 'Rows'} ${items.join(', ')}`;
  if (missing.length) problems.push(`${list(missing)} on the sheet couldn’t be read.`);
  if (twice.length) problems.push(`${list(twice)} ${twice.length === 1 ? 'is' : 'are'} here more than once.`);
  const total = unitsIn(rows);
  if (units !== null && total !== units) problems.push(`These rows add up to ${total} each. Pestec’s total is ${units}.`);
  return problems;
}

/** The ounces can be shared out only when the rows hold the count they were printed for. A supervisor can save rows that don't add up. */
export const ouncesFit = (order: Pick<InvoiceOrder, 'rows' | 'units' | 'ounces'>) => Boolean(order.units && order.ounces) && unitsIn(order.rows) === order.units;

/** The answers one row becomes. Only call it for a row with no problems. `order` gives the ounces: the log sheet only counts pieces. */
export function toLocation(row: InvoiceRow, index: number, order: Pick<InvoiceOrder, 'units' | 'ounces'>): NormalizedPestecLocationImport {
  const signs = readEvidence(row.evidence);
  const baited = isBaited(row);
  const consumed = row.consumed.trim() ? Number(row.consumed) : null;
  // The first words say why there is no bait, as they do on Pestec's own form.
  const why = baited ? '' : signs.notReached ? `${BLOCKED}.` : signs.notFound ? 'Another reason. Manhole not found.' : 'Another reason. No bait applied.';
  return {
    rowNumber: row.number ?? index + 1,
    location: row.address.trim().slice(0, 300),
    structureType: 'Sewer manhole',
    structureId: row.nodeId.trim(),
    pucId: row.pucId.trim().toUpperCase(),
    treated: baited ? 'Baited' : 'Not baited',
    baitProduct: baited ? PRODUCT : '',
    baitPlaced: baited ? Number(row.applied) : null,
    baitConsumed: baited ? consumed : null,
    // The invoice's own unit.
    baitUnit: baited ? 'Each' : null,
    undilutedOz: baited ? ouncesFor(Number(row.applied), { each: order.units, ounces: order.ounces }) : null,
    // The sheet gives a count, not how much of the old bait was eaten, so that answer stays blank.
    baitEaten: baited && signs.moldy ? 'Not eaten - bait spoiled' : null,
    reasonNotBaited: reasonNotBaited(row),
    obstructed: signs.notReached,
    obstructionTypes: signs.notReached ? ['Other'] : [],
    obstructionNotes: signs.notReached ? 'Pestec wrote “Inaccessible”.' : '',
    evidenceOfActivity: signs.evidence,
    missingHardware: signs.missingWire ? ['Wire'] : [],
    hardwareReplaced: false,
    standingWater: 'Not checked',
    mosquitoesSeen: null,
    mosquitoLevel: null,
    observedPests: [
      ...(signs.mosquitoes ? ['Mosquitoes' as const] : []),
      ...(signs.cockroaches ? ['Cockroaches' as const] : []),
    ],
    invoiceEvidence: row.evidence.trim(),
    notes: [why, !baited && consumed ? `${consumed} each consumed.` : '', signs.mosquitoes && 'Mosquitoes observed.'].filter(Boolean).join(' '),
    latitude: null,
    longitude: null,
  };
}

/** `requestNumber` is blank for routine service that answers no baiting request. */
export const toVisit = (order: InvoiceOrder, { requestNumber, visitType }: { requestNumber: string; visitType: PestecVisitType }): NormalizedPestecVisitImport => ({
  submissionKey: invoiceKey(order.orderNumber),
  requestNumber: normalizeRequestNumber(requestNumber),
  dateResponded: order.day,
  visitType,
  pestecTechnician: NO_TECHNICIAN,
  overallNotes: `From Pestec’s invoice, order ${order.orderNumber}.${order.place ? ` ${order.place}.` : ''}`.slice(0, 2000),
  invoiceBaitTotal: order.units,
  locations: order.rows.map((row, index) => toLocation(row, index, ouncesFit(order) ? order : { units: null, ounces: null })),
  rowNumbers: order.rows.map((row, index) => row.number ?? index + 1),
});

/** `day` is the first day a visit can answer it, or blank when it isn't known. */
export type RequestChoice = { requestNumber: string; address: string; day: string };
/** Work done before a request was made doesn't answer it. */
export const madeBy = (requests: readonly RequestChoice[], day: string) => requests.filter(item => !item.day || !day || item.day <= day);
/** The answer that still stands when the work date changes: null when that request was made later. */
export const requestAfterDayChange = (requests: readonly RequestChoice[], picked: string | null, day: string) =>
  (!picked || madeBy(requests, day).some(item => item.requestNumber === picked) ? picked : null);
const words = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);

/** Requests whose number or address has every word typed. */
export function findRequests(requests: readonly RequestChoice[], search: string, limit = 5): RequestChoice[] {
  const wanted = words(search);
  if (!wanted.length) return [];
  return requests.filter(item => {
    const text = ` ${words(`${item.requestNumber} ${item.address}`).join(' ')}`;
    return wanted.every(word => text.includes(` ${word}`));
  }).slice(0, limit);
}
/** Requests at the job's own address: the same house number and street name. "Street" or "St" doesn't matter. */
export const requestsAt = (requests: readonly RequestChoice[], place: string) => {
  const [number, street] = words(place);
  return number && street && /^\d+$/.test(number) ? requests.filter(item => words(item.address).slice(0, 2).join(' ') === `${number} ${street}`).slice(0, 3) : [];
};

/** What the supervisor says about a whole order. `requestNumber` is null until they pick, and blank for routine service. */
export type OrderAnswers = { requestNumber: string | null; visitType: PestecVisitType | ''; /** They checked the sheet, and its own total or numbering is off. */ listChecked: boolean; /** How many rows they say the sheet has. A row missed at the end leaves no gap to find. */ rowCount: number | null };
export const NO_ANSWERS: OrderAnswers = { requestNumber: null, visitType: '', listChecked: false, rowCount: null };
export const suggestedAnswers = (order: Pick<InvoiceOrder, 'suggestedVisitType'>): OrderAnswers => ({ ...NO_ANSWERS, visitType: order.suggestedVisitType ?? '' });

/** What an order still needs before it can be saved, in words that end "Still needed: ". Empty when it is ready. */
export function stillNeeded(order: InvoiceOrder, answers: OrderAnswers, today: string): string[] {
  const needed: string[] = [];
  const rows = order.rows.filter(row => rowProblems(row).length).length;
  if (!order.day || order.day > today) needed.push('the work date');
  if (answers.requestNumber === null) needed.push('the baiting request');
  if (!answers.visitType) needed.push('the visit type');
  if (rows) needed.push(rows === 1 ? '1 row to fix' : `${rows} rows to fix`);
  if ((listProblems(order).length && !answers.listChecked) || answers.rowCount !== order.rows.length) needed.push('a check of the rows');
  return needed;
}

/** Pestec's own form already has this request, that day or the one beside it. A night shift can be dated either way. */
export const reportedOnForm = (order: Pick<InvoiceOrder, 'day'>, requestNumber: string | null, formVisits: ReadonlyArray<{ requestNumber: string; dateResponded: string }>) =>
  (requestNumber && order.day ? formVisits.find(visit => visit.requestNumber === requestNumber && Math.abs(Date.parse(visit.dateResponded) - Date.parse(order.day)) <= 86_400_000) : undefined);
