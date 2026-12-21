import { sfDayOf } from './pestec-timing';

// Complaint status rules (spec 4.5), in one place so every write path follows them.
// A Closed complaint stays Closed until a person reopens it.

export type ComplaintStatus = 'Open' | 'Inspected' | 'No Activity' | 'Request Sent' | 'Closed';

/** Today in San Francisco, YYYY-MM-DD. Server clocks run in UTC, so never slice toISOString() for a day. */
export const sfToday = () => sfDayOf(new Date());

/** After a technician records an inspection. */
export function statusAfterInspection(current: string | null | undefined, noActivity: boolean): ComplaintStatus {
  if (current === 'Closed') return 'Closed';
  return noActivity ? 'No Activity' : 'Inspected';
}

/** After a linked baiting request is emailed to Pestec: Request Sent, unless already Closed. */
export function statusAfterPestecSend(current: string | null | undefined): ComplaintStatus {
  return current === 'Closed' ? 'Closed' : 'Request Sent';
}

/**
 * The fields to write when a person changes the status. Closing stamps Date Closed with today
 * (kept if one is already set, and editable after); reopening clears it.
 */
export function statusChange(next: ComplaintStatus, existingDateClosed: string | null | undefined) {
  if (next === 'Closed') return { status: next, dateClosed: existingDateClosed || sfToday() };
  return { status: next, dateClosed: null };
}
