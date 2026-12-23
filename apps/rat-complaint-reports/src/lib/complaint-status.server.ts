import { sfDayOf } from './pestec-timing';

// Complaint status rules (spec 4.5), in one place so every write path follows them.
// A Closed complaint stays Closed until a person reopens it.

export type ComplaintStatus = 'Open' | 'Inspected' | 'No Activity' | 'Request Sent' | 'Closed';

/** Today in San Francisco, YYYY-MM-DD. Server clocks run in UTC, so never slice toISOString() for a day. */
export const sfToday = () => sfDayOf(new Date());

/**
 * After a technician records an inspection. Complaints are about rats, so finding only other pests is "No Activity",
 * unless rat activity was already logged on the complaint (`ratsBefore`).
 */
export function statusAfterInspection(current: string | null | undefined, found: 'rats' | 'no rats' | 'nothing', ratsBefore = false): ComplaintStatus {
  if (current === 'Closed') return 'Closed';
  if (found === 'rats') return 'Inspected';
  if (found === 'nothing' || !ratsBefore) return 'No Activity';
  return current === 'Request Sent' ? 'Request Sent' : 'Inspected';
}

/**
 * The fields to write when a person changes the status. Closing stamps Date Closed with today
 * (kept if one is already set, and editable after); reopening clears it.
 */
export function statusChange(next: ComplaintStatus, existingDateClosed: string | null | undefined) {
  if (next === 'Closed') return { status: next, dateClosed: existingDateClosed || sfToday() };
  return { status: next, dateClosed: null };
}
