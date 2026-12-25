import { addDays } from './pestec-timing';

export const QUEUE_DATE_RANGES = ['all', '30', '90', '180', '365'] as const;
export type QueueDateRange = (typeof QUEUE_DATE_RANGES)[number];

export const QUEUE_DATE_RANGE_LABELS: Record<QueueDateRange, string> = {
  all: 'All dates',
  '30': 'Last 30 days',
  '90': 'Last 90 days',
  '180': 'Last 6 months',
  '365': 'Last 12 months',
};

export const QUEUE_DATE_SHORT_LABELS: Record<QueueDateRange, string> = {
  all: 'All',
  '30': 'Last 30d',
  '90': 'Last 90d',
  '180': 'Last 6mo',
  '365': 'Last 12mo',
};

export const QUEUE_SORT_FIELDS = ['dateReceived', 'complaintId', 'address', 'status'] as const;
export type QueueSortField = (typeof QUEUE_SORT_FIELDS)[number];

export const QUEUE_SORT_DIRS = ['asc', 'desc'] as const;
export type QueueSortDir = (typeof QUEUE_SORT_DIRS)[number];

export const QUEUE_LEGACY_SORTS = ['newest', 'oldest'] as const;
export type QueueLegacySort = (typeof QUEUE_LEGACY_SORTS)[number];

export const BULK_REASSIGN_MAX = 100;
export const BULK_CLOSE_MAX = 100;

export type ResolvedQueueSort = {
  sortBy: QueueSortField;
  sortDir: QueueSortDir;
};

/**
 * Inclusive San Francisco calendar-day cutoff (YYYY-MM-DD) for a queue date range preset,
 * or null when showing all dates.
 */
export function queueDateCutoff(today: string, dateRange?: QueueDateRange): string | null {
  if (!dateRange || dateRange === 'all') return null;
  const days = Number(dateRange);
  if (!Number.isFinite(days) || days <= 0) return null;
  return addDays(today, -(days - 1));
}

/**
 * Resolves explicit column sorting with backward compatibility for legacy `sort: 'newest' | 'oldest'`.
 */
export function resolveQueueSort(input: {
  sort?: QueueLegacySort;
  sortBy?: QueueSortField;
  sortDir?: QueueSortDir;
}): ResolvedQueueSort {
  if (input.sortBy) {
    const defaultDir: QueueSortDir =
      input.sortBy === 'dateReceived'
        ? input.sort === 'oldest'
          ? 'asc'
          : 'desc'
        : 'asc';
    return {
      sortBy: input.sortBy,
      sortDir: input.sortDir ?? defaultDir,
    };
  }
  return {
    sortBy: 'dateReceived',
    sortDir: input.sortDir ?? (input.sort === 'oldest' ? 'asc' : 'desc'),
  };
}

/** Next sort state when a user activates a sortable desktop table column header. */
export function nextColumnSort(current: ResolvedQueueSort, clicked: QueueSortField): ResolvedQueueSort {
  if (current.sortBy === clicked) {
    return {
      sortBy: clicked,
      sortDir: current.sortDir === 'asc' ? 'desc' : 'asc',
    };
  }
  return {
    sortBy: clicked,
    sortDir: clicked === 'dateReceived' ? 'desc' : 'asc',
  };
}

/** ARIA `aria-sort` value for a sortable table header column. */
export function ariaSortForColumn(
  active: ResolvedQueueSort,
  column: QueueSortField,
): 'ascending' | 'descending' | 'none' {
  if (active.sortBy !== column) return 'none';
  return active.sortDir === 'asc' ? 'ascending' : 'descending';
}

/**
 * Resolves the inspector ID filter for the queue.
 * An explicit inspector selection takes precedence; otherwise `who === 'mine'` filters to `userId`.
 */
export function resolveEffectiveInspectorId(input: {
  who: 'mine' | 'all';
  userId: string;
  inspectorId?: string;
}): string | null {
  const explicit = input.inspectorId?.trim();
  if (explicit) return explicit;
  return input.who === 'mine' ? input.userId : null;
}

/**
 * Only pin the signed-in user's complaints to the top in the default date-ordered view
 * without an explicit column sort or inspector filter.
 */
export function shouldPinOwnComplaintsFirst(input: {
  inspectorId?: string;
  sortBy?: QueueSortField;
}): boolean {
  return !input.inspectorId?.trim() && !input.sortBy;
}

/** Matches the SQL Needs Pin predicate. */
export { complaintNeedsPin } from './case-file-logic';

/** Deduplicates and trims complaint record IDs while preserving request order. */
export function dedupeComplaintIds(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of ids) {
    const id = raw.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}

export type BulkReassignPlan = {
  idsToUpdate: string[];
  skippedArchivedIds: string[];
  missingIds: string[];
  patch: {
    assignedInspector: [string];
    dateAssigned: string;
  };
};

/**
 * Plans a supervisor bulk reassignment: skips archived and missing records safely,
 * and builds the update payload for active complaints.
 */
export function planBulkReassign(
  requestedIds: readonly string[],
  existingRecords: ReadonlyArray<{ id: string; archived?: boolean | null }>,
  assignedInspectorId: string,
  today: string,
): BulkReassignPlan {
  const uniqueIds = dedupeComplaintIds(requestedIds);
  const byId = new Map(existingRecords.map(record => [record.id, record]));
  const idsToUpdate: string[] = [];
  const skippedArchivedIds: string[] = [];
  const missingIds: string[] = [];

  for (const id of uniqueIds) {
    const record = byId.get(id);
    if (!record) {
      missingIds.push(id);
      continue;
    }
    if (record.archived) {
      skippedArchivedIds.push(id);
      continue;
    }
    idsToUpdate.push(id);
  }

  return {
    idsToUpdate,
    skippedArchivedIds,
    missingIds,
    patch: {
      assignedInspector: [assignedInspectorId],
      dateAssigned: today,
    },
  };
}

