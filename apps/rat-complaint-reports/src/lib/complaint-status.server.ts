import { sfDayOf } from './pestec-timing';

// Complaint status rules (spec 4.5), in one place so every write path follows them.
// A Closed complaint stays Closed until a person reopens it.

export type ComplaintStatus = 'Open' | 'Inspected' | 'No Activity' | 'Request Sent' | 'Closed';

/** Today in San Francisco, YYYY-MM-DD. Server clocks run in UTC, so never slice toISOString() for a day. */
export const sfToday = () => sfDayOf(new Date());

/**
 * After a technician records an inspection. Complaints are about rats, so finding only other pests is "No Activity",
 * unless rat activity was already logged on the complaint (`ratsBefore`). "Nothing found" is No Activity too, unless
 * it was saved without signal and something newer reached the complaint first (`overtaken`): then the status stands.
 */
export function statusAfterInspection(current: string | null | undefined, found: 'rats' | 'no rats' | 'nothing', { ratsBefore = false, overtaken = false } = {}): ComplaintStatus {
  if (current === 'Closed') return 'Closed';
  if (found === 'rats') return 'Inspected';
  if (found === 'nothing') return overtaken && current ? (current as ComplaintStatus) : 'No Activity';
  // Imports and the status menu can set these without any activity in the app, so they stand.
  if (current === 'Inspected' || current === 'Request Sent') return current;
  return ratsBefore ? 'Inspected' : 'No Activity';
}

/**
 * The fields to write when a person changes the status. Closing stamps Date Closed with today
 * (kept if one is already set, and editable after); reopening clears it.
 */
export function statusChange(next: ComplaintStatus, existingDateClosed: string | null | undefined) {
  if (next === 'Closed') return { status: next, dateClosed: existingDateClosed || sfToday() };
  return { status: next, dateClosed: null };
}
