// HELD BACK IN ZITE (2026-12-24): David asked to copy everything to Zite "except the pills".
// So this file gives every tone the look badges had before the bordered pills: a 4px corner,
// no outline, and the app's own fills. The tone names and what uses them are unchanged, so the
// screens need no edits when the look changes again. DESIGN.md still describes the bordered pills.
// Which status gets which tone is decided in apps/rat-complaint-reports/src/lib/status.ts, not here.

/** Shape, spacing and type shared by every badge. Never wraps, so it stays one line in a table cell. */
export const BADGE_BASE =
  'inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-0.5 text-xs font-semibold leading-tight';

const QUIET = 'shadow-none border-transparent bg-muted text-muted-foreground';
const NOT_STARTED = 'shadow-none border-input bg-card text-foreground';
const HANDED_OFF = 'shadow-none border-transparent bg-secondary text-secondary-foreground';
const IN_PROGRESS = 'shadow-none border-transparent bg-primary/10 text-primary';
const NEEDS_ACTION = 'shadow-none border-transparent bg-accent text-accent-foreground';
const GOOD = 'shadow-none border-transparent bg-success-soft text-success';
const BAD = 'shadow-none border-transparent bg-destructive-soft text-destructive';

export const BADGE_TONES = {
  /** Not started, nothing to report, or a plain tag. */
  neutral: QUIET,
  /** Waiting on someone else, with nothing for staff to do yet. */
  outline: NOT_STARTED,
  /** An answer that can't be rated or isn't known. */
  unknown: 'shadow-none border-input bg-card text-muted-foreground',
  /** Sent or handed off. */
  info: HANDED_OFF,
  /** Low on a scale. */
  low: GOOD,
  /** Unfinished, or the middle of a scale. */
  caution: NEEDS_ACTION,
  /** Something staff have to act on. */
  urgent: NEEDS_ACTION,
  /** Test or demo only, never the real thing. */
  test: NEEDS_ACTION,
  /** High on a scale. */
  elevated: BAD,
  /** Failed, late or blocked. */
  danger: 'shadow-none border-transparent bg-destructive/10 text-destructive',
  /** The top of a scale: all the bait is gone. */
  critical: BAD,
  /** Waiting for a supervisor to look at it. */
  review: IN_PROGRESS,
  /** Finished and checked. */
  done: GOOD,
} as const;

export type BadgeTone = keyof typeof BADGE_TONES;

/** The full class list for a badge that isn't drawn with `<Badge>`, such as a plain `<span>`. */
export const badgeClass = (tone: BadgeTone) => `${BADGE_BASE} ${BADGE_TONES[tone]}`;
