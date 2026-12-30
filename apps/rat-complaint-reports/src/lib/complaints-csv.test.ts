import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  autoMapHeaders,
  buildComplaintsExportCsv,
  buildProblemRowsCsv,
  detectIntersection,
  extractSfZip,
  isPiiBlockedHeader,
  isReportFooterOrBlankRow,
  matchStaffInspector,
  normalizeComplaintType,
  normalizeLocationType,
  normalizeMethodReceived,
  normalizeStatus,
  parseCsvText,
  parseFlexibleDate,
  serializeCsv,
  splitDatedComplaintNotes,
  validateImportRows,
} from './complaints-csv';
import { importRowSchema } from './complaints-csv.schema';
import { readXlsxRows } from './xlsx-reader';
import type { StaffMemberOption } from './complaints-csv.types';

const SYNTHETIC_STAFF: StaffMemberOption[] = [
  { id: 'u1', name: 'Alex Rivera', email: 'alex.rivera@sfdph.org' },
  { id: 'u2', name: 'Maya Chen', email: 'maya.chen@sfdph.org' },
];

/** Builds a minimal stored (method 0) ZIP archive in memory for testing .xlsx parsing. */
function makeStoredZip(files: Array<{ name: string; content: string }>): ArrayBuffer {
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = enc.encode(file.name);
    const dataBytes = enc.encode(file.content);

    const local = new Uint8Array(30 + nameBytes.length + dataBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(dataBytes, 30 + nameBytes.length);
    localParts.push(local);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);

    offset += local.length;
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const out = new Uint8Array(offset + centralSize + eocd.length);
  let cursor = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    out.set(part, cursor);
    cursor += part.length;
  }
  return out.buffer;
}

describe('parseCsvText & serializeCsv', () => {
  it('parses RFC-4180 quoted commas, escaped quotes, multiline notes, and UTF-8 BOM', () => {
    const csv = '\uFEFF"Complaint Number","Address","Complaint Notes"\r\n'
      + '"9-200001","100 Market St, San Francisco CA 94105","3/12/26\nObserved ""active"" burrows"\r\n';
    const rows = parseCsvText(csv);
    assert.equal(rows.length, 2);
    assert.deepEqual(rows[0], ['Complaint Number', 'Address', 'Complaint Notes']);
    assert.deepEqual(rows[1], [
      '9-200001',
      '100 Market St, San Francisco CA 94105',
      '3/12/26\nObserved "active" burrows',
    ]);
  });

  it('keeps negative numbers, such as a longitude, as numbers', () => {
    assert.equal(serializeCsv(['Longitude', 'Typed'], [[-122.41, '-122.41']]), 'Longitude,Typed\r\n-122.41,\'-122.41\r\n');
  });

  it('neutralizes spreadsheet formula injection in serialized CSV', () => {
    const out = serializeCsv(['Address', 'Details'], [
      ['=HYPERLINK("http://evil")', '+SUM(A1:A2)'],
      ['-cmd|calc', '@IMPORTXML()'],
    ]);
    const parsed = parseCsvText(out.trimEnd());
    assert.equal(parsed[1]?.[0], "'=HYPERLINK(\"http://evil\")");
    assert.equal(parsed[1]?.[1], "'+SUM(A1:A2)");
    assert.equal(parsed[2]?.[0], "'-cmd|calc");
    assert.equal(parsed[2]?.[1], "'@IMPORTXML()");
  });
});

describe('readXlsxRows', () => {
  it('reads shared strings, Excel serial dates, and cleans _x000d_ line breaks', async () => {
    const zip = makeStoredZip([
      {
        name: 'xl/sharedStrings.xml',
        content: '<sst><si><t>Complaint Number</t></si><si><t>Date Received</t></si><si><t>Complaint Notes</t></si><si><t>9-500001</t></si><si><t>3/12/26_x000d_\nBurrows seen</t></si></sst>',
      },
      {
        name: 'xl/styles.xml',
        content: '<styleSheet><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>',
      },
      {
        name: 'xl/worksheets/sheet1.xml',
        content: '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row><row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2" s="1"><v>46093</v></c><c r="C2" t="s"><v>4</v></c></row></sheetData></worksheet>',
      },
    ]);

    const rows = await readXlsxRows(zip);
    assert.equal(rows.length, 2);
    assert.deepEqual(rows[0], ['Complaint Number', 'Date Received', 'Complaint Notes']);
    assert.equal(rows[1]?.[0], '9-500001');
    assert.equal(rows[1]?.[1], '2026-03-12');
    assert.equal(rows[1]?.[2], '3/12/26\nBurrows seen');
  });
});

