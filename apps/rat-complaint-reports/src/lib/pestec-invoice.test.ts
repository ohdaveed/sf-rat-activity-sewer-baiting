/// <reference types="bun-types/test" />
import { describe, expect, it } from 'bun:test';
import {
  blankRow, buildOrders, findRequests, invoiceKey, listProblems, madeBy, NO_ANSWERS, readEvidence, readLogSheet, readReportPage, reportedOnForm, requestAfterDayChange, requestsAt, rowProblems, stillNeeded, suggestedAnswers, toLocation, toVisit,
  type InvoiceRow, type Word,
} from './pestec-invoice';

// Made-up manholes, laid out like Pestec's sheet.
const COLUMNS = [77, 174, 392, 643, 1279, 1582, 1841];
/** Words as a picture reader gives them: one box for each word. */
const line = (y: number, cells: string[], sure = 96): Word[] => cells.flatMap((cell, column) => {
  let x = COLUMNS[column]!;
  return cell.split(' ').filter(Boolean).map(text => {
    const word = { text, x0: x, x1: x + text.length * 12, y0: y, y1: y + 20, sure };
    x = word.x1 + 9;
    return word;
  });
});
const HEADING = line(572, ['#', 'NODE ID #', 'MH/PUC ID#', 'ADDRESS / CROSS STREET', '# BAIT APPLIED', '# BAIT CONS', 'EVIDENCE OF ACTIVITY']);
const top = (order: string, units: string): Word[] => [
  ...line(185, ['Order', 'Number:', order, '', '', '', `Units :${units}`]), ...line(320, ['Order', 'Date: 12 /02/2026']), ...line(390, ['DPH', 'Complaint', 'Date: 10 /15/2026']), ...line(455, ['Technicians:', 'Somebody', '99 / 88']),
];
const ROWS = [
  ['1', '', '50001', '', '', '', 'Inaccessible'],
  ['2', '900002', 'N-900002', '2 Test St, San Francisco', '6', '0', 'American Cockroaches'],
  ['3', '900003', 'N-900003', '4 Test St, San Francisco', '6', '6', 'Moldy Bait'],
  ['4', '900004', 'N-900004', '6 Test St, San Francisco', '0', '0', 'No Wire, Droppings'],
];
const sheet = (rows = ROWS, units = '12') => readLogSheet([...top('400001', units), ...HEADING, ...rows.flatMap((row, index) => line(646 + index * 78, row))])!;
/** One order's "Finished Qty" and "Undiluted Qty". */
const INVOICE = { units: 180, ounces: 50.7945 };
const row = (change: Partial<InvoiceRow>): InvoiceRow => ({ ...blankRow(), number: 1, nodeId: '900001', pucId: 'N-900001', address: '1 Test St', applied: '6', consumed: '0', evidence: 'None', ...change });

describe('reading a log sheet', () => {
  it('puts each word in its column, blank cells included', () => {
    const { orderNumber, day, units, rows } = sheet();
    expect({ orderNumber, day, units }).toEqual({ orderNumber: '400001', day: '2026-12-02', units: 12 });
    expect(rows.map(item => [item.number, item.nodeId, item.pucId, item.address, item.applied, item.consumed, item.evidence])).toEqual([
      [1, '', '50001', '', '', '', 'Inaccessible'],
      [2, '900002', 'N-900002', '2 Test St', '6', '0', 'American Cockroaches'],
      [3, '900003', 'N-900003', '4 Test St', '6', '6', 'Moldy Bait'],
      [4, '900004', 'N-900004', '6 Test St', '0', '0', 'No Wire, Droppings'],
    ]);
    expect(listProblems({ rows, units })).toEqual([]);
  });

  it('never keeps the technician line', () => {
    expect(JSON.stringify(sheet())).not.toContain('Somebody');
  });

  it('reads a sheet whose cells are whole pieces of text', () => {
    const typed = (y: number, cells: string[]): Word[] => cells.flatMap((text, column) => (text ? [{ text, x0: COLUMNS[column]!, x1: COLUMNS[column]! + 60, y0: y, y1: y + 20, sure: 100 }] : []));
    const rows = readLogSheet([...typed(572, ['#', 'NODE ID #', 'MH/PUC ID#', 'ADDRESS / CROSS STREET', '# BAIT APPLIED', '# BAIT CONS', 'EVIDENCE OF ACTIVITY']), ...typed(646, ROWS[1]!)])!.rows;
    expect(rows[0]).toMatchObject({ number: 2, nodeId: '900002', address: '2 Test St', applied: '6', evidence: 'American Cockroaches' });
  });

  it('joins an address or a list of signs that runs on to a second line', () => {
    const rows = sheet([ROWS[1]!, ['', '', '', 'Rear, San Francisco', '', '', 'Droppings'], ROWS[2]!]).rows;
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ address: '2 Test St Rear', evidence: 'American Cockroaches Droppings' });
  });

  it('marks what was hard to read', () => {
    const words = [...HEADING, ...line(646, ROWS[1]!).map(word => (word.text === '900002' ? { ...word, sure: 55 } : word))];
    expect(readLogSheet(words)!.rows[0]!.unsure).toEqual(['nodeId']);
  });

  it('is null for another kind of page', () => {
    expect(readLogSheet(line(100, ['', 'TOTAL', '', '', '$10.00']))).toBeNull();
  });
});

