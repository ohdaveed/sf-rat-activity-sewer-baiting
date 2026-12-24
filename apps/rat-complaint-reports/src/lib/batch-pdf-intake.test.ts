import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_BATCH_FILES,
  MAX_BATCH_FILE_BYTES,
  batchStatusLabel,
  classifyParsedPdfItem,
  createEmptyDraftFields,
  createQueuedBatchItem,
  nextToCheck,
  restoreSkippedItem,
  uploadFileName,
  detectBatchFileKind,
  draftFieldsFromParsedPdf,
  matchInspectorFromPdf,
  normalizeComplaintIdKey,
  reclassifyBatchQueue,
  splitPdfDatedNotes,
  summarizeBatchQueue,
  validateBatchFiles,
  type BatchQueueItem,
  type ExistingComplaintMatch,
} from './batch-pdf-intake';
import type { TeamMember } from './reports.types';

const SYNTHETIC_TEAM: TeamMember[] = [
  { id: 'staff-1', name: 'Alex Rivera', email: 'alex.rivera@sfdph.org' },
  { id: 'staff-2', name: 'Maya Chen', email: 'maya.chen@sfdph.org' },
  { id: 'staff-3', name: 'Jordan Lee', email: 'jordan.lee@sfdph.org' },
];

describe('validateBatchFiles & detectBatchFileKind', () => {
  it('accepts PDFs and camera images up to 20 MB and rejects unsupported types or oversized files', () => {
    const files = [
      { name: 'complaint-420151.pdf', type: 'application/pdf', size: 1_200_000 },
      { name: 'scan-page-1.jpg', type: 'image/jpeg', size: 3_400_000 },
      { name: 'scan-page-2.png', type: 'image/png', size: 500_000 },
      { name: 'scan-page-3.webp', type: 'image/webp', size: 900_000 },
      { name: 'oversized.pdf', type: 'application/pdf', size: MAX_BATCH_FILE_BYTES + 1 },
      { name: 'export.csv', type: 'text/csv', size: 12_000 },
    ];

    const result = validateBatchFiles(files, 0);
    assert.equal(result.accepted.length, 4);
    assert.deepEqual(
      result.accepted.map(entry => entry.kind),
      ['pdf', 'image', 'image', 'image'],
    );
    assert.equal(result.rejected.length, 2);
    assert.match(result.rejected[0]?.reason ?? '', /20 MB/);
    assert.match(result.rejected[1]?.reason ?? '', /Unsupported file type/);
  });

  it('enforces the 50-file cap across existing queue items and newly selected files', () => {
    const incoming = Array.from({ length: 5 }, (_, index) => ({
      name: `form-${index + 1}.pdf`,
      type: 'application/pdf',
      size: 100_000,
    }));

    const result = validateBatchFiles(incoming, MAX_BATCH_FILES - 2);
    assert.equal(result.accepted.length, 2);
    assert.equal(result.rejected.length, 3);
    assert.match(result.rejected[0]?.reason ?? '', /50 files/);
  });

  it('falls back to filename extension when browser MIME type is empty', () => {
    assert.equal(detectBatchFileKind({ name: 'FORM_12.PDF', type: '' }), 'pdf');
    assert.equal(detectBatchFileKind({ name: 'photo.JPEG', type: '' }), 'image');
    assert.equal(detectBatchFileKind({ name: 'notes.txt', type: '' }), null);
  });
});

describe('matchInspectorFromPdf', () => {
  it('matches by email, First Last, Last, First, title prefixes, and email local part', () => {
    assert.equal(matchInspectorFromPdf('maya.chen@sfdph.org', SYNTHETIC_TEAM)?.id, 'staff-2');
    assert.equal(matchInspectorFromPdf('Alex Rivera', SYNTHETIC_TEAM)?.id, 'staff-1');
    assert.equal(matchInspectorFromPdf('Chen, Maya', SYNTHETIC_TEAM)?.id, 'staff-2');
    assert.equal(matchInspectorFromPdf('Inspector: Jordan Lee, REHS', SYNTHETIC_TEAM)?.id, 'staff-3');
    assert.equal(matchInspectorFromPdf('alex.rivera', SYNTHETIC_TEAM)?.id, 'staff-1');
  });

  it('returns null for blank, placeholder, or unknown names', () => {
    assert.equal(matchInspectorFromPdf('', SYNTHETIC_TEAM), null);
    assert.equal(matchInspectorFromPdf('N/A', SYNTHETIC_TEAM), null);
    assert.equal(matchInspectorFromPdf('Pat Unknown', SYNTHETIC_TEAM), null);
  });
});

