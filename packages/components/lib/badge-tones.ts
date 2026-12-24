// The look of every badge in both apps: one bordered pill, in the tones below.
// Colors are the `tone-*` tokens in each app's index.css, built from the app's SF.gov colors.
// DESIGN.md says what each tone means. A color means the same thing on a status and on a scale:
// green is fine, yellow is worth a look, red is bad. So `low` looks like `done` and `elevated` like `danger`.
// Which status gets which tone is decided in apps/rat-complaint-reports/src/lib/status.ts, not here.

/** Shape, spacing and type shared by every badge. Never wraps, so it stays one line in a table cell. */
export const BADGE_BASE =
  'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold leading-tight';

export const BADGE_TONES = {
  /** Not started, nothing to report, or a plain tag. */
  neutral: 'border-tone-neutral-border bg-tone-neutral text-tone-neutral-foreground',
  /** Waiting on someone else, with nothing for staff to do yet. */
  outline: 'border-tone-neutral-border bg-card text-tone-neutral-foreground',
  /** An answer that can't be rated or isn't known. Dashed. */
  unknown: 'border-dashed border-tone-neutral-border-strong bg-card text-tone-neutral-foreground-soft',
  /** Sent or handed off. */
  info: 'border-tone-info-border bg-tone-info text-tone-info-foreground',
  /** Low on a scale. Looks like `done`. */
  low: 'border-tone-done-border bg-tone-done text-tone-done-foreground',
  /** Unfinished, or a moderate level. */
  caution: 'border-tone-caution-border bg-tone-caution text-tone-caution-foreground',
  /** Something staff have to act on. The full SF yellow, as on counts in the menu. */
  urgent: 'border-tone-caution-border-strong bg-tone-caution-strong text-tone-caution-foreground-strong',
  /** Test or demo only, never the real thing. Dashed. */
  test: 'border-dashed border-tone-caution-border-strong bg-tone-caution text-tone-caution-foreground',
  /** High on a scale. Looks like `danger`. */
  elevated: 'border-tone-danger-border bg-tone-danger text-tone-danger-foreground',
  /** Failed, late or blocked. */
  danger: 'border-tone-danger-border bg-tone-danger text-tone-danger-foreground',
  /** The top of a scale: all the bait is gone. */
  critical: 'border-tone-danger-border-strong bg-tone-danger-strong text-tone-danger-foreground-strong',
  /** Waiting for a supervisor to look at it. */
  review: 'border-tone-review-border bg-tone-review text-tone-review-foreground',
  /** Finished and checked. */
  done: 'border-tone-done-border bg-tone-done text-tone-done-foreground',
} as const;

export type BadgeTone = keyof typeof BADGE_TONES;

/** The full class list for a badge that isn't drawn with `<Badge>`, such as a plain `<span>`. */
export const badgeClass = (tone: BadgeTone) => `${BADGE_BASE} ${BADGE_TONES[tone]}`;
