// One colour per status, shared by every screen.
// Amber (accent) means someone needs to act; teal means work is under way or handed off;
// grey means nothing more is needed.
const NEEDS_ACTION = 'shadow-none border-transparent bg-accent text-accent-foreground';
const IN_PROGRESS = 'shadow-none border-transparent bg-primary/10 text-primary';
const HANDED_OFF = 'shadow-none border-transparent bg-secondary text-secondary-foreground';
const DONE = 'shadow-none border-transparent bg-muted text-muted-foreground';

export function complaintStatusClass(status: string, archived = false) {
  if (archived) return DONE;
  switch (status) {
    case 'Open': return NEEDS_ACTION;
    case 'Inspected': return IN_PROGRESS;
    case 'Request Sent': return HANDED_OFF;
    default: return DONE; // No Activity, Closed
  }
}

export function requestStatusClass(status: string, activityObserved: boolean) {
  if (!activityObserved) return DONE;
  return status === 'Sent to Pestec' ? HANDED_OFF : NEEDS_ACTION;
}

/** The stored value stays "Inspected"; inspections live in another system, so people see "Activity logged". */
export const complaintStatusLabel = (status: string) => (status === 'Inspected' ? 'Activity logged' : status);

/** Whether Pestec baited anything on a request so far. */
export const someBaited = (visits: ReadonlyArray<{ locations: ReadonlyArray<{ treated: string }> }>) => visits.some(visit => visit.locations.some(row => row.treated === 'Baited'));

/** The stored value stays "Responded": Pestec reported, but points are still waiting. */
export const pestecStatusLabel = (status: string, baited = false) => (status === 'Responded' ? (baited ? 'Partly treated' : 'Not finished') : status);
