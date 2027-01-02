import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  autoMapPestecHeaders,
  batchVisits,
  buildPestecCsvSubmissionKey,
  buildPestecProblemRowsCsv,
  isPestecPiiBlockedHeader,
  normalizeBaitEaten,
  normalizePestecDate,
  normalizeVisitType,
  parseNonNegativeNumber,
  normalizeEvidence,
  normalizeMissingHardware,
  rowCode,
  validatePestecImportRows,
  type PestecColumnTarget,
  type SavedPestecVisit,
} from './pestec-csv';
import { parseCsvText } from './complaints-csv';

describe('reading a Pestec CSV', () => {
  it('parses RFC-4180 quoted commas, escaped quotes, multiline notes, and UTF-8 BOM', () => {
    const csv = [
      '\uFEFFRequest Number,Date Responded,Location,Notes',
      'SBR-2026-00011,2026-12-20,"Market St & 2nd St","Line 1\n""Quoted"" note, ok"',
    ].join('\r\n');

    const rows = parseCsvText(csv);
    assert.equal(rows.length, 2);
    assert.deepEqual(rows[0], ['Request Number', 'Date Responded', 'Location', 'Notes']);
    assert.deepEqual(rows[1], [
      'SBR-2026-00011',
      '2026-12-20',
      'Market St & 2nd St',
      'Line 1\n"Quoted" note, ok',
    ]);
  });
});

describe('autoMapPestecHeaders & PII firewall', () => {
  it('auto-matches standard Pestec columns and blocks complainant PII headers', () => {
    const headers = [
      'Request Number',
      'Date Responded',
      'Visit Type',
      'Pestec Technician',
      'Location',
      'Structure Type',
      'Treated',
      'Bait Product',
      'Bait Placed',
      'Bait Consumed',
      'Bait Eaten',
      'Obstructed',
      'Standing Water',
      'Mosquitoes Seen',
      'Mosquito Level',
      'Notes',
      'Latitude',
      'Longitude',
      'Complainant Name',
      'Complainant Phone',
    ];

    const mapped = autoMapPestecHeaders(headers);
    assert.deepEqual(mapped, [
      'requestNumber',
      'dateResponded',
      'visitType',
      'pestecTechnician',
      'location',
      'structureType',
      'treated',
      'baitProduct',
      'baitPlaced',
      'baitConsumed',
      'baitEaten',
      'obstructed',
      'standingWater',
      'mosquitoesSeen',
      'mosquitoLevel',
      'notes',
      'latitude',
      'longitude',
      'pii_blocked',
      'pii_blocked',
    ]);
    assert.equal(isPestecPiiBlockedHeader('Complainant Email'), true);
    assert.equal(isPestecPiiBlockedHeader('Pestec Technician'), false);
  });
});

describe('field normalizers', () => {
  it('normalizes ISO, US, and Excel serial dates and rejects invalid dates', () => {
    assert.equal(normalizePestecDate('2026-12-20'), '2026-12-20');
    assert.equal(normalizePestecDate('12/5/2026'), '2026-12-05');
    assert.equal(normalizePestecDate('12/5/26'), '2026-12-05');
    assert.equal(normalizePestecDate('46000'), '2025-12-09');
    assert.equal(normalizePestecDate('2026-02-31'), null);
    assert.equal(normalizePestecDate('not-a-date'), null);
  });

  it('recognizes the recurrent government service as a visit type', () => {
    assert.equal(normalizeVisitType('GOV RECURRENT'), 'Recurrent');
    assert.equal(normalizeVisitType('recurrent manhole treatment'), 'Recurrent');
    assert.equal(normalizeVisitType('Pulse baiting'), 'Pulse baiting');
  });

  it('normalizes bait eaten bands and shorthand strings', () => {
    assert.equal(normalizeBaitEaten('51-75%'), '51-75%');
    assert.equal(normalizeBaitEaten('0%'), 'None eaten');
    assert.equal(normalizeBaitEaten('All gone'), 'All gone - station empty');
    assert.equal(normalizeBaitEaten('Could not check'), 'Could not check');
    assert.equal(normalizeBaitEaten('bogus'), null);
  });
});