describe('autoMapHeaders & PII firewall', () => {
  it('maps real SFDPH export columns and blocks all complainant PII headers', () => {
    const headers = [
      'EHB Program',
      'Legacy Complaint locationID',
      'Date Received',
      'Complaint Type',
      'Location Type',
      'Status',
      'Complaint Number',
      'Address',
      'Located on a Public-Right-of-Way',
      'Assigned To',
      'Date Assigned',
      'Date Closed',
      'Address (Permitted)',
      'Business Name',
      'Permit Owner',
      '311 Case Number',
      'Block/Lot (Permitted)',
      'How Entered',
      'Complaint Details',
      'Unit #',
      'First Name',
      'Last Name',
      'Phone',
      'Email',
      'Complainant Address',
      'Facility Contact Name',
      'Facility Contact Phone',
      'Facility Contact Email',
      'Complaint Notes',
      'ComplaintCategoryandType',
    ];
    const mapped = autoMapHeaders(headers);

    assert.equal(mapped[headers.indexOf('Complaint Number')], 'complaintId');
    assert.equal(mapped[headers.indexOf('Legacy Complaint locationID')], 'locationId');
    assert.equal(mapped[headers.indexOf('311 Case Number')], 'caseNumber');
    assert.equal(mapped[headers.indexOf('Address (Permitted)')], 'addressPermitted');
    assert.equal(mapped[headers.indexOf('How Entered')], 'methodReceived');
    assert.equal(mapped[headers.indexOf('Block/Lot (Permitted)')], 'blockLot');
    assert.equal(mapped[headers.indexOf('Complaint Notes')], 'complaintNotes');
    assert.equal(mapped[headers.indexOf('ComplaintCategoryandType')], 'complaintCategoryAndType');

    for (const pii of ['First Name', 'Last Name', 'Phone', 'Email', 'Complainant Address']) {
      assert.equal(mapped[headers.indexOf(pii)], 'pii_blocked');
      assert.equal(isPiiBlockedHeader(pii), true);
    }
  });
});

describe('splitDatedComplaintNotes', () => {
  it('strips _x000d_ artifacts and splits varied date formats including month names and M/D headers', () => {
    const raw = [
      'Initial intake call before first dated entry.',
      '',
      '3/12/26_x000d_',
      'Conducted initial inspection from sidewalk._x000d_',
      '_x000d_',
      '6/27/2022: Follow-up visit completed.',
      '',
      '1-22-2025: NOV mailed to property owner.',
      '',
      'September 2, 2025',
      'Scheduled reinspection for next week.',
      '',
      '9/31/25',
      'Typo day clamped safely.',
      '',
      '10/23',
      'Month-day header inherits prior year.',
    ].join('\n');

    const entries = splitDatedComplaintNotes(raw, '2026-03-01', {
      abatementNotes: 'Burrows filled',
      reasonForClosure: 'Abated',
    });

    assert.deepEqual(entries.map(e => e.noteDate), [
      '2026-03-01',
      '2026-03-12',
      '2022-06-27',
      '2025-01-22',
      '2025-09-02',
      '2025-09-30',
      '2025-10-23',
      '2026-03-01',
      '2026-03-01',
    ]);
    assert.equal(entries[1]?.note, 'Conducted initial inspection from sidewalk.');
    // A day that doesn't exist keeps what was typed, so nobody takes the 30th for the real date.
    assert.equal(entries[5]?.note, '9/31/25\nTypo day clamped safely.');
    assert.equal(entries[1]?.note.includes('_x000d_'), false);
    assert.equal(entries[7]?.note, 'Abatement notes: Burrows filled');
    assert.equal(entries[8]?.note, 'Reason for closure: Abated');
  });

  it('picks the likely year for a date without one', () => {
    const days = (raw: string, received: string, today = '2026-12-24') => splitDatedComplaintNotes(raw, received, undefined, today).map(entry => entry.noteDate);
    assert.deepEqual(days('12/20: Called\n1/5: Visited', '2025-12-18'), ['2025-12-20', '2026-01-05']);
    // Newest first.
    assert.deepEqual(days('1/5/2026: Visited\n12/20: Called', '2025-12-18'), ['2026-01-05', '2025-12-20']);
    // Months later, but not the September before the complaint came in.
    assert.deepEqual(days('1/10/2026: Visited\n9/15: Closed', '2026-01-05'), ['2026-01-10', '2026-09-15']);
    // Never in the future.
    assert.deepEqual(days('10/1: Called', '2025-12-18', '2025-12-25'), ['2025-10-01']);
    assert.deepEqual(days('12/30: Called', '2026-01-02'), ['2025-12-30']);
  });
});