/** Toggles one complaint ID in the current page selection set. */
export function toggleSelectedId(selected: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/** Selects every selectable ID on the page, or clears all of them when already selected. */
export function toggleSelectAllOnPage(selected: ReadonlySet<string>, pageIds: readonly string[]): Set<string> {
  if (!pageIds.length) return new Set();
  const allSelected = pageIds.every(id => selected.has(id));
  if (allSelected) {
    const next = new Set(selected);
    for (const id of pageIds) next.delete(id);
    return next;
  }
  const next = new Set(selected);
  for (const id of pageIds) next.add(id);
  return next;
}

/** Keeps only IDs that remain selectable on the current page. */
export function pruneSelectionToPage(selected: ReadonlySet<string>, pageIds: readonly string[]): Set<string> {
  if (!selected.size) return new Set();
  const visible = new Set(pageIds);
  const next = new Set<string>();
  for (const id of selected) {
    if (visible.has(id)) next.add(id);
  }
  return next;
}

/** Returns true when any queue filter deviates from the default view. */
export function hasActiveQueueFilters(input: {
  q: string;
  status: string;
  inspectorId?: string;
  dateRange?: QueueDateRange;
  needsPinOnly?: boolean;
}): boolean {
  return Boolean(
    input.q.trim()
    || input.status !== 'Active'
    || input.inspectorId?.trim()
    || (input.dateRange && input.dateRange !== 'all')
    || input.needsPinOnly,
  );
}

/** Returns true when any queue filter OR sort order deviates from the default Active + Newest view. */
export function hasDirtyQueueControls(input: {
  q: string;
  status: string;
  inspectorId?: string;
  dateRange?: QueueDateRange;
  needsPinOnly?: boolean;
  activeSort: ResolvedQueueSort;
}): boolean {
  const nonDefaultSort = input.activeSort.sortBy !== 'dateReceived' || input.activeSort.sortDir !== 'desc';
  return hasActiveQueueFilters(input) || nonDefaultSort;
}

/** Formats the header count chip beside the Complaints heading (e.g. "2 active", "5 open", "4 matching"). */
export function formatQueueCountPill(total: number, status: string): string {
  if (status === 'Active') return `${total} active`;
  if (status === 'Open') return `${total} open`;
  if (status === 'Closed') return `${total} closed`;
  return `${total} matching`;
}

/** Short visible explanation when Mark closed is disabled in the bulk bar, or null when enabled. */
export function describeDisabledBulkClose(input: {
  closeableCount: number;
  alreadyClosedCount: number;
  unauthorizedCount: number;
}): string | null {
  if (input.closeableCount > 0) return null;
  if (input.unauthorizedCount === 0 && input.alreadyClosedCount > 0) return 'Already closed';
  if (input.unauthorizedCount > 0 && input.alreadyClosedCount === 0) return 'Assigned inspector only';
  return 'Already closed or unassigned to you';
}

export type BulkCloseCandidate = {
  id: string;
  archived?: boolean | null;
  status?: string | null;
  dateClosed?: string | null;
  assignedInspector?: string | string[] | null;
};

export type BulkClosePlan = {
  updates: Array<{ id: string; patch: { status: 'Closed'; dateClosed: string } }>;
  skippedArchivedIds: string[];
  skippedAlreadyClosedIds: string[];
  skippedUnauthorizedIds: string[];
  missingIds: string[];
};

/** True when the caller is permitted to close this complaint (supervisors: any non-archived; technicians: own assigned non-archived). */
export function canUserCloseComplaint(
  complaint: Pick<BulkCloseCandidate, 'archived' | 'assignedInspector'>,
  caller: { userId: string; isSupervisor: boolean },
): boolean {
  if (complaint.archived) return false;
  if (caller.isSupervisor) return true;
  return [complaint.assignedInspector ?? []].flat().includes(caller.userId);
}

/**
 * Plans a bulk close across selected complaints: skips missing, archived, unauthorized, and already-Closed records,
 * and preserves any existing `dateClosed` value when closing active rows.
 */
export function planBulkClose(
  requestedIds: readonly string[],
  existingRecords: readonly BulkCloseCandidate[],
  caller: { userId: string; isSupervisor: boolean },
  today: string,
): BulkClosePlan {
  const uniqueIds = dedupeComplaintIds(requestedIds);
  const byId = new Map(existingRecords.map(record => [record.id, record]));
  const updates: Array<{ id: string; patch: { status: 'Closed'; dateClosed: string } }> = [];
  const skippedArchivedIds: string[] = [];
  const skippedAlreadyClosedIds: string[] = [];
  const skippedUnauthorizedIds: string[] = [];
  const missingIds: string[] = [];

  for (const id of uniqueIds) {
    const record = byId.get(id);
    if (!record) {
      missingIds.push(id);
      continue;
    }
    if (record.archived) {
      skippedArchivedIds.push(id);
      continue;
    }
    if (!canUserCloseComplaint(record, caller)) {
      skippedUnauthorizedIds.push(id);
      continue;
    }
    if (record.status === 'Closed') {
      skippedAlreadyClosedIds.push(id);
      continue;
    }
    const existingClosed = record.dateClosed?.trim();
    updates.push({
      id,
      patch: {
        status: 'Closed',
        dateClosed: existingClosed || today,
      },
    });
  }

  return {
    updates,
    skippedArchivedIds,
    skippedAlreadyClosedIds,
    skippedUnauthorizedIds,
    missingIds,
  };
}