describe('rows that would import wrong, or stop their batch', () => {
  const mapping = autoMapPestecHeaders(['Request Number', 'Date Responded', 'Visit Type', 'Location', 'Treated', 'Bait Placed', 'Bait Eaten', 'Obstructed']);
  const check = (rows: string[][], savedVisits: SavedPestecVisit[] = []) => validatePestecImportRows({ rows, mapping, knownRequestNumbers: ['SBR-1'], savedVisits, todayIso: '2026-12-24' });
  const one = (visitType: string, treated: string, placed = '', eaten = '', obstructed = '') => {
    const result = check([['SBR-1', '12/20/2026', visitType, '1 Main St', treated, placed, eaten, obstructed]]);
    return result.readyVisits[0]?.locations[0]?.treated ?? result.problems[0]?.reasons;
  };

  it('never guesses that a place was baited', () => {
    const asks = ['Treated is blank. Enter Baited or Not baited'];
    assert.equal(one('Inspection only', ''), 'Not baited');
    assert.equal(one('Initial baiting', '', '', '', 'Yes'), 'Not baited');
    assert.equal(one('Initial baiting', '', '2 blocks'), 'Baited');
    assert.deepEqual(one('Initial baiting', ''), asks);
    assert.deepEqual(one('Initial baiting', '', '0'), asks);
    // Bait was checked, but nothing says more was placed. "Not baited" would drop the answer.
    assert.deepEqual(one('Inspection only', '', '', '51-75%'), asks);
    assert.equal(one('Inspection only', 'No'), 'Not baited');
  });

  it('takes a big visit, and reports one the server would refuse', () => {
    const rows = (count: number) => Array.from({ length: count }, (_, index) => ['SBR-1', '12/20/2026', 'Inspection only', `${index + 1} Main St`, 'No', '', '', '']);
    assert.equal(check(rows(26)).readyVisits[0]?.locations.length, 26);
    const over = check(rows(201));
    assert.equal(over.readyVisits.length, 0);
    assert.equal(over.problems.length, 201);
    assert.match(over.problems[0]!.reasons[0]!, /201 locations.*200/);
    // Rows saved earlier count too.
    const [visit] = check(rows(150)).readyVisits;
    const more = check(rows(201).slice(150), [{ submissionKey: visit!.submissionKey, finished: true, rows: visit!.locations.map(rowCode) }]);
    assert.equal(more.problems.length, 51);
  });

  it('sends big visits in smaller batches', () => {
    const visits = [90, 20, 5, 200, 1].map(count => ({ locations: Array(count).fill(null) }));
    assert.deepEqual(batchVisits(visits).map(batch => batch.map(visit => visit.locations.length)), [[90], [20, 5], [200], [1]]);
    assert.deepEqual(batchVisits(Array.from({ length: 45 }, () => ({ locations: [null] }))).map(batch => batch.length), [20, 20, 5]);
  });
});

