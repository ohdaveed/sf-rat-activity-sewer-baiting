import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  COCKROACH_CATCH_BASIN_TAG,
  MOSQUITO_LARVAE_CATCH_BASIN_TAG,
  baitingRequestsToCsv,
  encodeCatchBasinNotes,
  filterAndSortBaitingRows,
  findDuplicateBaitingMatches,
  haversineFeet,
  isDeletableRequest,
  normalizeLocationKey,
  normalizePestsWithCatchBasin,
  parseCatchBasinNotes,
  needsResend,
  resendReason,
  requestPestecLabel,
} from './baiting-logic';
import type { BaitingRequestListRow } from './baiting.types';
import { PESTEC_NOT_SENT, isTestSendOnly, requestListPestecLabel, requestStatusLine } from './baiting-logic';

describe('deleting a request', () => {
  it('allows requests Pestec never got, including test sends', () => {
    assert.equal(isDeletableRequest({ status: 'Not sent', sentToPestecAt: '' }), true);
    assert.equal(isDeletableRequest({ status: 'Not sent', sentToPestecAt: null }), true);
  });
  it('refuses requests that were sent, whichever field says so', () => {
    assert.equal(isDeletableRequest({ status: 'Sent to Pestec', sentToPestecAt: '' }), false);
    assert.equal(isDeletableRequest({ status: 'Not sent', sentToPestecAt: '2026-12-20T18:00:00Z' }), false);
  });
});

describe('catch-basin observation codec', () => {
  it('round-trips cockroaches, mosquito larvae, and user free text without duplicating tags', () => {
    const encoded = encodeCatchBasinNotes({
      cockroachesInCatchBasin: true,
      mosquitoLarvaeInCatchBasin: true,
      otherActivityNote: `${COCKROACH_CATCH_BASIN_TAG}\nHeavy roach activity near NE grate`,
    });
    assert.equal(
      encoded,
      `${COCKROACH_CATCH_BASIN_TAG}\n${MOSQUITO_LARVAE_CATCH_BASIN_TAG}\nHeavy roach activity near NE grate`,
    );

    const parsed = parseCatchBasinNotes(encoded);
    assert.equal(parsed.cockroachesInCatchBasin, true);
    assert.equal(parsed.mosquitoLarvaeInCatchBasin, true);
    assert.equal(parsed.otherActivityNote, 'Heavy roach activity near NE grate');
  });

  it('adds Cockroaches and Other pest into pestsObserved when catch-basin flags are checked', () => {
    const pests = normalizePestsWithCatchBasin(['Rats'], {
      cockroachesInCatchBasin: true,
      mosquitoLarvaeInCatchBasin: true,
    });
    assert.deepEqual(pests, ['Rats', 'Cockroaches', 'Other pest']);
  });
});