describe('the report page', () => {
  const page = (order: string): Word[] => [
    ...line(10, ['', '', '', 'INVOICE #:', `A${order}`]), ...line(40, ['', '', '', 'WORK DATE:', '12/02/2026']),
    { text: '1 Test Street. Job mh: 3.83', x0: 300, x1: 500, y0: 100, y1: 110, sure: 100 }, ...line(200, ['', 'Take Down II', '', '', '1,012.0000 Each', '285.5776 Ounce']),
  ];

  it('gives the order, day, bait and place', () => {
    expect(readReportPage(page('400001'))).toEqual({ orderNumber: '400001', day: '2026-12-02', units: 1012, ounces: 285.5776, place: '1 Test Street', suggestedVisitType: null });
    expect(readReportPage([...page('400002'), ...line(160, ['', '', 'GOV', 'RECURRENT'])])).toMatchObject({ suggestedVisitType: 'Recurrent' });
    expect(readReportPage(line(10, ['', 'INVOICE:', '412']))).toBeNull();
  });

  it('goes with its log sheet, and rows printed on both sides of a page break count once', () => {
    const [report, log] = [readReportPage(page('400001'))!, sheet()];
    const orders = buildOrders([report, { ...report, orderNumber: '400002' }], [log, sheet(ROWS.slice(2))]);
    expect(orders.map(order => [order.orderNumber, order.rows.length, order.place])).toEqual([['400001', 4, '1 Test Street'], ['400002', 0, '1 Test Street']]);
    expect(buildOrders([{ ...report, day: '2026-12-03' }], [log])[0]).toMatchObject({ day: '2026-12-03', otherDay: '2026-12-02' });
  });
});

describe('Pestec’s words', () => {
  it('sorts signs, missing parts and reasons', () => {
    expect(readEvidence('No Wire, Droppings, American Cockroaches')).toMatchObject({ evidence: ['No wire', 'Droppings', 'American cockroaches'], missingWire: true, unknown: [] });
    // Every word Pestec has used is saved as a choice of its own.
    expect(readEvidence('Gnawing, Sightings, Moldy Bait, Mosquitoes').evidence).toEqual(['Gnawing', 'Sightings', 'Moldy bait', 'Mosquitoes']);
    expect(readEvidence('Inaccessible').evidence).toEqual(['Inaccessible']);
    expect(readEvidence('None').evidence).toEqual(['None seen']);
    expect(readEvidence('Dropings').unknown).toEqual(['Dropings']);
    // A list on two lines comes back with no comma between them.
    expect(readEvidence('American Cockroaches Droppings')).toMatchObject({ evidence: ['American cockroaches', 'Droppings'], cockroaches: true, unknown: [] });
    expect(readEvidence('Not Found No Wire')).toMatchObject({ evidence: ['Not found', 'No wire'], notFound: true, missingWire: true, unknown: [] });
    expect(readEvidence('Droppings Burows')).toMatchObject({ evidence: ['Droppings'], unknown: ['Burows'] });
    expect(readEvidence('Nonesuch').unknown).toEqual(['Nonesuch']);
  });

  it('says why a manhole has no bait, in the form’s own words', () => {
    expect(toLocation(row({ address: '', applied: '', consumed: '', evidence: 'Inaccessible' }), 0, INVOICE)).toMatchObject({ location: '', treated: 'Not baited', baitPlaced: null, baitUnit: null, undilutedOz: null, reasonNotBaited: 'Inaccessible', obstructed: true, obstructionTypes: ['Other'], evidenceOfActivity: ['Inaccessible'], notes: "Couldn't get to it." });
    expect(toLocation(row({ applied: '', consumed: '', evidence: 'Not Found' }), 0, INVOICE)).toMatchObject({ treated: 'Not baited', reasonNotBaited: 'Not found', obstructed: false, notes: 'Another reason. Manhole not found.' });
    expect(toLocation(row({ applied: '0', evidence: 'No Wire' }), 0, INVOICE)).toMatchObject({ treated: 'Not baited', reasonNotBaited: null, missingHardware: ['Wire'], notes: 'Another reason. No bait applied.' });
  });

  it('never answers a question the sheet doesn’t', () => {
    expect(toLocation(row({}), 0, INVOICE)).toMatchObject({ treated: 'Baited', baitPlaced: 6, baitConsumed: 0, baitUnit: 'Each', undilutedOz: 1.6931, baitEaten: null, standingWater: 'Not checked', mosquitoesSeen: null, mosquitoLevel: null });
    expect(toLocation(row({ consumed: '6', evidence: 'Moldy Bait' }), 0, INVOICE)).toMatchObject({ baitConsumed: 6, baitEaten: 'Not eaten - bait spoiled', evidenceOfActivity: ['Moldy bait'], notes: '' });
    expect(toLocation(row({ evidence: 'Mosquitoes' }), 0, INVOICE)).toMatchObject({ mosquitoesSeen: null, mosquitoLevel: null, observedPests: ['Mosquitoes'], evidenceOfActivity: ['Mosquitoes'], invoiceEvidence: 'Mosquitoes', notes: 'Mosquitoes observed.' });
    expect(toLocation(row({ evidence: 'American Cockroaches' }), 0, INVOICE)).toMatchObject({ observedPests: ['Cockroaches'], invoiceEvidence: 'American Cockroaches', evidenceOfActivity: ['American cockroaches'], notes: '' });
    expect(toLocation(row({ evidence: 'Mosquitoes, American Cockroaches' }), 0, INVOICE)).toMatchObject({ observedPests: ['Mosquitoes', 'Cockroaches'], notes: 'Mosquitoes observed.' });
  });
});