describe('normalizers, intersections & footer detection', () => {
  it('detects intersections with &, /, and at while preserving street addresses', () => {
    assert.deepEqual(detectIntersection('Market St & 2nd St, San Francisco CA'), {
      isIntersection: true,
      street1: 'Market St',
      street2: '2nd St',
    });
    assert.deepEqual(detectIntersection('Mission St / 17th St'), {
      isIntersection: true,
      street1: 'Mission St',
      street2: '17th St',
    });
    assert.deepEqual(detectIntersection('Eddy St at Larkin St'), {
      isIntersection: true,
      street1: 'Eddy St',
      street2: 'Larkin St',
    });
    assert.deepEqual(detectIntersection('525 Market St San Francisco CA 94105'), {
      isIntersection: false,
      street1: '525 Market St',
      street2: '',
    });
  });

  it('extracts 5-digit SF ZIP from 5-digit, ZIP+4, and 9-digit strings', () => {
    assert.equal(extractSfZip('', '500 Market St San Francisco CA 94109-7948'), '94109');
    assert.equal(extractSfZip('', '100 Font Blvd San Francisco CA 941322363'), '94132');
  });

  it('normalizes SFDPH location types, methods, statuses, complaint types, and dates', () => {
    assert.equal(normalizeLocationType('HHP - Residential Facilities', 'NO'), 'Residential');
    assert.equal(normalizeLocationType('Residential', 'YES'), 'Street / Sidewalk');
    assert.equal(normalizeMethodReceived('In Person'), 'Walk-in');
    assert.equal(normalizeMethodReceived('Main Phone'), 'Phone');
    assert.equal(normalizeMethodReceived('Referred from'), 'Referral');
    assert.equal(normalizeStatus('Open', '2026-05-01'), 'Closed');
    assert.equal(normalizeComplaintType('Rats, Mice', 'Animals and Pests', '').value, 'Animals and Pests / Rats');
    assert.equal(normalizeComplaintType('Mice', 'Animals and Pests', '').value, 'Animals and Pests / Mice');
    assert.equal(normalizeComplaintType('Overgrown vegetation', 'Vegetation', '').isRodentRelated, false);
    assert.equal(parseFlexibleDate('3/12/2026'), '2026-03-12');
    assert.equal(parseFlexibleDate('3/12/26'), '2026-03-12');
    // Refused, not moved to a day nobody wrote.
    for (const day of ['2/31/2026', '2026-02-31', 'February 31, 2026']) assert.equal(parseFlexibleDate(day), null);
    assert.equal(parseFlexibleDate('2/29/2028'), '2028-02-29');
    assert.equal(isReportFooterOrBlankRow(['Generated on: 12/22/2026 1:58 AM', '', '']), true);
    assert.equal(isReportFooterOrBlankRow(['Status Filter: Open']), true);
  });

  it('matches staff inspectors by email, First Last, and Last, First', () => {
    assert.equal(matchStaffInspector('maya.chen@sfdph.org', SYNTHETIC_STAFF)?.id, 'u2');
    assert.equal(matchStaffInspector('Alex Rivera', SYNTHETIC_STAFF)?.id, 'u1');
    assert.equal(matchStaffInspector('Chen, Maya', SYNTHETIC_STAFF)?.id, 'u2');
    assert.equal(matchStaffInspector('Unknown Person', SYNTHETIC_STAFF), null);
  });

  it('matches the part of an email before the @', () => {
    const staff = [{ id: 'u3', name: 'D. Arrizon', email: 'david.arrizon@sfdph.org' }];
    assert.equal(matchStaffInspector('david.arrizon', staff)?.id, 'u3');
    assert.equal(matchStaffInspector('David_Arrizon', staff)?.id, 'u3');
  });
});