describe('splitPdfDatedNotes', () => {
  it('splits multi-entry dated notes from a PDF into separate dated Complaint Notes entries', () => {
    const raw = [
      '3/12/26: Observed active rat burrows near garbage enclosure.',
      'Left notice for property manager.',
      '3/19/2026 - Follow-up inspection; burrows reopened along sidewalk tree well.',
      'April 2, 2026: Referred to Pestec for sewer baiting.',
    ].join('\n');

    const notes = splitPdfDatedNotes(raw, '2026-03-10');
    assert.equal(notes.length, 3);
    assert.deepEqual(notes[0], {
      noteDate: '2026-03-12',
      note: 'Observed active rat burrows near garbage enclosure.\nLeft notice for property manager.',
    });
    assert.deepEqual(notes[1], {
      noteDate: '2026-03-19',
      note: 'Follow-up inspection; burrows reopened along sidewalk tree well.',
    });
    assert.deepEqual(notes[2], {
      noteDate: '2026-04-02',
      note: 'Referred to Pestec for sewer baiting.',
    });
  });

  it('uses the fallback date for undated notes and returns an empty array for blank text', () => {
    assert.deepEqual(splitPdfDatedNotes('   ', '2026-04-01'), []);
    const notes = splitPdfDatedNotes('Initial inspection scheduled for tomorrow.', '2026-04-01');
    assert.deepEqual(notes, [
      { noteDate: '2026-04-01', note: 'Initial inspection scheduled for tomorrow.' },
    ]);
  });
});

