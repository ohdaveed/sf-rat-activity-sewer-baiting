import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ariaSortForColumn,
  canUserCloseComplaint,
  complaintNeedsPin,
  dedupeComplaintIds,
  describeDisabledBulkClose,
  formatQueueCountPill,
  hasActiveQueueFilters,
  hasDirtyQueueControls,
  nextColumnSort,
  planBulkClose,
  planBulkReassign,
  pruneSelectionToPage,
  QUEUE_DATE_SHORT_LABELS,
  queueDateCutoff,
  resolveEffectiveInspectorId,
  resolveQueueSort,
  shouldPinOwnComplaintsFirst,
  toggleSelectAllOnPage,
  toggleSelectedId,
} from './queue-triage';

describe('queueDateCutoff', () => {
  it('returns null for all dates or omitted range', () => {
    assert.equal(queueDateCutoff('2026-12-22', 'all'), null);
    assert.equal(queueDateCutoff('2026-12-22', undefined), null);
  });

  it('computes inclusive SF calendar cutoffs across month and year boundaries', () => {
    assert.equal(queueDateCutoff('2026-12-22', '30'), '2026-11-23');
    assert.equal(queueDateCutoff('2026-12-22', '90'), '2026-09-24');
    assert.equal(queueDateCutoff('2026-12-22', '180'), '2026-06-26');
    assert.equal(queueDateCutoff('2026-12-22', '365'), '2025-12-23');
    assert.equal(queueDateCutoff('2026-03-01', '30'), '2026-01-31');
  });
});

describe('resolveQueueSort, nextColumnSort & ariaSortForColumn', () => {
  it('preserves backward compatibility with legacy newest/oldest sort', () => {
    assert.deepEqual(resolveQueueSort({}), { sortBy: 'dateReceived', sortDir: 'desc' });
    assert.deepEqual(resolveQueueSort({ sort: 'newest' }), { sortBy: 'dateReceived', sortDir: 'desc' });
    assert.deepEqual(resolveQueueSort({ sort: 'oldest' }), { sortBy: 'dateReceived', sortDir: 'asc' });
  });

  it('uses explicit sortBy and defaults non-date columns to ascending', () => {
    assert.deepEqual(resolveQueueSort({ sortBy: 'address' }), { sortBy: 'address', sortDir: 'asc' });
    assert.deepEqual(resolveQueueSort({ sortBy: 'complaintId', sortDir: 'desc' }), {
      sortBy: 'complaintId',
      sortDir: 'desc',
    });
    assert.deepEqual(resolveQueueSort({ sortBy: 'status', sortDir: 'asc' }), {
      sortBy: 'status',
      sortDir: 'asc',
    });
    assert.deepEqual(resolveQueueSort({ sortBy: 'dateReceived' }), {
      sortBy: 'dateReceived',
      sortDir: 'desc',
    });
  });

  it('toggles active column direction and picks sensible defaults when switching columns', () => {
    const start = { sortBy: 'dateReceived' as const, sortDir: 'desc' as const };
    assert.deepEqual(nextColumnSort(start, 'dateReceived'), { sortBy: 'dateReceived', sortDir: 'asc' });
    assert.deepEqual(nextColumnSort(start, 'address'), { sortBy: 'address', sortDir: 'asc' });
    assert.deepEqual(nextColumnSort({ sortBy: 'address', sortDir: 'asc' }, 'address'), {
      sortBy: 'address',
      sortDir: 'desc',
    });
    assert.deepEqual(nextColumnSort({ sortBy: 'status', sortDir: 'asc' }, 'dateReceived'), {
      sortBy: 'dateReceived',
      sortDir: 'desc',
    });
  });

  it('maps active sort state to aria-sort values', () => {
    assert.equal(ariaSortForColumn({ sortBy: 'dateReceived', sortDir: 'desc' }, 'dateReceived'), 'descending');
    assert.equal(ariaSortForColumn({ sortBy: 'address', sortDir: 'asc' }, 'address'), 'ascending');
    assert.equal(ariaSortForColumn({ sortBy: 'address', sortDir: 'asc' }, 'status'), 'none');
  });
});

describe('resolveEffectiveInspectorId, shouldPinOwnComplaintsFirst & complaintNeedsPin', () => {
  it('prioritizes explicit inspectorId over who=mine', () => {
    assert.equal(resolveEffectiveInspectorId({ who: 'mine', userId: 'u1' }), 'u1');
    assert.equal(resolveEffectiveInspectorId({ who: 'all', userId: 'u1' }), null);
    assert.equal(resolveEffectiveInspectorId({ who: 'mine', userId: 'u1', inspectorId: 'u2' }), 'u2');
    assert.equal(resolveEffectiveInspectorId({ who: 'all', userId: 'u1', inspectorId: '  u3  ' }), 'u3');
  });

  it('disables pinning user complaints first when explicit sortBy or inspectorId is active', () => {
    assert.equal(shouldPinOwnComplaintsFirst({}), true);
    assert.equal(shouldPinOwnComplaintsFirst({ inspectorId: 'u2' }), false);
    assert.equal(shouldPinOwnComplaintsFirst({ sortBy: 'address' }), false);
  });

  it('detects missing coordinates or Needs Pin geocodeStatus', () => {
    assert.equal(complaintNeedsPin({ latitude: null, longitude: -122.4, geocodeStatus: 'Mapped' }), true);
    assert.equal(complaintNeedsPin({ latitude: 0, longitude: 0, geocodeStatus: 'Mapped' }), true);
    assert.equal(complaintNeedsPin({ geocodeStatus: 'Mapped' }), true);
    assert.equal(complaintNeedsPin({ latitude: 37.77, longitude: null, geocodeStatus: 'Mapped' }), true);
    assert.equal(complaintNeedsPin({ latitude: 37.77, longitude: -122.4, geocodeStatus: 'Needs Pin' }), true);
    assert.equal(complaintNeedsPin({ latitude: 37.77, longitude: -122.4, geocodeStatus: 'Mapped' }), false);
  });
});