describe('duplicate baiting detection', () => {
  const existing = [
    {
      id: 'r1',
      requestNumber: 'SBR-2026-00010',
      locationOfSewer: 'Market St',
      crossStreet: '2nd St',
      complaintId: '420151',
      complaintIdEntered: '420151',
      dateActivityObserved: '2026-12-15',
      requestedByName: 'Alex Rivera',
      latitude: 37.7897,
      longitude: -122.4014,
    },
    {
      id: 'r2',
      requestNumber: 'SBR-2026-00001',
      locationOfSewer: 'Market St',
      crossStreet: '2nd St',
      complaintId: '420151',
      complaintIdEntered: '420151',
      dateActivityObserved: '2026-10-01', // older than 30 days
      requestedByName: 'Jordan Lee',
      latitude: 37.7897,
      longitude: -122.4014,
    },
  ];

  it('detects requests within 500 ft and ignores requests older than 30 days', () => {
    // ~73 ft north of r1
    assert.ok(haversineFeet(37.7897, -122.4014, 37.7899, -122.4014) < 150);
    const matches = findDuplicateBaitingMatches(
      { latitude: 37.7899, longitude: -122.4014 },
      existing,
      '2026-12-22',
    );
    assert.equal(matches.length, 1);
    assert.equal(matches[0].id, 'r1');
    assert.equal(matches[0].reason, 'distance');
    assert.ok((matches[0].distanceFeet ?? 999) <= 150);
    // ~400 ft away is still the same location; ~730 ft is not.
    assert.equal(findDuplicateBaitingMatches({ latitude: 37.7908, longitude: -122.4014 }, existing, '2026-12-22').length, 1);
    assert.equal(findDuplicateBaitingMatches({ latitude: 37.7917, longitude: -122.4014 }, existing, '2026-12-22').length, 0);
  });

  it('matches same Complaint ID case-insensitively and same intersection regardless of street order', () => {
    assert.equal(normalizeLocationKey('2nd St & Market St'), normalizeLocationKey('Market Street', '2nd Street'));

    const byComplaint = findDuplicateBaitingMatches({ complaintId: ' 420151 ' }, existing, '2026-12-22');
    assert.equal(byComplaint.length, 1);
    assert.equal(byComplaint[0].reason, 'complaint_id');

    const byIntersection = findDuplicateBaitingMatches(
      { location: '2nd St', crossStreet: 'Market St' },
      existing,
      '2026-12-22',
    );
    assert.equal(byIntersection.length, 1);
    assert.equal(byIntersection[0].reason, 'intersection');
  });
});