describe('draftFieldsFromParsedPdf & classifyParsedPdfItem', () => {
  it('marks a clean PDF with all 4 required fields and matched inspector as ready', () => {
    const { draftFields, matchedInspectorId, extractedFieldCount, parsedDatedNotes } = draftFieldsFromParsedPdf(
      {
        complaintId: '#9-112569',
        caseNumber: '101001234567',
        dateReceived: '03/15/2026',
        locationType: 'Business',
        complaintType: 'Animals and Pests / Rats',
        methodReceived: '311',
        address: '1234 Mission St, San Francisco, CA 94103',
        crossStreet: '8th St',
        assignedInspector: 'Maya Chen',
        complaintDetails: 'Rat sightings behind restaurant dumpsters at night.',
        complaintNotes: '3/16/26: Spoke with kitchen manager.\n3/20/26: Verified bait stations installed.',
      },
      SYNTHETIC_TEAM,
      '2026-04-10',
    );

    assert.equal(draftFields.complaintId, '9-112569');
    assert.equal(draftFields.dateReceived, '2026-03-15');
    assert.equal(draftFields.zipCode, '94103');
    assert.equal(matchedInspectorId, 'staff-2');
    assert.equal(parsedDatedNotes.length, 2);
    assert.equal(extractedFieldCount, 11);

    const classified = classifyParsedPdfItem({ draftFields });
    assert.equal(classified.status, 'ready');
    assert.deepEqual(classified.missingRequired, []);
    assert.equal(classified.duplicateComplaintId, null);

    // Ensure no complainant PII keys exist on the draft object.
    const keys = Object.keys(draftFields).join(' ').toLowerCase();
    assert.equal(keys.includes('complainant'), false);
  });

  it('leaves the complaint type blank unless the PDF names one', () => {
    assert.equal(createEmptyDraftFields().complaintType, '');
    assert.equal(draftFieldsFromParsedPdf({ complaintId: '9-112569', address: '1234 Mission St' }, [], '2026-12-24').draftFields.complaintType, '');
    assert.equal(draftFieldsFromParsedPdf({ complaintType: 'Animals and Pests / Mice' }, [], '2026-12-24').draftFields.complaintType, 'Mice');
  });

  it('flags an existing Complaint ID in the app as duplicate regardless of case or whitespace', () => {
    const { draftFields } = draftFieldsFromParsedPdf(
      {
        complaintId: '  hhvc-420151 ',
        address: '450 Gough St',
        assignedInspector: 'Alex Rivera',
        complaintDetails: 'Burrows in planter strip.',
      },
      SYNTHETIC_TEAM,
      '2026-04-10',
    );

    const existing = new Map<string, ExistingComplaintMatch>([
      [normalizeComplaintIdKey('HHVC-420151'), { recordId: 'rec_existing_1', complaintId: 'HHVC-420151' }],
    ]);

    const classified = classifyParsedPdfItem({ draftFields, existingInApp: existing });
    assert.equal(classified.status, 'duplicate');
    assert.equal(classified.duplicateSource, 'app');
    assert.equal(classified.duplicateComplaintId, 'HHVC-420151');
    assert.equal(classified.duplicateRecordId, 'rec_existing_1');
  });

  it('flags missing required fields (including unmatched inspector) as needs_review', () => {
    const { draftFields, matchedInspectorId } = draftFieldsFromParsedPdf(
      {
        complaintId: '420199',
        address: '',
        assignedInspector: 'Unknown Inspector',
        complaintDetails: '',
      },
      SYNTHETIC_TEAM,
      '2026-04-10',
    );

    assert.equal(matchedInspectorId, null);
    assert.equal(draftFields.parsedInspectorName, 'Unknown Inspector');

    const classified = classifyParsedPdfItem({ draftFields });
    assert.equal(classified.status, 'needs_review');
    assert.deepEqual(classified.missingRequired, ['Address', 'Assigned Inspector', 'Complaint Details']);
  });

  it('flags invalid Complaint ID format as missing Complaint ID', () => {
    const draft = createEmptyDraftFields();
    draft.complaintId = 'bad id with spaces!';
    draft.address = '700 Polk St';
    draft.assignedInspectorId = 'staff-1';
    draft.complaintDetails = 'Rats seen near alley.';

    const classified = classifyParsedPdfItem({ draftFields: draft });
    assert.equal(classified.status, 'needs_review');
    assert.deepEqual(classified.missingRequired, ['Complaint ID']);
  });

  it('marks parse failures as error while still computing missingRequired', () => {
    const classified = classifyParsedPdfItem({
      draftFields: createEmptyDraftFields(),
      parseFailed: true,
    });
    assert.equal(classified.status, 'error');
    assert.deepEqual(classified.missingRequired, [
      'Complaint ID',
      'Address',
      'Assigned Inspector',
      'Complaint Details',
    ]);
  });
});

