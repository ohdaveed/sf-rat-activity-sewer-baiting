import { sfDayOf } from './pestec-timing';

// Complaint status rules (spec 4.5), in one place so every write path follows them.
// A Closed complaint stays Closed until a person reopens it.

export type ComplaintStatus = 'Open' | 'Inspected' | 'No Activity' | 'Request Sent' | 'Closed';

/** Today in San Francisco, YYYY-MM-DD. Server clocks run in UTC, so never slice toISOString() for a day. */
export const sfToday = () => sfDayOf(new Date());

/**
 * After a technician logs activity on a complaint. Anything found, rats or another pest, makes it "Inspected", which
 * people see as "Activity logged". "Nothing found" is No Activity, unless it was saved without signal and something
 * newer reached the complaint first (`overtaken`): then the status stands.
 */
export function statusAfterInspection(current: string | null | undefined, found: 'activity' | 'nothing', { overtaken = false } = {}): ComplaintStatus {
  if (current === 'Closed') return 'Closed';
  if (found === 'activity') return 'Inspected';
  return overtaken && current ? (current as ComplaintStatus) : 'No Activity';
}

/**
 * The fields to write when a person changes the status. Closing stamps Date Closed with today
 * (kept if one is already set, and editable after); reopening clears it.
 */
export function statusChange(next: ComplaintStatus, existingDateClosed: string | null | undefined) {
  if (next === 'Closed') return { status: next, dateClosed: existingDateClosed || sfToday() };
  return { status: next, dateClosed: null };
}
