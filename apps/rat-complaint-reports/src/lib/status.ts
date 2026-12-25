// One entry per status, shared by every screen in both apps. This is the only place that says which
// status gets which words and which tone. A pill tone (danger, caution, test) is only for an exception:
// something wrong, late or off the normal path. A normal status is `plain` text and a finished one is
// `quiet` gray text. packages/components/lib/badge-tones.ts draws them; DESIGN.md ("Status badges") has the rule.
//
// The keys here are for the screen only. Stored values ("Responded", "76-100%", "Inspected") never change:
// each family has a function that turns the stored value into a key.
import type { BadgeTone } from '@project/components/lib/badge-tones';

export { BADGE_TONES, isPillTone, type BadgeTone } from '@project/components/lib/badge-tones';

/** Both go on `<Badge tone={spec.tone}>{spec.label}</Badge>`. */
export type BadgeSpec = { label: string; tone: BadgeTone };
const badge = (label: string, tone: BadgeTone): BadgeSpec => ({ label, tone });

// ── Delivery: did the request leave DPH? ─────────────────────────────────────────────────────────────

export type DeliveryStatus = 'not_sent' | 'sent' | 'needs_resend' | 'test_send';

export const DELIVERY_BADGES: Record<DeliveryStatus, BadgeSpec> = {
  not_sent: badge('Not sent', 'plain'),
  sent: badge('Sent to Pestec', 'plain'),
  // Pestec has an old version or no working link until it is sent again.
  needs_resend: badge('Needs resend', 'caution'),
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

// ── Requests list: the one status line a request gets ───────────────────────────────────────────────

/**
 * Words only the Requests list uses. Every row there is a request, so it never says "Sent to Pestec" beside
 * what Pestec is doing. `requestStatusLine` in baiting-logic.ts picks them; nothing here is a stored value.
 */
export const REQUEST_LINE_BADGES = {
  // Pestec confirmed receipt and has not reported yet. Nothing for DPH to do, so it is text.
  queued: badge('Queued with Pestec', 'plain'),
  // In place of "Awaiting Pestec" while the request has to be sent again: it is waiting on DPH, not on Pestec.
  update_pending: badge('Update pending', 'plain'),
  // Why it has to be sent again. An edit leaves Pestec the earlier version; a revoked link leaves them none.
  // Red, like Needs resend: until someone sends it, Pestec is working from the wrong thing or nothing.
  resend_edited: badge('Edited: resend', 'danger'),
  resend_no_link: badge('No link: resend', 'danger'),
} satisfies Record<string, BadgeSpec>;

// ── Pestec: where the contractor's work stands ───────────────────────────────────────────────────────

export type PestecStatus =
  | 'awaiting' | 'not_finished' | 'to_review' | 'completed'
  | 'could_not_treat' | 'overdue' | 'not_confirmed' | 'closed' | 'test_send';

export const PESTEC_BADGES: Record<PestecStatus, BadgeSpec> = {
  awaiting: badge('Awaiting Pestec', 'plain'),
  // Pestec reported, but points are still waiting: someone has to follow up.
  not_finished: badge('Not finished', 'caution'),
  to_review: badge('To review', 'plain'),
  completed: badge('Completed', 'quiet'),
  could_not_treat: badge('Could not treat', 'danger'),
  overdue: badge('Overdue', 'danger'),
  not_confirmed: badge('Not confirmed', 'danger'),
  closed: badge('Closed', 'quiet'),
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

/** The tone for a Pestec state. A state this file doesn't know is drawn as gray text. */
export const pestecTone = (state: string): BadgeTone => PESTEC_BADGES[pestecStatus(state) ?? 'closed'].tone;

/**
 * The badge for a Pestec state, in the words the app already uses: "Treated" stays "Treated" and a part-done
 * job reads "Partly treated". Use `PESTEC_BADGES` directly for a heading or a count, such as "3 to review".
 */
export const pestecBadge = (state: string, baited = false): BadgeSpec => badge(pestecStatusLabel(state, baited), pestecTone(state));

/** Whether Pestec baited anything on a request so far. */
export const someBaited = (visits: ReadonlyArray<{ locations: ReadonlyArray<{ treated: string }> }>) => visits.some(visit => visit.locations.some(row => row.treated === 'Baited'));

/** What Pestec did at one point: "Baited" is the job done, "Not baited" needs a second look. */
export const treatedTone = (treated: string): BadgeTone => (treated === 'Baited' ? 'quiet' : 'caution');

// ── PUR: is the pesticide in the state's Pesticide Use Report? ───────────────────────────────────────

export type PurStatus = 'pending' | 'needs_updating' | 'added';

export const PUR_BADGES: Record<PurStatus, BadgeSpec> = {
  pending: badge('Pending entry', 'plain'),
  needs_updating: badge('Needs updating', 'caution'),
  added: badge('Added to PUR', 'quiet'),
};

// ── Bait eaten: how much bait was gone, in words and as a chart color ────────────────────────────────

export type ActivityLevel = 'none' | 'low' | 'moderate' | 'high' | 'all_gone' | 'unrated';

/**
 * In a list, bait eaten is text: bold from 51% up, which is what the page counts as heavy bait take.
 * The chart keeps its colors. Grey, green, yellow, red, dark red: the same order as the map pins, and each
 * step is darker than the last. `fillHex` is the chart segment and `strokeHex` its 1px outline,
 * which keeps the pale fills visible on a white card. Charts need literal colors, so these are the one place
 * hex values are allowed outside index.css; DESIGN.md lists them.
 */
export const ACTIVITY_BADGES: Record<ActivityLevel, BadgeSpec & { fillHex: string; strokeHex: string }> = {
  none: { ...badge('None eaten', 'quiet'), fillHex: '#e2e8f0', strokeHex: '#94a3b8' },
  low: { ...badge('1–25% eaten', 'plain'), fillHex: '#86c9a6', strokeHex: '#1b674d' },
  moderate: { ...badge('26–50% eaten', 'plain'), fillHex: '#e0a81a', strokeHex: '#8a6500' },
  high: { ...badge('51–75% eaten', 'strong'), fillHex: '#c55236', strokeHex: '#8f3520' },
  all_gone: { ...badge('All gone', 'strong'), fillHex: '#7a2414', strokeHex: '#4a1508' },
  // White fill: draw it with a dashed outline or a hatch so it shows in print.
  unrated: { ...badge('Couldn’t rate', 'quiet'), fillHex: '#ffffff', strokeHex: '#64748b' },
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
 * The words for one stored "Bait eaten" answer. "76-100%" and "All gone" share a chart color but keep their
 * own words. The three answers that can't be rated all read "Couldn’t rate"; put the stored answer in `title`.
 */
export function baitEatenBadge(answer: string): BadgeSpec {
  const { label, tone } = ACTIVITY_BADGES[baitEatenLevel(answer)];
  return { label: answer === '76-100%' ? '76–100% eaten' : label, tone };
}

// ── Level: how much rat sign or how many mosquitoes staff saw (Low, Moderate, High) ──────────────────

const LEVEL_TONES: Record<string, BadgeTone> = { Low: 'plain', Moderate: 'plain', High: 'strong' };

/** A level is text, never a pill. High is bold so a supervisor can scan a list for it. No level is gray. */
export const levelTone = (level: string): BadgeTone => LEVEL_TONES[level] ?? 'quiet';

// ── Complaints ───────────────────────────────────────────────────────────────────────────────────────

/** Open, logged activity and a sent request are all on their way, so they are plain text. The rest are over. */
export function complaintStatusTone(status: string, archived = false): BadgeTone {
  if (archived) return 'quiet';
  switch (status) {
    case 'Open':
    case 'Inspected':
    case 'Request Sent': return 'plain';
    default: return 'quiet'; // No Activity, Closed
  }
}

/** The stored value stays "Inspected"; inspections live in another system, so people see "Activity logged". */
export const complaintStatusLabel = (status: string) => (status === 'Inspected' ? 'Activity logged' : status);

// ── Requests ─────────────────────────────────────────────────────────────────────────────────────────

/** A request with no activity observed was never going to Pestec, so it is gray. */
export const requestStatusTone = (status: string, activityObserved: boolean): BadgeTone =>
  activityObserved ? DELIVERY_BADGES[status === 'Sent to Pestec' ? 'sent' : 'not_sent'].tone : 'quiet';