describe('dedupeComplaintIds & planBulkReassign', () => {
  it('trims, drops empties, and preserves first-seen order', () => {
    assert.deepEqual(dedupeComplaintIds([' c1 ', 'c2', 'c1', '', '  ', 'c3']), ['c1', 'c2', 'c3']);
  });

  it('updates active complaints, skips archived and missing records safely, and builds assignment patch', () => {
    const plan = planBulkReassign(
      ['c1', 'c2', 'c3', 'c2', 'missing-1'],
      [
        { id: 'c1', archived: false },
        { id: 'c2', archived: true },
        { id: 'c3', archived: null },
      ],
      'tech-9',
      '2026-12-22',
    );

    assert.deepEqual(plan.idsToUpdate, ['c1', 'c3']);
    assert.deepEqual(plan.skippedArchivedIds, ['c2']);
    assert.deepEqual(plan.missingIds, ['missing-1']);
    assert.deepEqual(plan.patch, {
      assignedInspector: ['tech-9'],
      dateAssigned: '2026-12-22',
    });
  });

  it('handles an all-archived selection with zero updates', () => {
    const plan = planBulkReassign(
      ['c1', 'c2'],
      [
        { id: 'c1', archived: true },
        { id: 'c2', archived: true },
      ],
      'tech-9',
      '2026-12-22',
    );

    assert.deepEqual(plan.idsToUpdate, []);
    assert.deepEqual(plan.skippedArchivedIds, ['c1', 'c2']);
  });
});

describe('page selection & active filter helpers', () => {
  it('toggles single rows, toggles all on page, and prunes stale IDs', () => {
    let sel = new Set<string>();
    sel = toggleSelectedId(sel, 'c1');
    assert.deepEqual([...sel], ['c1']);

    sel = toggleSelectAllOnPage(sel, ['c1', 'c2', 'c3']);
    assert.deepEqual([...sel].sort(), ['c1', 'c2', 'c3']);

    sel = toggleSelectAllOnPage(sel, ['c1', 'c2', 'c3']);
    assert.deepEqual([...sel], []);

    sel = new Set(['c1', 'c2', 'c9']);
    assert.deepEqual([...pruneSelectionToPage(sel, ['c2', 'c3'])], ['c2']);
  });

  it('detects when any queue filter is active', () => {
    assert.equal(hasActiveQueueFilters({ q: '', status: 'Active', dateRange: 'all', needsPinOnly: false }), false);
    assert.equal(hasActiveQueueFilters({ q: 'market', status: 'Active' }), true);
    assert.equal(hasActiveQueueFilters({ q: '', status: 'Open' }), true);
    assert.equal(hasActiveQueueFilters({ q: '', status: 'Active and closed' }), true);
    assert.equal(hasActiveQueueFilters({ q: '', status: 'Active', inspectorId: 'u2' }), true);
    assert.equal(hasActiveQueueFilters({ q: '', status: 'Active', dateRange: '30' }), true);
    assert.equal(hasActiveQueueFilters({ q: '', status: 'Active', needsPinOnly: true }), true);
  });

  it('detects dirty queue controls when either a filter or sort differs from default', () => {
    const defaultSort = { sortBy: 'dateReceived' as const, sortDir: 'desc' as const };
    assert.equal(
      hasDirtyQueueControls({ q: '', status: 'Active', dateRange: 'all', needsPinOnly: false, activeSort: defaultSort }),
      false,
    );
    assert.equal(
      hasDirtyQueueControls({
        q: '',
        status: 'Active',
        dateRange: 'all',
        needsPinOnly: false,
        activeSort: { sortBy: 'dateReceived', sortDir: 'asc' },
      }),
      true,
    );
    assert.equal(
      hasDirtyQueueControls({
        q: '',
        status: 'Active',
        dateRange: 'all',
        needsPinOnly: false,
        activeSort: { sortBy: 'complaintId', sortDir: 'asc' },
      }),
      true,
    );
    assert.equal(
      hasDirtyQueueControls({ q: '', status: 'Open', dateRange: 'all', needsPinOnly: false, activeSort: defaultSort }),
      true,
    );
  });

  it('formats compact date labels and header count pill text', () => {
    assert.equal(QUEUE_DATE_SHORT_LABELS.all, 'All');
    assert.equal(QUEUE_DATE_SHORT_LABELS['30'], 'Last 30d');
    assert.equal(QUEUE_DATE_SHORT_LABELS['365'], 'Last 12mo');

    assert.equal(formatQueueCountPill(2, 'Active'), '2 active');
    assert.equal(formatQueueCountPill(0, 'Active'), '0 active');
    assert.equal(formatQueueCountPill(5, 'Open'), '5 open');
    assert.equal(formatQueueCountPill(3, 'Closed'), '3 closed');
    assert.equal(formatQueueCountPill(4, 'Needs attention'), '4 matching');
    assert.equal(formatQueueCountPill(7, 'Active and closed'), '7 matching');
    assert.equal(formatQueueCountPill(1, 'Inspected'), '1 matching');
    assert.equal(formatQueueCountPill(2, 'Archived'), '2 matching');
  });
});

