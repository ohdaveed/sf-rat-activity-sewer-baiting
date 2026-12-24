import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  autoMapPestecHeaders,
  buildPestecCsvSubmissionKey,
  buildPestecProblemRowsCsv,
  isPestecPiiBlockedHeader,
  normalizeBaitEaten,
  normalizePestecDate,
  parseNonNegativeNumber,
  parsePestecCsvText,
  validatePestecImportRows,
  type PestecColumnTarget,
} from './pestec-csv';

describe('parsePestecCsvText', () => {
  it('parses RFC-4180 quoted commas, escaped quotes, multiline notes, and UTF-8 BOM', () => {
    const csv = [
      '\uFEFFRequest Number,Date Responded,Location,Notes',
      'SBR-2026-00011,2026-12-20,"Market St & 2nd St","Line 1\n""Quoted"" note, ok"',
    ].join('\r\n');

    const rows = parsePestecCsvText(csv);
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

  it('normalizes bait eaten bands and shorthand strings', () => {
    assert.equal(normalizeBaitEaten('51-75%'), '51-75%');
    assert.equal(normalizeBaitEaten('0%'), 'None eaten');
    assert.equal(normalizeBaitEaten('All gone'), 'All gone - station empty');
    assert.equal(normalizeBaitEaten('Could not check'), 'Could not check');
    assert.equal(normalizeBaitEaten('bogus'), null);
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
      existingSubmissionKeys: [dupKey],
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
    assert.equal(res.problems[0].reasons.some(r => r.includes('greater than Bait Placed')), true);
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
