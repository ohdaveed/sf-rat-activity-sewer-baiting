// One badge per status, shared by every screen in both apps. This is the only place that says which
// status gets which label and color. The colors themselves are the twelve tones in
// packages/components/lib/badge-tones.ts; DESIGN.md ("Status badges") says what each tone means.
//
// The keys here are for the screen only. Stored values ("Responded", "76-100%", "Inspected") never change:
// each family has a function that turns the stored value into a key.
import { BADGE_TONES, badgeClass, type BadgeTone } from '@project/components/lib/badge-tones';

export { BADGE_BASE, BADGE_TONES, badgeClass, type BadgeTone } from '@project/components/lib/badge-tones';

/** `tone` goes on `<Badge tone>`; `className` is the full pill for a plain `<span>`. */
export type BadgeSpec = { label: string; tone: BadgeTone; className: string };
const badge = (label: string, tone: BadgeTone): BadgeSpec => ({ label, tone, className: badgeClass(tone) });

// ── Delivery: did the request leave DPH? ─────────────────────────────────────────────────────────────

export type DeliveryStatus = 'not_sent' | 'sent' | 'needs_resend' | 'test_send';

export const DELIVERY_BADGES: Record<DeliveryStatus, BadgeSpec> = {
  not_sent: badge('Not sent', 'neutral'),
  sent: badge('Sent to Pestec', 'info'),
  needs_resend: badge('Needs resend', 'danger'),
  // Dashed, so a test is never taken for a real send.
  test_send: badge('Test send', 'test'),
};

type Delivery = { status: string; sentToPestecAt?: string | null; demoSentAt?: string | null; needsResend?: boolean };

/**
 * A request's delivery state. A resend comes first, because Pestec then has an old version or no working link.
 * A test send went to a test address only, so the stored status is still "Not sent".
 */
export function deliveryStatus(request: Delivery): DeliveryStatus {
  if (request.needsResend) return 'needs_resend';
  if (request.status === 'Sent to Pestec') return 'sent';
  return request.demoSentAt && !request.sentToPestecAt ? 'test_send' : 'not_sent';
}

export const deliveryBadge = (request: Delivery) => DELIVERY_BADGES[deliveryStatus(request)];

// ── Pestec: where the contractor's work stands ───────────────────────────────────────────────────────

export type PestecStatus =
  | 'awaiting' | 'not_finished' | 'to_review' | 'completed'
  | 'could_not_treat' | 'overdue' | 'not_confirmed' | 'closed' | 'test_send';

export const PESTEC_BADGES: Record<PestecStatus, BadgeSpec> = {
  awaiting: badge('Awaiting Pestec', 'outline'),
  not_finished: badge('Not finished', 'caution'),
  to_review: badge('To review', 'review'),
  completed: badge('Completed', 'done'),
  // The app tracks these as well; the same tones carry them.
  could_not_treat: badge('Could not treat', 'danger'),
  overdue: badge('Overdue', 'danger'),
  not_confirmed: badge('Not confirmed', 'danger'),
  closed: badge('Closed', 'neutral'),
  test_send: badge('Test send', 'test'),
};

const PESTEC_KEYS: Record<string, PestecStatus> = {
  'Awaiting Pestec': 'awaiting',
  Responded: 'not_finished',
  Treated: 'completed',
  'Could not treat': 'could_not_treat',
  Overdue: 'overdue',
  'Not confirmed': 'not_confirmed',
  Closed: 'closed',
  'Test send': 'test_send',
};

/** The key for a stored Pestec status or one of the worked-out states (Overdue, Not confirmed, Test send). */
export const pestecStatus = (state: string): PestecStatus | null => PESTEC_KEYS[state] ?? null;

/** The stored value stays "Responded": Pestec reported, but points are still waiting. */
export const pestecStatusLabel = (status: string, baited = false) => (status === 'Responded' ? (baited ? 'Partly treated' : 'Not finished') : status);

/** The tone for a Pestec state. A state this file doesn't know is drawn as a plain grey tag. */
export const pestecTone = (state: string): BadgeTone => PESTEC_BADGES[pestecStatus(state) ?? 'closed'].tone;

/**
 * The badge for a Pestec state, in the words the app already uses: "Treated" stays "Treated" and a part-done
 * job reads "Partly treated". Use `PESTEC_BADGES` directly for a heading or a count, such as "3 to review".
 */
export const pestecBadge = (state: string, baited = false): BadgeSpec => badge(pestecStatusLabel(state, baited), pestecTone(state));

/** Whether Pestec baited anything on a request so far. */
export const someBaited = (visits: ReadonlyArray<{ locations: ReadonlyArray<{ treated: string }> }>) => visits.some(visit => visit.locations.some(row => row.treated === 'Baited'));

/** What Pestec did at one point: "Baited" or "Not baited". */
export const treatedTone = (treated: string): BadgeTone => (treated === 'Baited' ? 'done' : 'caution');

// ── PUR: is the pesticide in the state's Pesticide Use Report? ───────────────────────────────────────

export type PurStatus = 'pending' | 'needs_updating' | 'added' | 'invalid_epa';