describe('quotes in a CSV', () => {
  it('keeps a quote in the middle of a cell, and the rows after it', () => {
    assert.deepEqual(parseCsvText('ID,Details\n1,5" gap by door\n2,ok'), [['ID', 'Details'], ['1', '5" gap by door'], ['2', 'ok']]);
  });
  it('says which row has a quote that swallows the rows after it', () => {
    assert.throws(() => parseCsvText('ID,Details\n1,"Rats by door\n2,ok\n3,ok'), /Row 2 has a quote mark/);
    assert.throws(() => parseCsvText('ID,Details\n1,ok\n2,"Rats by door\n3,"Gap, by gate"'), /Row 3 has a quote mark/);
  });
  it('still reads quoted commas, quotes and lines', () => {
    assert.deepEqual(parseCsvText('a,"b, ""c""\nd",""\r\n"",e'), [['a', 'b, "c"\nd', ''], ['', 'e']]);
  });
});

describe('validateImportRows, problem CSV & privacy-safe export', () => {
  it('reports a row the server would refuse, so it cannot stop the rows sent with it', () => {
    const mapping = autoMapHeaders(['Complaint Number', 'Address', 'Complaint Type', 'Complaint Details', 'Unit #']);
    const check = (...rows: string[][]) => validateImportRows({ rows, mapping, existingComplaintIds: [], staff: [], currentUserId: 'u1', currentUserName: 'A', isSupervisor: false, todayIso: '2026-12-22' });
    const result = check(['9-1', '1 Main St', 'Rats', 'x'.repeat(20_001), 'u'.repeat(61)], ['9-1', '1 Main St', 'Rats', 'Burrows', '']);
    assert.deepEqual(result.problems[0]?.reasons, ['Unit # is too long. The limit is 60 characters.', 'Complaint Details is too long. The limit is 20,000 characters.']);
    // The later copy of the ID is fine, so it is imported.
    assert.equal(result.ready.length, 1);
    // Only shown on screen, never saved, so a long one is no reason to stop a row.
    const long = check(['9-2', '1 Main St', `Rats ${'x'.repeat(200)}`, 'Burrows', '']);
    assert.equal(long.ready.length, 1);
    assert.ok(importRowSchema.safeParse(long.ready[0]!.record).success);
  });

  it('classifies ready, skipped, problem, and footer rows and enforces Technician vs Supervisor assignment', () => {
    const headers = [
      'Complaint Number',
      'Date Received',
      'Complaint Type',
      'Status',
      'Address',
      'Address (Permitted)',
      'Assigned To',
      'Complaint Details',
      'First Name',
      'Phone',
    ];
    const mapping = autoMapHeaders(headers);

    const rows = [
      ['9-300001', '5/5/2026', 'Rats', 'Open', '', '150 Font Blvd San Francisco, CA 94132', 'Maya Chen', 'Burrows near courtyard', 'PrivateName', '415-555-0100'],
      ['9-100000', '5/1/2026', 'Mice', 'Open', '525 Market St San Francisco CA 94105', ',', 'Alex Rivera', 'Already exists', 'OtherName', '415-555-0101'],
      ['9-300001', '5/6/2026', 'Rats', 'Open', '150 Font Blvd', ',', 'Maya Chen', 'Dup in file', 'DupName', '415-555-0102'],
      ['9-300002', 'not-a-date', 'Rats', 'Open', '', ',', 'Ghost Inspector', 'Missing addr', 'SecretCaller', '415-555-0199'],
      ['Generated on: 12/22/2026 1:58 AM', '', '', '', '', '', '', '', '', ''],
      ['Default Columns: Complaint Number, Address', '', '', '', '', '', '', '', '', ''],
    ];

    const supervisorSummary = validateImportRows({
      rows,
      mapping,
      existingComplaintIds: ['9-100000'],
      staff: SYNTHETIC_STAFF,
      currentUserId: 'u1',
      currentUserName: 'Alex Rivera',
      isSupervisor: true,
      todayIso: '2026-12-22',
    });

    assert.equal(supervisorSummary.footerRowsIgnored, 2);
    assert.equal(supervisorSummary.ready.length, 1);
    assert.equal(supervisorSummary.ready[0]?.record.address, '150 Font Blvd San Francisco, CA 94132');
    assert.equal(supervisorSummary.ready[0]?.record.zipCode, '94132');
    assert.equal(supervisorSummary.ready[0]?.record.assignedInspectorId, 'u2');
    assert.equal(supervisorSummary.skipped.length, 2);
    assert.equal(supervisorSummary.problems.length, 1);
    assert.ok(supervisorSummary.problems[0]?.reasons.join(' | ').includes('Missing Address'));
    assert.ok(supervisorSummary.problems[0]?.reasons.join(' | ').includes('Unknown inspector'));

    const problemCsv = buildProblemRowsCsv(headers, mapping, supervisorSummary.problems);
    assert.equal(problemCsv.includes('First Name'), false);
    assert.equal(problemCsv.includes('Phone'), false);
    assert.equal(problemCsv.includes('SecretCaller'), false);
    assert.equal(problemCsv.includes('415-555-0199'), false);
    assert.equal(problemCsv.includes('9-300002'), true);

    const techSummary = validateImportRows({
      rows: [['9-300003', '5/5/2026', 'Mice', 'Open', '200 Mission St San Francisco CA 94105', ',', 'Someone Else', 'Mice seen', 'Hidden', '415-555-0111']],
      mapping,
      existingComplaintIds: [],
      staff: SYNTHETIC_STAFF,
      currentUserId: 'u1',
      currentUserName: 'Alex Rivera',
      isSupervisor: false,
      todayIso: '2026-12-22',
    });
    assert.equal(techSummary.ready.length, 1);
    assert.equal(techSummary.ready[0]?.record.assignedInspectorId, 'u1');
  });

  it('filtered complaint CSV export never includes complainant PII columns', () => {
    const csv = buildComplaintsExportCsv([
      {
        complaintId: '9-400001',
        caseNumber: '101001234567',
        locationId: '53000',
        address: '525 Market St San Francisco CA 94105',
        crossStreet: '1st St',
        unitNumber: '2B',
        zipCode: '94105',
        blockLot: '3708/001',
        locationType: 'Residential',
        complaintType: 'Animals and Pests / Rats',
        methodReceived: '311',
        status: 'Open',
        dateReceived: '2026-12-20',
        dateAssigned: '2026-12-20',
        dateClosed: '',
        assignedInspectorName: 'Alex Rivera',
        facilityName: 'Market Plaza',
        facilityOwnership: 'Market LLC',
        geocodeStatus: 'Mapped',
        latitude: 37.7897,
        longitude: -122.4014,
        complaintDetails: 'Rodent burrows in planter',
        archived: false,
      },
    ]);

    const headerLine = csv.split('\r\n')[0] ?? '';
    assert.equal(headerLine.toLowerCase().includes('complainant'), false);
    assert.equal(headerLine.toLowerCase().includes('phone'), false);
    assert.equal(headerLine.toLowerCase().includes('email'), false);
    assert.equal(csv.includes('9-400001'), true);
    assert.equal(csv.includes('525 Market St San Francisco CA 94105'), true);
  });
});