describe('filterAndSortBaitingRows and CSV export', () => {
  const sampleRows: BaitingRequestListRow[] = [
    {
      id: 'r1',
      requestNumber: 'SBR-2026-00011',
      locationOfSewer: '123 Market St',
      crossStreet: '2nd St',
      zipCode: '94105',
      complaintRecordId: 'c1',
      complaintId: '420151',
      complaintIdEntered: '420151',
      observedRodentActivity: ['Burrows', 'Droppings'],
      pestsObserved: ['Rats', 'Cockroaches', 'Other pest'],
      otherActivity: `${COCKROACH_CATCH_BASIN_TAG}\n${MOSQUITO_LARVAE_CATCH_BASIN_TAG}`,
      otherActivityNote: '',
      cockroachesInCatchBasin: true,
      mosquitoLarvaeInCatchBasin: true,
      activityLevel: 'High',
      treeWellsWithActivity: 2,
      catchBasinsWithActivity: 1,
      requestedById: 'u1',
      loggedByIds: [],
      requestedByName: 'Alex Rivera',
      dateActivityObserved: '2026-12-20',
      status: 'Sent to Pestec',
      pestecStatus: 'Awaiting Pestec', baited: false, overdue: false, acknowledgementLate: false, acknowledged: false,
      sentToPestecAt: '2026-12-20T18:00:00Z',
      demoSentAt: '',
      lastEditedAt: '2026-12-21T10:00:00Z',
      needsResend: true,
      pestecLinkExpiresAt: '2027-04-19',
      latitude: 37.7897,
      longitude: -122.4014,
      createdAt: '2026-12-20T17:55:00Z',
    },
    {
      id: 'r2',
      requestNumber: 'SBR-2026-00012',
      locationOfSewer: '=HYPERLINK("bad") Valencia St',
      crossStreet: '16th St',
      zipCode: '94103',
      complaintRecordId: '',
      complaintId: '',
      complaintIdEntered: '420999',
      observedRodentActivity: ['Gnawing'],
      pestsObserved: ['Rats'],
      otherActivity: '',
      otherActivityNote: '',
      cockroachesInCatchBasin: false,
      mosquitoLarvaeInCatchBasin: false,
      activityLevel: 'Low',
      treeWellsWithActivity: null,
      catchBasinsWithActivity: null,
      requestedById: 'u2',
      loggedByIds: [],
      requestedByName: 'Jordan Lee',
      dateActivityObserved: '2026-12-21',
      status: 'Not sent',
      pestecStatus: '', baited: false, overdue: false, acknowledgementLate: false, acknowledged: false,
      sentToPestecAt: '',
      demoSentAt: '',
      lastEditedAt: '',
      needsResend: false,
      pestecLinkExpiresAt: '',
      latitude: 37.7652,
      longitude: -122.4219,
      createdAt: '2026-12-21T12:00:00Z',
    },
  ];

  it('sorts by Activity Level rank (High > Moderate > Low) and filters by Needs resend and Pestec status', () => {
    const byLevelDesc = filterAndSortBaitingRows(
      sampleRows,
      { who: 'all', q: '', status: 'All', pestecStatus: 'All', sign: '', level: '', tech: '', range: 'all', sortBy: 'activityLevel', sortDir: 'desc' },
      'u1',
      '2026-12-22',
    );
    assert.deepEqual(byLevelDesc.map(r => r.id), ['r1', 'r2']);

    const needsResendOnly = filterAndSortBaitingRows(
      sampleRows,
      { who: 'all', q: '', status: 'Needs resend', pestecStatus: 'All', sign: '', level: '', tech: '', range: 'all', sortBy: 'dateObserved', sortDir: 'desc' },
      'u1',
      '2026-12-22',
    );
    assert.deepEqual(needsResendOnly.map(r => r.id), ['r1']);

    const awaitingOnly = filterAndSortBaitingRows(
      sampleRows,
      { who: 'all', q: '', status: 'All', pestecStatus: 'Awaiting Pestec', sign: '', level: '', tech: '', range: 'all', sortBy: 'dateObserved', sortDir: 'desc' },
      'u1',
      '2026-12-22',
    );
    assert.deepEqual(awaitingOnly.map(r => r.id), ['r1']);
  });

  it('counts requests I sent or logged activity for as mine', () => {
    const [sent] = sampleRows;
    const rows = [{ ...sent!, id: 'sent' }, { ...sent!, id: 'logged', requestedById: 'u2', loggedByIds: ['u1'] }, { ...sent!, id: 'other', requestedById: 'u2', loggedByIds: ['u3'] }];
    const found = (extra: { who: 'mine' | 'all'; tech: string }) => filterAndSortBaitingRows(rows, { q: '', status: 'All', pestecStatus: 'All', sign: '', level: '', range: 'all', sortBy: 'dateObserved', sortDir: 'desc', ...extra }, 'u1', '2026-12-24').map(row => row.id).sort();
    assert.deepEqual(found({ who: 'mine', tech: '' }), ['logged', 'sent']);
    // The technician filter still means who sent it.
    assert.deepEqual(found({ who: 'all', tech: 'u1' }), ['sent']);
  });

  it('finds late requests by their late words, and still under Awaiting Pestec', () => {
    const [sent] = sampleRows;
    const rows = [
      { ...sent!, id: 'waiting' },
      { ...sent!, id: 'both', overdue: true, acknowledgementLate: true },
      { ...sent!, id: 'overdue', overdue: true },
      { ...sent!, id: 'unconfirmed', acknowledgementLate: true },
      { ...sent!, id: 'done', pestecStatus: 'Treated', baited: true },
    ];
    const found = (pestecStatus: 'Awaiting Pestec' | 'Overdue' | 'Not confirmed') => filterAndSortBaitingRows(rows, { who: 'all', q: '', status: 'All', pestecStatus, sign: '', level: '', tech: '', range: 'all', sortBy: 'dateObserved', sortDir: 'desc' }, 'u1', '2026-12-22').map(row => row.id);
    assert.deepEqual(found('Awaiting Pestec'), ['waiting', 'both', 'overdue', 'unconfirmed']);
    assert.deepEqual(found('Overdue'), ['both', 'overdue']);
    assert.deepEqual(found('Not confirmed'), ['both', 'unconfirmed']);
    assert.deepEqual(rows.map(requestPestecLabel), ['Awaiting Pestec', 'Overdue', 'Overdue', 'Not confirmed', 'Treated']);
  });

  it('finds test sends under Test send and under Not sent, and never under Sent to Pestec', () => {
    const [sent, plain] = sampleRows;
    const rows: BaitingRequestListRow[] = [
      sent!,
      plain!,
      { ...plain!, id: 'test', demoSentAt: '2026-12-22T18:00:00Z' },
      // Sent for real after a test: the test no longer shows.
      { ...sent!, id: 'both', needsResend: false, demoSentAt: '2026-12-19T18:00:00Z' },
    ];
    const found = (status: 'Sent to Pestec' | 'Not sent' | 'Test send') => filterAndSortBaitingRows(rows, { who: 'all', q: '', status, pestecStatus: 'All', sign: '', level: '', tech: '', range: 'all', sortBy: 'dateObserved', sortDir: 'asc' }, 'u1', '2026-12-22').map(row => row.id);
    assert.deepEqual(found('Test send'), ['test']);
    assert.deepEqual(found('Not sent').sort(), ['r2', 'test']);
    assert.deepEqual(found('Sent to Pestec').sort(), ['both', 'r1']);
    assert.deepEqual(rows.map(isTestSendOnly), [false, false, true, false]);
  });

  it('finds what is still to send under Waiting to send, without test sends that are treated or closed requests', () => {
    const [sent, plain] = sampleRows;
    const test = { ...plain!, demoSentAt: '2026-12-22T18:00:00Z' };
    const rows: BaitingRequestListRow[] = [
      sent!,
      plain!,
      { ...test, id: 'test' },
      { ...test, id: 'test-treated', pestecStatus: 'Treated' },
      { ...plain!, id: 'closed', pestecStatus: 'Closed' },
    ];
    const found = filterAndSortBaitingRows(rows, { who: 'all', q: '', status: 'Waiting to send', pestecStatus: 'All', sign: '', level: '', tech: '', range: 'all', sortBy: 'dateObserved', sortDir: 'asc' }, 'u1', '2026-12-22');
    assert.deepEqual(found.map(row => row.id).sort(), ['r2', 'test']);
  });

  it('never leaves Pestec status blank, and every word it shows is a filter that finds the row', () => {
    const [sent, plain] = sampleRows;
    const rows: BaitingRequestListRow[] = [
      plain!,
      { ...plain!, id: 'test', demoSentAt: '2026-12-22T18:00:00Z' },
      // A report came in through a test send's link.
      { ...plain!, id: 'test-reported', demoSentAt: '2026-12-22T18:00:00Z', pestecStatus: 'Treated', baited: true },
      // Sent before a status was saved.
      { ...sent!, id: 'sent-no-status', pestecStatus: '' },
      sent!,
    ];
    assert.deepEqual(rows.map(requestListPestecLabel), ['Not sent', 'Not sent', 'Treated', 'Awaiting Pestec', 'Awaiting Pestec']);
    const found = (pestecStatus: 'Not sent' | 'Awaiting Pestec' | 'Treated') => filterAndSortBaitingRows(rows, { who: 'all', q: '', status: 'All', pestecStatus, sign: '', level: '', tech: '', range: 'all', sortBy: 'dateObserved', sortDir: 'asc' }, 'u1', '2026-12-22').map(row => row.id);
    assert.deepEqual(found('Not sent').sort(), ['r2', 'test']);
    assert.deepEqual(found('Treated'), ['test-reported']);
    assert.deepEqual(found('Awaiting Pestec').sort(), ['r1', 'sent-no-status']);
    // A test send is never "Awaiting Pestec", and the CSV says the same as the screen.
    assert.equal(requestListPestecLabel(rows[1]!), PESTEC_NOT_SENT);
    assert.ok(baitingRequestsToCsv([rows[1]!]).includes(',Not sent,Not sent,No,'));
  });

  describe('the one status line a request gets in the Requests list', () => {
    // The sample's first row has mosquito larvae. These rows don't, so each test adds the pill it is about.
    const edited: BaitingRequestListRow = { ...sampleRows[0]!, mosquitoLarvaeInCatchBasin: false };
    const plain = sampleRows[1];
    const sent: BaitingRequestListRow = { ...edited, needsResend: false };
    const line = (row: BaitingRequestListRow) => { const { text, pills } = requestStatusLine(row); return [...text, ...pills]; };
    const words = (row: BaitingRequestListRow) => line(row).map(badge => badge.label);
    const tones = (row: BaitingRequestListRow) => line(row).map(badge => badge.tone);

    it('never says "Sent to Pestec" beside a Pestec status: the page is the list of requests', () => {
      assert.deepEqual(words(sent), ['Awaiting Pestec']);
      assert.deepEqual(tones(sent), ['plain']);
      assert.deepEqual(words({ ...sent, pestecStatus: '' }), ['Awaiting Pestec']);
    });
    it('says "Queued with Pestec" once Pestec confirmed receipt, with no pill', () => {
      assert.deepEqual(words({ ...sent, acknowledged: true }), ['Queued with Pestec']);
      assert.deepEqual(tones({ ...sent, acknowledged: true }), ['plain']);
    });
    it('keeps "Awaiting Pestec" beside a late pill, and shows one late word', () => {
      assert.deepEqual(words({ ...sent, overdue: true }), ['Awaiting Pestec', 'Overdue']);
      assert.deepEqual(tones({ ...sent, overdue: true }), ['plain', 'danger']);
      assert.deepEqual(words({ ...sent, acknowledgementLate: true }), ['Awaiting Pestec', 'Not confirmed']);
      assert.deepEqual(words({ ...sent, overdue: true, acknowledgementLate: true }), ['Awaiting Pestec', 'Overdue']);
      // Confirmed, but past the 14 days: late wins over queued.
      assert.deepEqual(words({ ...sent, acknowledged: true, overdue: true }), ['Awaiting Pestec', 'Overdue']);
    });
    it('never says a request is with Pestec while it has to be sent again', () => {
      assert.deepEqual(words(edited!), ['Update pending', 'Edited: resend']);
      assert.deepEqual(tones(edited!), ['plain', 'danger']);
      assert.deepEqual(words({ ...edited!, pestecLinkExpiresAt: '' }), ['Update pending', 'No link: resend']);
      assert.deepEqual(words({ ...edited!, acknowledged: true }), ['Update pending', 'Edited: resend']);
      assert.deepEqual(words({ ...edited!, overdue: true }), ['Update pending', 'Edited: resend', 'Overdue']);
    });
    it('keeps what Pestec reported when a reported request has to be sent again', () => {
      assert.deepEqual(words({ ...edited!, pestecStatus: 'Treated', baited: true }), ['Treated', 'Edited: resend']);
      assert.deepEqual(words({ ...edited!, pestecStatus: 'Responded' }), ['Edited: resend', 'Not finished']);
    });
    it('shows what Pestec reported as text when it is done and as a pill when it needs a look', () => {
      assert.deepEqual([words({ ...sent, pestecStatus: 'Treated', baited: true }), tones({ ...sent, pestecStatus: 'Treated', baited: true })], [['Treated'], ['quiet']]);
      assert.deepEqual([words({ ...sent, pestecStatus: 'Closed' }), tones({ ...sent, pestecStatus: 'Closed' })], [['Closed'], ['quiet']]);
      assert.deepEqual([words({ ...sent, pestecStatus: 'Responded' }), tones({ ...sent, pestecStatus: 'Responded' })], [['Not finished'], ['caution']]);
      assert.deepEqual(words({ ...sent, pestecStatus: 'Responded', baited: true }), ['Partly treated']);
      assert.deepEqual([words({ ...sent, pestecStatus: 'Could not treat' }), tones({ ...sent, pestecStatus: 'Could not treat' })], [['Could not treat'], ['danger']]);
    });
    it('says "Not sent" for a request that never went to Pestec, and marks a test send', () => {
      const test = { ...plain!, demoSentAt: '2026-12-22T18:00:00Z' };
      assert.deepEqual(words(plain!), ['Not sent']);
      assert.deepEqual([words(test), tones(test)], [['Not sent', 'Test send'], ['plain', 'test']]);
      // A report came in through a test send's link.
      assert.deepEqual(words({ ...test, pestecStatus: 'Treated', baited: true }), ['Not sent', 'Treated', 'Test send']);
      assert.deepEqual(words({ ...test, pestecStatus: 'Responded' }), ['Not sent', 'Test send', 'Not finished']);
    });
    it('gives text and pills apart, and every pill is an exception', () => {
      const rows = [sent, edited!, plain!, { ...sent, overdue: true }, { ...edited!, pestecStatus: 'Treated' }, { ...plain!, demoSentAt: '2026-12-22T18:00:00Z', pestecStatus: 'Treated' }];
      for (const row of rows) {
        const { text, pills } = requestStatusLine(row);
        assert.ok(text.every(badge => ['plain', 'quiet', 'strong'].includes(badge.tone)));
        assert.ok(pills.every(badge => ['danger', 'caution', 'info', 'test'].includes(badge.tone)));
      }
    });
    it('never says "Not sent" when the email may have gone out', () => {
      const { text, pills } = requestStatusLine({ ...plain!, needsResend: true });
      assert.deepEqual([...text, ...pills].map(badge => badge.label), ['Update pending', 'May be sent: resend']);
    });
    it('puts a test pill first, then the most pressing action', () => {
      const test = { ...plain!, demoSentAt: '2026-12-22T18:00:00Z' };
      assert.deepEqual(requestStatusLine({ ...test, pestecStatus: 'Could not treat' }).pills.map(badge => badge.label), ['Test send', 'Could not treat']);
      // Resend is ahead of late, and red is ahead of yellow.
      assert.deepEqual(requestStatusLine({ ...edited!, overdue: true }).pills.map(badge => badge.label), ['Edited: resend', 'Overdue']);
      assert.deepEqual(requestStatusLine({ ...edited!, acknowledgementLate: true }).pills.map(badge => badge.label), ['Edited: resend', 'Not confirmed']);
      assert.deepEqual(requestStatusLine({ ...sent, pestecStatus: 'Responded', mosquitoLarvaeInCatchBasin: true }).pills.map(badge => badge.label), ['Not finished', 'Mosquito larvae']);
    });
    it('shows two pills at most, and the rest as plain text after the status', () => {
      const three = requestStatusLine({ ...edited!, overdue: true, mosquitoLarvaeInCatchBasin: true });
      assert.deepEqual(three.pills.map(badge => badge.label), ['Edited: resend', 'Overdue']);
      assert.deepEqual(three.text.map(badge => [badge.label, badge.tone]), [['Update pending', 'plain'], ['Mosquito larvae', 'plain']]);
      // With a test pill there is room for one action.
      const test = requestStatusLine({ ...plain!, demoSentAt: '2026-12-22T18:00:00Z', pestecStatus: 'Responded', mosquitoLarvaeInCatchBasin: true });
      assert.deepEqual(test.pills.map(badge => badge.label), ['Test send', 'Not finished']);
      assert.deepEqual(test.text.map(badge => badge.label), ['Not sent', 'Mosquito larvae']);
      // The words that explain a status on hover stay with it when it becomes text.
      assert.equal(three.text[1]!.state, 'Mosquito larvae');
    });
    it('finds queued requests under "Queued with Pestec" and still under "Awaiting Pestec"', () => {
      const rows = [
        { ...sent, id: 'waiting' },
        { ...sent, id: 'queued', acknowledged: true },
        { ...sent, id: 'queued-late', acknowledged: true, overdue: true },
        { ...edited!, id: 'queued-edited', acknowledged: true },
        { ...sent, id: 'done', acknowledged: true, pestecStatus: 'Treated', baited: true },
      ];
      const found = (pestecStatus: 'Awaiting Pestec' | 'Queued with Pestec') => filterAndSortBaitingRows(rows, { who: 'all', q: '', status: 'All', pestecStatus, sign: '', level: '', tech: '', range: 'all', sortBy: 'dateObserved', sortDir: 'desc' }, 'u1', '2026-12-22').map(row => row.id);
      assert.deepEqual(found('Queued with Pestec'), ['queued']);
      assert.deepEqual(found('Awaiting Pestec'), ['waiting', 'queued', 'queued-late', 'queued-edited']);
    });
    it('sorts by status in the order a request moves: not sent, to resend, awaiting, queued, reported, closed', () => {
      const rows = [
        { ...sent, id: 'closed', pestecStatus: 'Closed' },
        { ...sent, id: 'treated', pestecStatus: 'Treated', baited: true },
        { ...sent, id: 'queued', acknowledged: true },
        { ...sent, id: 'not-finished', pestecStatus: 'Responded' },
        { ...edited!, id: 'resend' },
        { ...sent, id: 'awaiting' },
        { ...plain!, id: 'not-sent' },
        { ...sent, id: 'could-not', pestecStatus: 'Could not treat' },
      ];
      const sorted = (sortDir: 'asc' | 'desc') => filterAndSortBaitingRows(rows, { who: 'all', q: '', status: 'All', pestecStatus: 'All', sign: '', level: '', tech: '', range: 'all', sortBy: 'status', sortDir }, 'u1', '2026-12-22').map(row => row.id);
      assert.deepEqual(sorted('asc'), ['not-sent', 'resend', 'awaiting', 'queued', 'not-finished', 'could-not', 'treated', 'closed']);
      assert.deepEqual(sorted('desc'), ['closed', 'treated', 'could-not', 'not-finished', 'queued', 'awaiting', 'resend', 'not-sent']);
    });
  });

  it('exports formula-safe CSV with catch-basin flags and zero complainant columns', () => {
    const csv = baitingRequestsToCsv(sampleRows);
    assert.ok(csv.includes('Catch Basin Observations'));
    assert.ok(csv.includes('Cockroaches in catch basin; Mosquito larvae in catch basin'));
    assert.ok(csv.includes(`"'=HYPERLINK(""bad"") Valencia St"`));
    assert.equal(/complainant/i.test(csv), false);
  });
  it('keeps a longitude as a number', () => {
    const csv = baitingRequestsToCsv([{ ...sampleRows[0]!, latitude: 37.75, longitude: -122.42 }]);
    assert.ok(csv.trimEnd().endsWith(',37.75,-122.42'));
  });
});