export const PUR_BADGES: Record<PurStatus, BadgeSpec> = {
  pending: badge('Pending entry', 'neutral'),
  needs_updating: badge('Needs updating', 'urgent'),
  added: badge('Added to PUR', 'done'),
  invalid_epa: badge('Missing EPA Reg. #', 'danger'),
};

// ── Bait eaten: how much bait was gone, as a badge and as a chart color ──────────────────────────────

export type ActivityLevel = 'none' | 'low' | 'moderate' | 'high' | 'all_gone' | 'unrated';

/**
 * Cool to warm, so heavy bait take stands out. `fillHex` is the chart segment and `strokeHex` its 1px outline,
 * which keeps the pale fills visible on a white card. Charts need literal colors, so these are the one place
 * hex values are allowed outside index.css; DESIGN.md lists them.
 */
export const ACTIVITY_BADGES: Record<ActivityLevel, BadgeSpec & { fillHex: string; strokeHex: string }> = {
  none: { ...badge('None eaten', 'neutral'), fillHex: '#e2e8f0', strokeHex: '#94a3b8' },
  // Darker than first drawn (#bae6fd): beside "None eaten" the pale blue was too close to tell apart.
  low: { ...badge('1–25% eaten', 'low'), fillHex: '#38bdf8', strokeHex: '#0284c7' },
  moderate: { ...badge('26–50% eaten', 'caution'), fillHex: '#fcd34d', strokeHex: '#d97706' },
  // Darker than first drawn (#fdba74): beside the amber it was too close for people who can't see red and green apart.
  high: { ...badge('51–75% eaten', 'elevated'), fillHex: '#fb923c', strokeHex: '#ea580c' },
  all_gone: { ...badge('All gone', 'critical'), fillHex: '#e11d48', strokeHex: '#9f1239' },
  // White fill: draw it with a dashed outline or a hatch so it shows in print.
  unrated: { ...badge('Couldn’t rate', 'unknown'), fillHex: '#ffffff', strokeHex: '#64748b' },
};

/** Chart order, bottom to top. */
export const BAIT_EATEN_CHART_SERIES: ActivityLevel[] = ['none', 'low', 'moderate', 'high', 'all_gone', 'unrated'];

// Pestec picks one of nine answers. The last three say nothing about how much was eaten.
const BAIT_EATEN_KEYS: Record<string, ActivityLevel> = {
  'None eaten': 'none',
  '1-25%': 'low',
  '26-50%': 'moderate',
  '51-75%': 'high',
  '76-100%': 'all_gone',
  'All gone - station empty': 'all_gone',
  'Not eaten - bait spoiled': 'unrated',
  'Bait missing - station damaged or removed': 'unrated',
  'Could not check': 'unrated',
};

/** The level for a stored "Bait eaten" answer. Anything unknown counts as "couldn't rate". */
export const baitEatenLevel = (answer: string): ActivityLevel => BAIT_EATEN_KEYS[answer] ?? 'unrated';

/**
 * The badge for one stored "Bait eaten" answer. "76-100%" and "All gone" share a color but keep their own
 * words. The three answers that can't be rated all read "Couldn’t rate"; put the stored answer in `title`.
 */
export function baitEatenBadge(answer: string): BadgeSpec {
  const { label, tone, className } = ACTIVITY_BADGES[baitEatenLevel(answer)];
  return { label: answer === '76-100%' ? '76–100% eaten' : label, tone, className };
}

// ── Level: how much rat sign or how many mosquitoes staff saw (Low, Moderate, High) ──────────────────

const LEVEL_TONES: Record<string, BadgeTone> = { Low: 'low', Moderate: 'caution', High: 'elevated' };

/** Same ramp as bait eaten: Low is sky, Moderate amber, High orange. No level is a plain grey tag. */
export const levelTone = (level: string): BadgeTone => LEVEL_TONES[level] ?? 'neutral';

// ── Complaints ───────────────────────────────────────────────────────────────────────────────────────

/** Open waits to be started, logged activity waits for a supervisor, a sent request is with Pestec, the rest are over. */
export function complaintStatusTone(status: string, archived = false): BadgeTone {
  if (archived) return 'neutral';
  switch (status) {
    case 'Open': return 'outline';
    case 'Inspected': return 'review';
    case 'Request Sent': return 'info';
    default: return 'neutral'; // No Activity, Closed
  }
}

/** The stored value stays "Inspected"; inspections live in another system, so people see "Activity logged". */
export const complaintStatusLabel = (status: string) => (status === 'Inspected' ? 'Activity logged' : status);

// ── Class names, for badges that still pass `className` ──────────────────────────────────────────────

export const complaintStatusClass = (status: string, archived = false) => BADGE_TONES[complaintStatusTone(status, archived)];

/** A request with no activity observed was never going to Pestec, so it is a plain grey tag. */
export const requestStatusClass = (status: string, activityObserved: boolean) =>
  BADGE_TONES[activityObserved ? DELIVERY_BADGES[status === 'Sent to Pestec' ? 'sent' : 'not_sent'].tone : 'neutral'];

export const pestecStatusClass = (state: string) => BADGE_TONES[pestecTone(state)];

export const levelClass = (level: string) => BADGE_TONES[levelTone(level)];
