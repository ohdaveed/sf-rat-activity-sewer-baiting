import { highestLevel } from './activity-groups';
import { kindForPin, nearbyLocations, type LocationSummary, type NearbyLocation } from './locations';
import type { RepeatBasin } from './repeat-basins';

// Rules for the Review page that need no server: which tab opens, which records are from the demo,
// which location a pin is offered, and what a bulk send of treatment failure notices says afterwards.

export const REVIEW_SEVERITIES = ['all', 'High', 'Moderate'] as const;
export type ReviewSeverity = (typeof REVIEW_SEVERITIES)[number];

/** True when a location's highest activity level matches the selected severity chip. */
export const matchesSeverity = (levels: readonly (string | null | undefined)[], severity: ReviewSeverity): boolean =>
  severity === 'all' || highestLevel(levels.filter((level): level is string => Boolean(level))) === severity;

/** How many locations each severity chip would list. */
export const severityCounts = (locations: readonly (readonly (string | null | undefined)[])[]): Record<ReviewSeverity, number> =>
  Object.fromEntries(REVIEW_SEVERITIES.map(option => [option, locations.filter(levels => matchesSeverity(levels, option)).length])) as Record<ReviewSeverity, number>;

export const REVIEW_TABS = ['ready', 'location', 'failures', 'repeats'] as const;
export type ReviewTab = (typeof REVIEW_TABS)[number];

/** Links from other pages still use the headings the page had before it got tabs. */
const TAB_FOR_HEADING: Record<string, ReviewTab> = {
  'ready-to-send': 'ready',
  'needs-location': 'location',
  'treatment-failures': 'failures',
  'repeat-basins': 'repeats',
};

/** The tab the page opens on. A tab named in the link wins, then the pin the supervisor came for, then the first tab with work in it. */
export function openingTab({ tab, hash, cameForUnplaced, ready, needsLocation }: { tab?: ReviewTab; hash?: string; cameForUnplaced: boolean; ready: number; needsLocation: number }): ReviewTab {
  if (tab) return tab;
  const linked = TAB_FOR_HEADING[(hash ?? '').replace(/^#/, '')];
  if (linked) return linked;
  if (cameForUnplaced) return 'location';
  return ready === 0 && needsLocation > 0 ? 'location' : 'ready';
}

/** Records made for the demo start with DEMO or TEST: "DEMO 27 - Ocean Ave", "TEST DEMO …", "DEMO-SBR-2026-00012". */
export const isDemoText = (...values: Array<string | null | undefined>) => values.some(value => /^\s*(?:demo|test)\b/i.test(value ?? ''));

/** A pin is only offered a location this close. Farther ones are still in the full list. */
export const QUICK_MATCH_FEET = 100;

/**
 * The location a pin can be filed under with one tap: the nearest one of its own kind. A catch basin or
 * manhole is its own street spot, so the property beside it is never offered.
 */
export function quickMatch<T extends LocationSummary>(pin: { latitude: number | null; longitude: number | null; location: string; treatmentPoint: string }, locations: readonly T[]): NearbyLocation<T> | null {
  const kind = kindForPin({ location: pin.location, locationType: '', treatmentPoint: pin.treatmentPoint });
  return nearbyLocations(pin, locations).find(location => location.kind === kind && location.feet <= QUICK_MATCH_FEET) ?? null;
}

/** Pins with the closest match first, so the easy ones are cleared first. Pins with no match keep their order at the end. */
export function closestMatchFirst<T>(pins: readonly T[], feet: (pin: T) => number | null): T[] {
  return pins
    .map((pin, index) => ({ pin, index, feet: feet(pin) }))
    .sort((a, b) => (a.feet ?? Infinity) - (b.feet ?? Infinity) || a.index - b.index)
    .map(entry => entry.pin);
}

/** How a catch basin's failure shows on the Treatment failures list when it is also a repeat catch basin. */
export type RepeatMark = { times: number; confirmed: boolean };

/** One mark for each activity. A confirmed repeat wins over a possible one, then the higher count. */
export function repeatMarks(basins: readonly RepeatBasin[]): Map<string, RepeatMark> {
  const marks = new Map<string, RepeatMark>();
  for (const basin of basins) {
    for (const { activityId } of basin.sightings) {
      const current = marks.get(activityId);
      const better = !current || (basin.confirmed && !current.confirmed) || (basin.confirmed === current.confirmed && basin.times > current.times);
      if (better) marks.set(activityId, { times: basin.times, confirmed: basin.confirmed });
    }
  }
  return marks;
}

/** Each notice is its own email, so a bulk send is capped. */
export const MAX_BULK_NOTICES = 25;

/** What happened to one notice in a bulk send. 'error' means the app never got an answer. */
export type BulkOutcome = 'sent' | 'already_sent' | 'no_recipient' | 'send_failed' | 'test_inbox' | 'sent_not_saved' | 'error';

/** The notice didn't go out, so it stays ticked for another try. */
export const bulkFailed = (outcome: BulkOutcome) => outcome === 'send_failed' || outcome === 'error' || outcome === 'no_recipient';

export type BulkSummary = { tone: 'success' | 'warning' | 'error'; lines: string[] };

/** What to tell the supervisor after a bulk send. `untried` were ticked but never sent, because the send stopped first. */
export function bulkSummary(outcomes: readonly BulkOutcome[], untried = 0): BulkSummary {
  const count = (...kinds: BulkOutcome[]) => outcomes.filter(outcome => kinds.includes(outcome)).length;
  const reports = (number: number) => `${number} report${number === 1 ? '' : 's'}`;
  const sent = count('sent', 'already_sent');
  const test = count('test_inbox');
  const unsaved = count('sent_not_saved');
  const failed = count('send_failed', 'error');
  const noRecipient = count('no_recipient') > 0;
  const lines = [
    sent > 0 && `${reports(sent)} sent to Pestec.`,
    test > 0 && `${reports(test)} went to the test address, not to Pestec. Test mode is on, so ${test === 1 ? 'it still shows' : 'they still show'} as waiting.`,
    unsaved > 0 && `${reports(unsaved)} reached Pestec but still ${unsaved === 1 ? 'shows' : 'show'} as waiting, because the app couldn’t save ${unsaved === 1 ? 'it' : 'them'}. Sending again later updates ${unsaved === 1 ? 'it' : 'them'}, and Pestec may get a second copy.`,
    failed > 0 && `${reports(failed)} didn’t send. ${failed === 1 ? 'It is' : 'They are'} still ticked, so you can try again.`,
    noRecipient && 'Not sent: no Pestec email is saved. Add one in Settings, then send again.',
    untried > 0 && `${reports(untried)} not tried. ${untried === 1 ? 'It is' : 'They are'} still ticked.`,
  ].filter((line): line is string => Boolean(line));
  const tone = noRecipient || (failed > 0 && sent + test + unsaved === 0) ? 'error' : failed > 0 || unsaved > 0 || untried > 0 ? 'warning' : 'success';
  return { tone, lines };
}