describe('validatePestecImportRows & deterministic dedupe', () => {
  const headers = [
    'Request Number',
    'Date Responded',
    'Visit Type',
    'Pestec Technician',
    'Location',
    'Structure Type',
    'Treated',
    'Bait Product',
    'Bait Placed',
    'Bait Consumed',
    'Bait Eaten',
    'Obstructed',
    'Standing Water',
    'Mosquitoes Seen',
    'Mosquito Level',
    'Notes',
    'Latitude',
    'Longitude',
    'Complainant Name',
  ];

  const mapping: PestecColumnTarget[] = autoMapPestecHeaders(headers);

  it('groups multi-location visits, computes deterministic submissionKey, skips duplicates, and reports problems', () => {
    const dupKey = buildPestecCsvSubmissionKey({
      requestNumber: 'SBR-2026-00012',
      dateResponded: '2026-12-18',
      visitType: 'Pulse baiting',
      pestecTechnician: 'Morgan',
    });

    const rows: string[][] = [
      // Two locations in the same visit -> grouped into 1 visit with 2 locations
      [
        'sbr-2026-00011',
        '12/20/2026',
        'Initial',
        'Alex Tech',
        'Market St & 2nd St (North MH)',
        'Manhole',
        'Yes',
        'FirstStrike',
        '4 blocks',
        '2 blocks',
        '51-75%',
        'No',
        'No',
        'None',
        '',
        'Clean lid',
        '37.7897',
        '-122.4014',
        'Private Name',
      ],
      [
        'SBR-2026-00011',
        '2026-12-20',
        'Initial baiting',
        'Alex Tech',
        'Market St & 2nd St (South CB)',
        'Catch basin',
        'No',
        '',
        '',
        '',
        '',
        'Yes',
        'Yes',
        'Larvae',
        'Moderate',
        'Parked car blocked lid',
        '37.7896',
        '-122.4015',
        'Private Name',
      ],
      // Already imported visit -> skippedDuplicateVisits
      [
        'SBR-2026-00012',
        '2026-12-18',
        'Pulse baiting',
        'Morgan',
        'Valencia St & 16th St',
        'Sewer manhole',
        'Baited',
        'FirstStrike',
        '2',
        '0',
        'None eaten',
        'No',
        'No',
        'None',
        '',
        '',
        '',
        '',
        'Private Name',
      ],
      // Problem row: unknown request + bad coords + future date
      [
        'SBR-2026-99999',
        '2027-01-15',
        'Initial baiting',
        'Alex Tech',
        '=HYPERLINK("http://evil")',
        'Sewer manhole',
        'Baited',
        'FirstStrike',
        '2',
        '5',
        '51-75%',
        'No',
        'No',
        'None',
        '',
        '',
        '40.0',
        '-122.4',
        'Secret Resident',
      ],
      // Blank row -> ignored
      ['', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
    ];

    const res = validatePestecImportRows({
      rows,
      mapping,
      knownRequestNumbers: ['SBR-2026-00011', 'SBR-2026-00012'],
      savedVisits: [{
        submissionKey: dupKey, finished: true,
        rows: [rowCode({ location: 'Valencia St & 16th St', structureType: 'Sewer manhole', treated: 'Baited', baitProduct: 'FirstStrike', baitPlaced: '2', baitConsumed: 0, baitEaten: 'None eaten', standingWater: 'No', mosquitoesSeen: 'None', obstructionTypes: null })],
      }],
      todayIso: '2026-12-22',
    });

    assert.equal(res.blankRowsIgnored, 1);
    assert.equal(res.readyVisits.length, 1);
    assert.equal(res.readyLocationCount, 2);
    assert.equal(res.skippedDuplicateVisits.length, 1);
    assert.equal(res.skippedLocationCount, 1);
    assert.equal(res.problems.length, 1);

    const visit = res.readyVisits[0];
    assert.equal(visit.requestNumber, 'SBR-2026-00011');
    assert.equal(visit.dateResponded, '2026-12-20');
    assert.equal(visit.visitType, 'Initial baiting');
    assert.equal(visit.locations.length, 2);
    assert.equal(visit.locations[0].baitUnit, 'Blocks');
    assert.equal(visit.locations[0].baitPlaced, 4);
    assert.equal(visit.locations[0].baitConsumed, 2);
    assert.equal(visit.locations[1].treated, 'Not baited');
    assert.equal(visit.locations[1].obstructed, true);
    assert.equal(visit.locations[1].mosquitoesSeen, 'Larvae');
    assert.equal(visit.locations[1].mosquitoLevel, 'Moderate');

    // Deterministic submissionKey matches across repeated calls
    const key2 = buildPestecCsvSubmissionKey({
      requestNumber: 'sbr-2026-00011',
      dateResponded: '2026-12-20',
      visitType: 'Initial baiting',
      pestecTechnician: 'alex tech',
    });
    assert.equal(visit.submissionKey, key2);

    // Problem CSV excludes PII column and defuses spreadsheet formulas
    const problemCsv = buildPestecProblemRowsCsv(headers, mapping, res.problems);
    assert.equal(problemCsv.includes('Complainant Name'), false);
    assert.equal(problemCsv.includes('Secret Resident'), false);
    assert.equal(problemCsv.includes("'=HYPERLINK"), true);
    assert.equal(res.problems[0].reasons.some(r => r.includes('Unknown Request Number')), true);
    assert.equal(res.problems[0].reasons.some(r => r.includes('future')), true);
    assert.equal(res.problems[0].reasons.some(r => r.includes('outside San Francisco')), true);
    // Consumed is what was eaten since the last visit, so it can be more than what was placed this time.
    assert.equal(res.problems[0].reasons.some(r => r.includes('Bait Consumed')), false);
  });
});

describe('bait amounts in an import', () => {
  const reasons = (baitPlaced: string, baitConsumed: string, baitUnit = 'Blocks') => {
    const headers = ['Request Number', 'Date Responded', 'Visit Type', 'Technician', 'Location', 'Structure Type', 'Treated', 'Bait Product', 'Bait Placed', 'Bait Consumed', 'Bait Eaten', 'Bait Unit', 'Obstructed'];
    const res = validatePestecImportRows({
      rows: [['SBR-2026-00011', '2026-12-20', 'Pulse baiting', 'Test Tech', '100 Main St', 'Catch basin', 'Baited', 'Contrac', baitPlaced, baitConsumed, '76-100%', baitUnit, 'No']],
      mapping: autoMapPestecHeaders(headers),
      knownRequestNumbers: ['SBR-2026-00011'],
      savedVisits: [],
      todayIso: '2026-12-22',
    });
    return res.problems.flatMap(problem => problem.reasons);
  };
  it('takes more consumed than placed', () => assert.deepEqual(reasons('4', '10'), []));
  it('refuses a cell with two numbers, because only one is saved', () => {
    for (const amount of ['1 lb + 8 oz', '1 lb (16oz)', '1 1/2 lb']) assert.deepEqual(reasons(amount, '2', 'lb'), [`Invalid Bait Placed (${amount})`]);
  });
  it('refuses two units in one row, because only one is saved', () => {
    assert.deepEqual(reasons('4 lb', '10 lbs', ''), []);
    assert.deepEqual(reasons('4 lb', '10oz', ''), ['Bait amounts use different units (lb, oz). Use one unit for the row']);
    assert.deepEqual(reasons('4 lb', '3', 'oz'), ['Bait amounts use different units (oz, lb). Use one unit for the row']);
  });
  it('still refuses amounts below zero or over the limit', () => {
    assert.equal(reasons('4', '-1').some(r => r.includes('Invalid Bait Consumed')), true);
    assert.equal(reasons('4', '100001').some(r => r.includes('Bait Consumed')), true);
  });
});

describe('parseNonNegativeNumber', () => {
  it('keeps a unit after the number, and refuses amounts it would cut short', () => {
    assert.deepEqual(parseNonNegativeNumber('4 blocks'), { ok: true, value: 4 });
    assert.deepEqual(parseNonNegativeNumber('2.5'), { ok: true, value: 2.5 });
    assert.deepEqual(parseNonNegativeNumber('1,000'), { ok: false });
    assert.deepEqual(parseNonNegativeNumber('1e3'), { ok: false });
    assert.deepEqual(parseNonNegativeNumber('1.5.2'), { ok: false });
  });
});

describe('hardware, evidence and obstruction notes', () => {
  const headers = ['Request Number', 'Date Responded', 'Location', 'Structure Type', 'Treated', 'Obstructed', 'Obstruction Notes', 'Evidence of Activity', 'Missing Hardware', 'Hardware Replaced'];
  const check = (...rows: string[][]) => validatePestecImportRows({
    rows, mapping: autoMapPestecHeaders(headers), knownRequestNumbers: ['SBR-1'], savedVisits: [], todayIso: '2026-12-22',
  });
  const row = (...rest: string[]) => ['SBR-1', '2026-12-20', '1 Main St', 'Sewer manhole', 'No', ...rest];

  it('reads them from the file', () => {
    const [visit] = check(row('Yes', 'Truck on the lid', 'droppings; gnaw marks', 'Wire and PVC', 'Yes')).readyVisits;
    assert.deepEqual(visit.locations[0].evidenceOfActivity, ['Droppings', 'Gnawing']);
    assert.deepEqual(visit.locations[0].missingHardware, ['Wire', 'PVC bait station']);
    assert.equal(visit.locations[0].hardwareReplaced, true);
    assert.equal(visit.locations[0].obstructionNotes, 'Truck on the lid');
  });

  it('names a value it does not know instead of dropping it', () => {
    const { problems, readyVisits } = check(row('No', '', 'paw prints', 'hinge', 'No'), row('No', '', '', '', 'Yes'));
    assert.equal(readyVisits.length, 0);
    assert.deepEqual(problems[0].reasons, ['Unrecognized Evidence of Activity (paw prints)', 'Unrecognized Missing Hardware (hinge)']);
    assert.deepEqual(problems[1].reasons, ['Hardware Replaced is Yes, but Missing Hardware does not say what was missing']);
  });

  it('reads the ways people write nothing', () => {
    assert.deepEqual(normalizeMissingHardware('N/A'), ['None']);
    assert.deepEqual(normalizeMissingHardware(''), []);
    assert.deepEqual(normalizeEvidence('None seen'), ['None seen']);
    assert.equal(normalizeEvidence('None, droppings'), null);
  });

  it('reads the words on Pestec’s log sheet, and what they say about other columns', () => {
    assert.deepEqual(normalizeEvidence('No Wire, American Cockroaches, Moldy Bait'), ['No wire', 'American cockroaches', 'Moldy bait']);
    assert.deepEqual(normalizeEvidence('None, No Wire'), ['None seen', 'No wire']);
    const { problems, readyVisits } = check(row('', '', 'No Wire', '', 'No'), row('', '', 'Inaccessible', '', 'No'), row('No', '', 'Mosquitoes', '', 'No'));
    assert.deepEqual(readyVisits.flatMap(visit => visit.locations).map(loc => [loc.obstructed, loc.missingHardware]), [[false, ['Wire']], [true, []]]);
    assert.deepEqual(problems.map(item => item.reasons), [['Evidence of Activity says Mosquitoes, but Mosquitoes Seen does not say which kind']]);
    // A column of its own adds to the word, and can't say the opposite.
    const both = check(row('', '', 'No Wire', 'PVC', 'No'), row('No', '', 'Inaccessible', '', 'No'), row('', '', 'No Wire', 'None', 'No'));
    assert.deepEqual(both.readyVisits.flatMap(visit => visit.locations).map(loc => loc.missingHardware), [['PVC bait station', 'Wire']]);
    assert.deepEqual(both.problems.map(item => item.reasons), [['Evidence of Activity says Inaccessible, but Obstructed says No'], ['Evidence of Activity says No wire, but Missing Hardware says None']]);
    // Nobody can bait a manhole they didn't reach.
    const baited = check(row('No', '', 'Not Found', '', 'No').map((cell, index) => (index === 4 ? 'Yes' : cell)));
    assert.deepEqual(baited.problems.map(item => item.reasons), [['Evidence of Activity says Not found, but the row has bait placed or says Baited']]);
  });
});

describe('the two manhole numbers', () => {
  const headers = ['Request Number', 'Date Responded', 'NODE ID #', 'MH/PUC ID#', 'Location', 'Treated'];
  const mapping = autoMapPestecHeaders(headers);
  const check = (rows: string[][]) => validatePestecImportRows({ rows, mapping, knownRequestNumbers: ['SBR-1'], savedVisits: [], todayIso: '2026-12-22' });
  it('reads the headings on Pestec’s log sheet, and other names for the same numbers', () => {
    assert.deepEqual(mapping.slice(2, 4), ['structureId', 'pucId']);
    assert.deepEqual(['DPW_Node_ID', 'PUC_Maximo_Asset_ID'].flatMap(name => autoMapPestecHeaders([name])), ['structureId', 'pucId']);
    assert.deepEqual(['Structure ID', 'Asset ID'].flatMap(name => autoMapPestecHeaders([name])), ['structureId', 'pucId']);
  });
  it('keeps both, and tells two manholes at one address apart by either', () => {
    const { readyVisits } = check([['SBR-1', '2026-12-20', '100001', 'N-10001', '1 Main St', 'No'], ['SBR-1', '2026-12-20', '', 'N-10002', '1 Main St', 'No'], ['SBR-1', '2026-12-20', '', 'N-10003', '1 Main St', 'No']]);
    const { locations } = readyVisits[0]!;
    assert.deepEqual(locations.map(row => [row.structureId, row.pucId]), [['100001', 'N-10001'], ['', 'N-10002'], ['', 'N-10003']]);
    assert.equal(new Set(locations.map(row => rowCode(row).place)).size, 3);
  });
  it('asks about a saved manhole that comes back with its other number, and never adds it twice', () => {
    const line = (node: string, puc: string) => ['SBR-1', '2026-12-20', node, puc, '1 Main St', 'No'];
    const again = (saved: string[][], rows: string[][]) => {
      const visit = check(saved).readyVisits[0]!;
      const result = validatePestecImportRows({ rows, mapping, knownRequestNumbers: ['SBR-1'], savedVisits: [{ submissionKey: visit.submissionKey, finished: true, rows: visit.locations.map(rowCode) }], todayIso: '2026-12-22' });
      return [result.readyLocationCount, result.problems.length];
    };
    assert.deepEqual(again([line('', 'N-10001')], [line('100001', 'N-10001')]), [0, 1]);
    assert.deepEqual(again([line('100001', 'N-10001')], [line('', 'N-10001')]), [0, 1]);
    assert.deepEqual(again([line('', 'N-10001')], [line('100002', 'N-10002')]), [1, 0]);
  });
  it('stops a PUC ID in the node ID column, but not a number in the PUC ID column', () => {
    const result = check([['SBR-1', '2026-12-20', 'N-10001', '', '1 Main St', 'No'], ['SBR-1', '2026-12-20', '', '50018', '2 Main St', 'No']]);
    assert.deepEqual([result.problems.length, result.readyLocationCount], [1, 1]);
    assert.match(result.problems[0]!.reasons[0]!, /N-10001\) looks like a PUC ID/);
  });
  it('gives a row without a PUC ID the same code as before the column was added', () => {
    const row = { location: '1 Main St', structureType: 'Sewer manhole', structureId: '100001' };
    assert.deepEqual(rowCode({ ...row, pucId: '' }), rowCode(row));
    assert.notEqual(rowCode({ ...row, pucId: 'N-10001' }).all, rowCode(row).all);
    // Rows saved before the reason was kept have none, so they keep their code too.
    assert.deepEqual(rowCode({ ...row, reasonNotBaited: null }), rowCode(row));
    assert.notEqual(rowCode({ ...row, reasonNotBaited: 'Inaccessible' }).all, rowCode(row).all);
  });
});