describe('canUserCloseComplaint & planBulkClose', () => {
  it('allows supervisors to close any active non-closed complaint while preserving existing dateClosed', () => {
    const plan = planBulkClose(
      ['c1', 'c2', 'c3', 'c4', 'c1', 'missing-1'],
      [
        { id: 'c1', archived: false, status: 'Open', dateClosed: null, assignedInspector: ['tech-2'] },
        { id: 'c2', archived: false, status: 'Request Sent', dateClosed: '2024-09-10', assignedInspector: [] },
        { id: 'c3', archived: true, status: 'Open', dateClosed: null, assignedInspector: ['tech-1'] },
        { id: 'c4', archived: false, status: 'Closed', dateClosed: '2026-12-01', assignedInspector: ['tech-1'] },
      ],
      { userId: 'sup-1', isSupervisor: true },
      '2026-12-25',
    );

    assert.deepEqual(plan.updates, [
      { id: 'c1', patch: { status: 'Closed', dateClosed: '2026-12-25' } },
      { id: 'c2', patch: { status: 'Closed', dateClosed: '2024-09-10' } },
    ]);
    assert.deepEqual(plan.skippedArchivedIds, ['c3']);
    assert.deepEqual(plan.skippedAlreadyClosedIds, ['c4']);
    assert.deepEqual(plan.skippedUnauthorizedIds, []);
    assert.deepEqual(plan.missingIds, ['missing-1']);
  });

  it('restricts technicians to closing only active complaints assigned to them', () => {
    const caller = { userId: 'tech-1', isSupervisor: false };
    assert.equal(canUserCloseComplaint({ archived: false, assignedInspector: ['tech-1'] }, caller), true);
    assert.equal(canUserCloseComplaint({ archived: false, assignedInspector: 'tech-1' }, caller), true);
    assert.equal(canUserCloseComplaint({ archived: false, assignedInspector: ['tech-2'] }, caller), false);
    assert.equal(canUserCloseComplaint({ archived: false, assignedInspector: [] }, caller), false);
    assert.equal(canUserCloseComplaint({ archived: true, assignedInspector: ['tech-1'] }, caller), false);

    const plan = planBulkClose(
      ['own', 'other', 'unassigned', 'archived-own', 'closed-own'],
      [
        { id: 'own', archived: false, status: 'Open', dateClosed: '', assignedInspector: ['tech-1'] },
        { id: 'other', archived: false, status: 'Open', dateClosed: null, assignedInspector: ['tech-2'] },
        { id: 'unassigned', archived: false, status: 'Open', dateClosed: null, assignedInspector: [] },
        { id: 'archived-own', archived: true, status: 'Open', dateClosed: null, assignedInspector: ['tech-1'] },
        { id: 'closed-own', archived: false, status: 'Closed', dateClosed: '2026-12-20', assignedInspector: ['tech-1'] },
      ],
      caller,
      '2026-12-25',
    );

    assert.deepEqual(plan.updates, [
      { id: 'own', patch: { status: 'Closed', dateClosed: '2026-12-25' } },
    ]);
    assert.deepEqual(plan.skippedUnauthorizedIds, ['other', 'unassigned']);
    assert.deepEqual(plan.skippedArchivedIds, ['archived-own']);
    assert.deepEqual(plan.skippedAlreadyClosedIds, ['closed-own']);
  });

  it('explains visibly why Mark closed is disabled for already-closed vs unauthorized selections', () => {
    assert.equal(
      describeDisabledBulkClose({ closeableCount: 1, alreadyClosedCount: 1, unauthorizedCount: 1 }),
      null,
    );
    assert.equal(
      describeDisabledBulkClose({ closeableCount: 0, alreadyClosedCount: 2, unauthorizedCount: 0 }),
      'Already closed',
    );
    assert.equal(
      describeDisabledBulkClose({ closeableCount: 0, alreadyClosedCount: 0, unauthorizedCount: 2 }),
      'Assigned inspector only',
    );
    assert.equal(
      describeDisabledBulkClose({ closeableCount: 0, alreadyClosedCount: 1, unauthorizedCount: 1 }),
      'Already closed or unassigned to you',
    );
  });
});
