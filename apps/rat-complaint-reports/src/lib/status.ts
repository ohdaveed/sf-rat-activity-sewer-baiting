// One entry per status, shared by every screen in both apps. This is the only place that says which
// status gets which words and which tone. A pill is only for an exception, in one of four tiers:
//   danger   urgent, act now        Overdue, Needs resend, Needs follow-up, Could not treat
//   caution  pending or incomplete  Not in PUR yet, Not confirmed, Not finished, Partly treated
//   info     a label, no action     Backdated
//   test     not the real thing     Test send, Test mode, Demo
// A normal status is `plain` text and a finished one is `quiet` gray text. `arrangeBadges` at the end of this
// file puts one record's statuses in order and keeps it to two pills.
// packages/components/lib/badge-tones.ts draws them; DESIGN.md ("Status badges") has the rule.
//
// The keys here are for the screen only. Stored values ("Responded", "76-100%", "Inspected") never change:
// each family has a function that turns the stored value into a key.
import { type LucideIcon } from 'lucide-react';
import type { BadgeTone } from '@project/components/lib/badge-tones';

export { BADGE_TONES, isPillTone, type BadgeTone } from '@project/components/lib/badge-tones';
import { isPillTone as isPill } from '@project/components/lib/badge-tones';

/** Both go on `<Badge tone={spec.tone}>{spec.label}</Badge>`. */
/** `icon` takes the place of the dot, for a pill that has to stand out from others with the same tone. */
export type BadgeSpec = { label: string; tone: BadgeTone; icon?: LucideIcon };
const badge = (label: string, tone: BadgeTone): BadgeSpec => ({ label, tone });

// ── Delivery: did the request leave DPH? ─────────────────────────────────────────────────────────────

export type DeliveryStatus = 'not_sent' | 'sent' | 'needs_resend' | 'test_send';

export const DELIVERY_BADGES: Record<DeliveryStatus, BadgeSpec> = {
  not_sent: badge('Not sent', 'plain'),
  sent: badge('Sent to Pestec', 'plain'),
  // Pestec has an old version or no working link until it is sent again.
  needs_resend: badge('Needs resend', 'danger'),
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
  // The app couldn't save whether the first email went out, so Pestec may or may not have the request.
  resend_not_saved: badge('May be sent: resend', 'danger'),
  // Seen in the catch basin by DPH. It goes in a Treatment Failure Notice, so it is a second look, not late.
  mosquito_larvae: badge('Mosquito larvae', 'caution'),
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
  // Pestec has not said it got the request. It turns into Overdue once the deadline passes.
  not_confirmed: badge('Not confirmed', 'caution'),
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

export type PurStatus = 'pending' | 'blocked' | 'added';

export const PUR_BADGES: Record<PurStatus, BadgeSpec> = {
  pending: badge('Not in PUR yet', 'caution'),
  blocked: badge('Missing EPA Reg. No.', 'danger'),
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

// ── Treatment site identity ─────────────────────────────────────────────────────────────────────────

export function treatmentSiteStatusBadge(status: string): BadgeSpec {
  if (status === 'Verified') return badge('Verified', 'quiet');
  if (status === 'Retired') return badge('Retired', 'quiet');
  if (status === 'Provisional') return badge('Provisional', 'plain');
  return badge('Identity not recorded', 'caution');
}
export const treatmentSiteFollowUpBadge = badge('Needs attention', 'caution');
export function followUpAssignmentBadge(status:string,overdue:boolean,ready:boolean):BadgeSpec {
  if(status==='Completed'||status==='Cancelled')return badge(status,'quiet');
  if(overdue)return badge('Overdue','danger');
  if(ready)return badge('Ready for review','caution');
  if(status==='Open'||status==='In progress')return badge(status,'plain');
  return badge('Status not recorded','caution');
}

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

// ── Labels that are not a step in any workflow ───────────────────────────────────────────────────

/** Entered after the fact. A label, not a problem, so it has no dot. */
export const BACKDATED_BADGE = badge('Backdated', 'info');

/** A supervisor flagged a Pestec visit: something is still to do. */
export const NEEDS_FOLLOW_UP_BADGE = badge('Needs follow-up', 'danger');

// ── One record, several statuses: the order, and at most two pills ───────────────────────────────

/** The most pills one record shows. The rest become plain text. */
export const MAX_PILLS = 2;

/**
 * Which action comes first when a record has more than one, most pressing first. Every red status is ahead of
 * every yellow one. A status that isn't listed goes after the listed ones of its color.
 */
export const ACTION_ORDER = [
  'Needs resend', 'Edited: resend', 'No link: resend', 'May be sent: resend', 'Could not treat', 'Overdue', 'Needs follow-up',
  'Not finished', 'Not in PUR yet', 'Needs updating', 'Partly treated', 'Not confirmed',
  // Not in David's order. He asked for it under the two-pill limit, so it comes after everything he ranked.
  'Mosquito larvae',
] as const;

const actionRank = (spec: BadgeSpec) => {
  const listed = (ACTION_ORDER as readonly string[]).indexOf(spec.label);
  return (spec.tone === 'danger' ? 0 : 100) + (listed < 0 ? 99 : listed);
};

/**
 * Puts one record's statuses in the order they are drawn, left to right, and keeps it to two pills:
 * 1. A test label (Test send, Test mode, Demo) is always first and never hidden, so nobody acts on a test.
 * 2. Then the most pressing action: red before yellow, in `ACTION_ORDER`. Two actions fit when there is
 *    no test label, one when there is.
 * 3. A label such as Backdated is a pill only when no action is shown and a place is left.
 * Whatever doesn't fit is returned in `text`, after the statuses that were text already, to be drawn as plain text.
 */
export function arrangeBadges<T extends BadgeSpec>(specs: ReadonlyArray<T | null | undefined | false>): { pills: T[]; text: T[] } {
  const all = specs.filter((spec): spec is T => Boolean(spec));
  const tests = all.filter(spec => spec.tone === 'test');
  const actions = all.filter(spec => spec.tone === 'danger' || spec.tone === 'caution')
    .map((spec, index) => ({ spec, index }))
    .sort((a, b) => actionRank(a.spec) - actionRank(b.spec) || a.index - b.index)
    .map(item => item.spec);
  const labels = all.filter(spec => spec.tone === 'info');
  const shownActions = actions.slice(0, Math.max(0, MAX_PILLS - tests.length));
  const room = Math.max(0, MAX_PILLS - tests.length - shownActions.length);
  const shownLabels = shownActions.length ? [] : labels.slice(0, room);
  const pills = [...tests, ...shownActions, ...shownLabels];
  // What didn't fit keeps its words and anything else it carries, and is drawn as plain text.
  const demoted = [...actions, ...labels].filter(spec => !pills.includes(spec)).map(spec => ({ ...spec, tone: 'plain' as const }));
  return { pills, text: [...all.filter(spec => !isPill(spec.tone)), ...demoted] };
}
