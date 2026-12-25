// How a status is shown, in both apps. DESIGN.md ("Status badges") has the full rule.
//
// A pill is only for an exception: something wrong, late or off the normal path. It is white with a gray
// outline and dark text, so the words carry the meaning. A pill that asks for action (danger, caution) has a
// colored dot to draw the eye. A pill that only labels a record (info, test) has no dot.
// Everything else is text: a normal status in the usual text color, a finished one in gray.
//
// Which status gets which tone is decided in apps/rat-complaint-reports/src/lib/status.ts, not here.

/** The four tones that draw a pill. Every other tone is plain text. */
export const PILL_TONES = ['danger', 'caution', 'info', 'test'] as const;
export type PillTone = (typeof PILL_TONES)[number];
export type BadgeTone = PillTone | 'plain' | 'strong' | 'quiet';

export const isPillTone = (tone: BadgeTone): tone is PillTone => (PILL_TONES as readonly string[]).includes(tone);

/** Shape, spacing and type shared by every pill. Never wraps, so it stays one line in a table cell. */
export const PILL_BASE =
  'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border bg-pill px-2.5 py-0.5 text-xs font-semibold leading-tight text-pill-foreground';

// Text statuses sit in a line with other details. When another text status follows, a middle dot goes between them.
// The dot belongs to the one before it, so a line that wraps ends with the dot and the next line never starts with one.
const TEXT_BASE =
  "inline-flex items-center gap-1.5 text-sm leading-tight [&:has(+[data-badge=text])]:after:text-muted-foreground [&:has(+[data-badge=text])]:after:content-['·']";

export const BADGE_TONES: Record<BadgeTone, string> = {
  /** Wrong, late, failed or blocked. Red dot. */
  danger: `${PILL_BASE} border-pill-border`,
  /** Needs updating or a second look. Yellow dot with a dark ring. */
  caution: `${PILL_BASE} border-pill-border`,
  /** A label that asks for nothing, such as Backdated. No dot. */
  info: `${PILL_BASE} border-pill-border`,
  /** Test or demo only, never the real thing. No dot. The outline is solid, like every other pill. */
  test: `${PILL_BASE} border-pill-border`,
  /** A normal status: on its way, nothing to fix. */
  plain: `${TEXT_BASE} text-foreground`,
  /** A normal value people scan for, such as High activity. */
  strong: `${TEXT_BASE} font-semibold text-foreground`,
  /** Finished, closed or nothing to report. */
  quiet: `${TEXT_BASE} text-muted-foreground`,
};

/**
 * The dot inside a pill that asks for action. The yellow dot has a dark ring, so the two differ in shape as well
 * as color. A label pill (info, test) has no dot: it is a tag, not an alert.
 */
export const PILL_DOTS: Partial<Record<PillTone, string>> = {
  danger: 'h-2.5 w-2.5 shrink-0 rounded-full bg-pill-danger',
  caution: 'h-2.5 w-2.5 shrink-0 rounded-full border-2 border-pill-caution-ring bg-pill-caution',
};