describe('the bait as the invoice gives it', () => {
  it('shares the order’s undiluted ounces out by pieces, so the rows add back up to the invoice', () => {
    const rows = [row({ applied: '100' }), row({ applied: '68' }), row({ applied: '12' }), row({ applied: '0' })].map((item, index) => toLocation(item, index, INVOICE));
    expect(rows.map(item => [item.baitPlaced, item.baitUnit, item.undilutedOz])).toEqual([[100, 'Each', 28.2192], [68, 'Each', 19.189], [12, 'Each', 3.3863], [null, null, null]]);
    expect(rows.reduce((sum, item) => sum + (item.undilutedOz ?? 0), 0)).toBeCloseTo(INVOICE.ounces, 3);
  });

  it('leaves the ounces out when the rows a supervisor confirmed don’t hold the printed count', () => {
    const order = { orderNumber: '400001', day: '2026-12-02', otherDay: '', units: 12, ounces: 3.3864, place: '', rows: [row({ applied: '6' }), row({ applied: '6' })] };
    const saved = (rows: typeof order.rows) => toVisit({ ...order, rows }, { requestNumber: '', visitType: 'Other' }).locations.map(item => item.undilutedOz);
    expect(saved(order.rows)).toEqual([1.6932, 1.6932]);
    expect(saved([...order.rows, row({ applied: '6' })])).toEqual([null, null, null]);
  });

  it('saves the count alone when the report page has no ounces', () => {
    expect(toLocation(row({}), 0, { units: 180, ounces: null })).toMatchObject({ baitPlaced: 6, baitUnit: 'Each', undilutedOz: null });
  });
});