describe('a visit that is partly saved', () => {
  const headers = ['Request Number', 'Date Responded', 'Location', 'Notes', 'Treated'];
  const check = (rows: string[][], savedVisits: Parameters<typeof validatePestecImportRows>[0]['savedVisits']) => validatePestecImportRows({
    rows, mapping: autoMapPestecHeaders(headers), knownRequestNumbers: ['SBR-1'], savedVisits, todayIso: '2026-12-22',
  });
  const row = (location: string, notes = '', day = '2026-12-20') => ['SBR-1', day, location, notes, 'No'];
  const first = check([row('1 Main St'), row('2 Main St'), row('3 Main St', '', 'bad date')], []);
  const visit = first.readyVisits[0];
  const saved = [{ submissionKey: visit.submissionKey, finished: true, rows: visit.locations.map(rowCode) }];

  it('is ready again once the bad row is fixed, in the whole file or alone', () => {
    assert.equal(first.problems.length, 1);
    const whole = check([row('1 Main St'), row('2 Main St'), row('3 Main St')], saved);
    assert.deepEqual([whole.readyVisits.length, whole.readyLocationCount, whole.skippedLocationCount], [1, 1, 2]);
    const alone = check([row('3 Main St')], saved);
    assert.deepEqual([alone.readyVisits.length, alone.readyLocationCount], [1, 1]);
  });

  it('is skipped when nothing is new, and says so when a saved place has other answers', () => {
    assert.equal(check([row('2 Main St')], saved).skippedDuplicateVisits.length, 1);
    const changed = check([row('2 Main St', 'Other note')], saved);
    assert.equal(changed.readyVisits.length + changed.skippedDuplicateVisits.length, 0);
    assert.match(changed.problems[0].reasons[0], /2 Main St is already saved .* Node ID or PUC ID/);
  });
});