describe('reclassifyBatchQueue, summarizeBatchQueue & batchStatusLabel', () => {
  function makeItem(id: string, overrides: Partial<BatchQueueItem>): BatchQueueItem {
    return {
      ...createQueuedBatchItem({ id, fileName: `${id}.pdf`, fileKind: 'pdf', fileSizeBytes: 500_000 }),
      ...overrides,
    };
  }

  it('flags intra-batch duplicates and clears duplicate status if the earlier item is skipped', () => {
    const cleanDraft = {
      ...createEmptyDraftFields(),
      complaintId: '420500',
      address: '900 Valencia St',
      assignedInspectorId: 'staff-1',
      complaintDetails: 'Rat burrows next to tree well.',
    };

    const items: BatchQueueItem[] = [
      makeItem('first', { status: 'ready', extractedFieldCount: 5, draftFields: { ...cleanDraft } }),
      makeItem('second', { status: 'ready', extractedFieldCount: 5, draftFields: { ...cleanDraft } }),
    ];

    const classified = reclassifyBatchQueue(items, new Map());
    assert.equal(classified[0]?.status, 'ready');
    assert.equal(classified[1]?.status, 'duplicate');
    assert.equal(classified[1]?.duplicateSource, 'batch');
    assert.equal(batchStatusLabel(classified[1]!), 'Duplicate in batch');

    // Skipping the first file allows the second copy to become ready.
    const afterSkip = reclassifyBatchQueue(
      classified.map(item => (item.id === 'first' ? { ...item, status: 'skipped' } : item)),
      new Map(),
    );
    assert.equal(afterSkip[0]?.status, 'skipped');
    assert.equal(afterSkip[1]?.status, 'ready');
  });

  it('computes accurate queue summary counts and em-dash-free badge labels', () => {
    const items: BatchQueueItem[] = [
      makeItem('1', { status: 'reviewing' }),
      makeItem('2', { status: 'ready', extractedFieldCount: 7 }),
      makeItem('3', { status: 'ready', extractedFieldCount: 1 }),
      makeItem('4', { status: 'duplicate', duplicateSource: 'app' }),
      makeItem('5', { status: 'needs_review' }),
      makeItem('6', { status: 'error' }),
      makeItem('7', { status: 'created' }),
      makeItem('8', { status: 'skipped' }),
    ];

    const summary = summarizeBatchQueue(items);
    assert.equal(summary.total, 8);
    assert.equal(summary.reviewing, 1);
    assert.equal(summary.ready, 2);
    assert.deepEqual(summary.readyIds, ['2', '3']);
    assert.equal(summary.duplicate, 1);
    assert.equal(summary.needsReview, 1);
    assert.equal(summary.error, 1);
    assert.equal(summary.created, 1);
    assert.equal(summary.skipped, 1);
    assert.equal(summary.remaining, 6);

    const labels = items.map(batchStatusLabel);
    assert.deepEqual(labels, [
      'Reviewing',
      'Ready - 7 fields',
      'Ready - 1 field',
      'Already in app',
      'Needs review',
      "Couldn't read",
      'Created',
      'Skipped',
    ]);
    for (const label of labels) {
      assert.equal(label.includes('\u2014'), false, `Unexpected em dash in label: ${label}`);
    }
  });
});

describe('files waiting for their check', () => {
  const waiting = (id: string) => createQueuedBatchItem({ id, fileName: `${id}.pdf`, fileKind: 'pdf', fileSizeBytes: 10 });

  it('never counts one as ready, even with every field filled in', () => {
    const filled = { ...waiting('a'), draftFields: { ...createEmptyDraftFields(), complaintId: 'T-1', address: '1 Fable St', assignedInspectorId: 'u1', complaintDetails: 'Rats' } };
    const items = reclassifyBatchQueue([filled], {});
    assert.equal(items[0]?.status, 'queued');
    assert.deepEqual(summarizeBatchQueue(items).readyIds, []);
    assert.equal(batchStatusLabel(items[0]!), 'Check before upload');
  });
  it('sends a restored file back to its check unless it was already checked', () => {
    const skipped = { ...waiting('a'), status: 'skipped' as const };
    assert.equal(restoreSkippedItem(skipped, true).status, 'queued');
    assert.equal(restoreSkippedItem(skipped, false).status, 'needs_review');
  });
  it('uploads under a plain name of its own', () => {
    assert.match(uploadFileName('pdf'), /^complaint-[0-9a-f-]{36}\.pdf$/);
    assert.match(uploadFileName('image'), /^complaint-[0-9a-f-]{36}\.jpg$/);
    assert.notEqual(uploadFileName('pdf'), uploadFileName('pdf'));
  });
  it('goes on to the next file to check, then back to earlier ones', () => {
    const items = [waiting('a'), { ...waiting('b'), status: 'reviewing' as const }, waiting('c')];
    assert.equal(nextToCheck(items, 'b'), 'c');
    assert.equal(nextToCheck(items, 'c'), 'a');
    assert.equal(nextToCheck([waiting('a')], 'a'), null);
  });
});