describe('checking before a save', () => {
  const fields = (change: Partial<InvoiceRow>) => rowProblems(row(change)).map(problem => problem.field);

  it('stops at a row that is missing something', () => {
    expect(fields({})).toEqual([]);
    expect(fields({ address: '' })).toEqual(['address']);
    expect(fields({ address: '', applied: '', consumed: '', evidence: 'Inaccessible' })).toEqual([]);
    expect(fields({ address: '', applied: '', consumed: '', evidence: 'Not Found' })).toEqual(['address']);
    expect(fields({ nodeId: '9000O1' })).toEqual(['nodeId']);
    expect(fields({ nodeId: '', pucId: '50001' })).toEqual([]);
    expect(fields({ applied: '' })).toEqual(['applied']);
    expect(fields({ applied: '6', evidence: 'Inaccessible' })).toEqual(['applied']);
    expect(fields({ evidence: 'None, Droppings' })).toEqual(['evidence']);
    expect(fields({ evidence: 'None, No Wire' })).toEqual([]);
    expect(fields({ evidence: 'Mosquitoes' })).toEqual([]);
    expect(fields({ evidence: 'American Cockroaches' })).toEqual([]);
  });

  it('preselects a type only when the invoice identifies recurrent service', () => {
    expect(suggestedAnswers({ suggestedVisitType: 'Recurrent' })).toMatchObject({ visitType: 'Recurrent' });
    expect(suggestedAnswers({ suggestedVisitType: null })).toEqual(NO_ANSWERS);
  });

  it('notices a missed row, a repeated one and a total that is off', () => {
    expect(listProblems({ units: 12, rows: [row({ number: 1 }), row({ number: 3 }), row({ number: 3 })] })).toEqual(['Row 2 on the sheet couldn’t be read.', 'Row 3 is here more than once.', 'These rows add up to 18 each. Pestec’s total is 12.']);
  });

  it('lists what an order still needs', () => {
    const order = { orderNumber: '400001', day: '2026-12-02', otherDay: '', units: 12, ounces: null, place: '', rows: [row({}), row({ number: 2, address: '' })] };
    expect(stillNeeded(order, NO_ANSWERS, '2026-12-31')).toEqual(['the baiting request', 'the visit type', '1 row to fix', 'a check of the rows']);
    expect(stillNeeded({ ...order, units: 90, rows: [row({})] }, { requestNumber: '', visitType: 'Pulse baiting', listChecked: false, rowCount: 1 }, '2026-12-31')).toEqual(['a check of the rows']);
    expect(stillNeeded({ ...order, rows: [row({ applied: '12' })] }, { requestNumber: '', visitType: 'Pulse baiting', listChecked: false, rowCount: 1 }, '2026-12-01')).toEqual(['the work date']);
  });

  it('asks how many rows the sheet has, because a row missed at the end leaves no gap', () => {
    const order = { orderNumber: '400001', day: '2026-12-02', otherDay: '', units: 6, ounces: null, place: '', rows: [row({}), row({ number: 2, applied: '', consumed: '', evidence: 'Inaccessible' })] };
    const answers = { requestNumber: '', visitType: 'Pulse baiting' as const, listChecked: false };
    expect(stillNeeded(order, { ...answers, rowCount: null }, '2026-12-31')).toEqual(['a check of the rows']);
    expect(stillNeeded(order, { ...answers, rowCount: 2 }, '2026-12-31')).toEqual([]);
    // Saying the sheet's own total is wrong doesn't settle how many rows it has.
    expect(stillNeeded({ ...order, units: 7 }, { ...answers, listChecked: true, rowCount: null }, '2026-12-31')).toEqual(['a check of the rows']);
    expect(stillNeeded({ ...order, units: 7 }, { ...answers, listChecked: true, rowCount: 2 }, '2026-12-31')).toEqual([]);
    // Adding or removing a row asks again.
    expect(stillNeeded({ ...order, rows: order.rows.slice(0, 1) }, { ...answers, rowCount: 2 }, '2026-12-31')).toEqual(['a check of the rows']);
  });

  it('saves an order under its own number, whatever request it goes to', () => {
    const order = { orderNumber: '400001', day: '2026-12-02', otherDay: '', units: 6, ounces: null, place: '1 Test Street', rows: [row({})] };
    expect(toVisit(order, { requestNumber: ' sbr-2026-00001 ', visitType: 'Pulse baiting' })).toMatchObject({ submissionKey: invoiceKey('400001'), requestNumber: 'SBR-2026-00001', dateResponded: '2026-12-02', invoiceBaitTotal: 6, overallNotes: 'From Pestec’s invoice, order 400001. 1 Test Street.' });
    expect(toVisit(order, { requestNumber: '', visitType: 'Other' }).requestNumber).toBe('');
  });
});

describe('finding the request', () => {
  const requests = [{ requestNumber: 'SBR-2026-00001', address: '1 Test St', day: '2026-11-30' }, { requestNumber: 'SBR-2026-00012', address: '12 Test Ave', day: '2026-12-20' }];
  it('leaves out requests made after the work', () => {
    expect(madeBy(requests, '2026-12-02')).toEqual([requests[0]!]);
    expect(madeBy(requests, '2026-12-20')).toEqual(requests);
  });
  it('drops a picked request when the work date moves before it', () => {
    expect(requestAfterDayChange(requests, 'SBR-2026-00012', '2026-12-10')).toBeNull();
    expect(requestAfterDayChange(requests, 'SBR-2026-00012', '2026-12-20')).toBe('SBR-2026-00012');
    expect(requestAfterDayChange(requests, '', '2026-12-10')).toBe('');
  });
  it('searches number and address, and offers the job’s own address', () => {
    expect(findRequests(requests, 'test').length).toBe(2);
    expect(findRequests(requests, '00012')).toEqual([requests[1]!]);
    expect(findRequests(requests, '  ')).toEqual([]);
    expect(requestsAt(requests, '1 Test Street')).toEqual([requests[0]!]);
    expect(requestsAt(requests, '17th and Test')).toEqual([]);
  });

  it('warns when Pestec’s form has the same visit, a day off included', () => {
    const forms = [{ requestNumber: 'SBR-2026-00001', dateResponded: '2026-12-03' }];
    expect(reportedOnForm({ day: '2026-12-02' }, 'SBR-2026-00001', forms)).toEqual(forms[0]);
    expect(reportedOnForm({ day: '2026-12-05' }, 'SBR-2026-00001', forms)).toBeUndefined();
    expect(reportedOnForm({ day: '2026-12-02' }, '', forms)).toBeUndefined();
  });
});
