import { waitsForReview } from './activity-groups';
import { pestecTiming } from './pestec-timing';

// What is waiting for a supervisor, counted by the same rules as the Review and Requests pages. Client code imports this.

/** `unreviewed` counts the request's reports not marked Reviewed. */
export type CountedRequest = { sentToPestecAt: string; emailFirstOpenedAt: string; acknowledgedAt: string; pestecStatus: string; firstVisitDay: string; hasVisit: boolean; unreviewed: number; hasComplaint: boolean };
/** `late` counts a request once when it is overdue, not confirmed or both. */
export type RequestCounts = { overdue: number; notConfirmed: number; late: number; couldNotTreat: number; withoutComplaint: number };
export type WaitingCounts = { toReview: number; failures: number } & Omit<RequestCounts, 'withoutComplaint'>;

export function countRequests(rows: readonly CountedRequest[], now: Date): RequestCounts {
  const counts: RequestCounts = { overdue: 0, notConfirmed: 0, late: 0, couldNotTreat: 0, withoutComplaint: 0 };
  for (const row of rows) {
    const { overdue, acknowledgementLate } = pestecTiming({ ...row, pestecVisits: row.firstVisitDay ? [{ dateResponded: row.firstVisitDay }] : [] }, now);
    const sent = Boolean(row.sentToPestecAt);
    const done = row.pestecStatus === 'Treated' || row.pestecStatus === 'Closed';
    // The lines in the email are only about requests Pestec has and hasn't finished.
    const open = sent && !done;
    const late = open && (overdue || acknowledgementLate);
    const couldNotTreat = open && row.pestecStatus === 'Could not treat';
    if (open && overdue) counts.overdue += 1;
    if (open && acknowledgementLate) counts.notConfirmed += 1;
    if (late) counts.late += 1;
    if (couldNotTreat) counts.couldNotTreat += 1;
    // The complaint queue's rule (queue-pestec.server.ts) for one request. A report, or a status of Responded on a sent
    // request, means Pestec reported and the job isn't finished.
    const unfinished = late || (!done && (row.hasVisit || couldNotTreat || (sent && row.pestecStatus === 'Responded')));
    if (!row.hasComplaint && (unfinished || row.unreviewed > 0)) counts.withoutComplaint += 1;
  }
  return counts;
}

/** A location with several pins is one thing to review. A pin with no location counts on its own. */
export function countToReview(spots: ReadonlyArray<Parameters<typeof waitsForReview>[0] & { locationRecordId: string }>): number {
  const waiting = spots.filter(waitsForReview);
  const locations = new Set(waiting.map(spot => spot.locationRecordId).filter(Boolean));
  return locations.size + waiting.filter(spot => !spot.locationRecordId).length;
}

/** The number beside Review. Nothing waiting shows nothing. */
export const countLabel = (count: number) => (count <= 0 ? '' : count > 99 ? '99+' : String(count));

/** For requests the complaint queue can't list. Empty when there are none. */
export const withoutComplaintText = (count: number) =>
  count === 0 ? '' : count === 1 ? '1 request with no complaint also needs attention.' : `${count} requests with no complaint also need attention.`;
