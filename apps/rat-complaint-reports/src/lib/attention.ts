import { waitsForReview } from './activity-groups';
import { pestecTiming } from './pestec-timing';

// What is waiting for a supervisor, counted by the same rules as the Review and Requests pages. Client code imports this.

export type SentRequest = { sentToPestecAt: string; emailFirstOpenedAt: string; acknowledgedAt: string; pestecStatus: string; firstVisitDay: string; hasComplaint: boolean };
/** `late` counts a request once when it is overdue, not confirmed or both. */
export type RequestCounts = { overdue: number; notConfirmed: number; late: number; couldNotTreat: number; withoutComplaint: number };
export type WaitingCounts = { toReview: number; failures: number } & Omit<RequestCounts, 'withoutComplaint'>;

export function countRequests(rows: readonly SentRequest[], now: Date): RequestCounts {
  const counts: RequestCounts = { overdue: 0, notConfirmed: 0, late: 0, couldNotTreat: 0, withoutComplaint: 0 };
  for (const row of rows) {
    const { overdue, acknowledgementLate } = pestecTiming({ ...row, pestecVisits: row.firstVisitDay ? [{ dateResponded: row.firstVisitDay }] : [] }, now);
    const late = overdue || acknowledgementLate;
    const couldNotTreat = row.pestecStatus === 'Could not treat';
    if (overdue) counts.overdue += 1;
    if (acknowledgementLate) counts.notConfirmed += 1;
    if (late) counts.late += 1;
    if (couldNotTreat) counts.couldNotTreat += 1;
    // "Responded" means Pestec reported and the job isn't finished.
    if (!row.hasComplaint && (late || couldNotTreat || row.pestecStatus === 'Responded')) counts.withoutComplaint += 1;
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