describe('why a sent request needs sending again', () => {
  it('says edited while the link Pestec has still works', () => {
    assert.equal(resendReason({ status: 'Sent to Pestec', needsResend: true, pestecLinkExpiresAt: '2027-04-19' }), 'edited');
  });
  it('says no link once the link was revoked, edited or not', () => {
    assert.equal(resendReason({ status: 'Sent to Pestec', needsResend: true, pestecLinkExpiresAt: '' }), 'no_link');
    assert.equal(resendReason({ status: 'Sent to Pestec', needsResend: true, pestecLinkExpiresAt: null }), 'no_link');
    assert.equal(resendReason({ status: 'Sent to Pestec', needsResend: true }), 'no_link');
  });

  it('says the send was not saved on a request that isn’t marked as sent, with a link or without', () => {
    assert.equal(resendReason({ status: 'Not sent', needsResend: true, pestecLinkExpiresAt: '2027-04-19' }), 'not_saved');
    assert.equal(resendReason({ status: 'Not sent', needsResend: true }), 'not_saved');
  });
  it('never asks to resend a closed request', () => {
    assert.equal(needsResend({ needsResend: true, pestecStatus: 'Closed' }), false);
    assert.equal(needsResend({ needsResend: true, pestecStatus: 'Awaiting Pestec' }), true);
    assert.equal(needsResend({ needsResend: null, pestecStatus: '' }), false);
  });
  it('says nothing for a request that is up to date', () => {
    assert.equal(resendReason({ status: 'Sent to Pestec', needsResend: false, pestecLinkExpiresAt: '2027-04-19' }), null);
    assert.equal(resendReason({ status: 'Sent to Pestec', needsResend: false, pestecLinkExpiresAt: '' }), null);
  });
});
