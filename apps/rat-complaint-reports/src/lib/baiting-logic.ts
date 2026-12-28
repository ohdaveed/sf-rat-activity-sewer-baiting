import { serializeCsv } from './complaints-csv';
import { addDays, pestecLateWord } from './pestec-timing';
import { DELIVERY_BADGES, PESTEC_BADGES, REQUEST_LINE_BADGES, arrangeBadges, pestecBadge, pestecStatusLabel } from './status';
import type { BadgeSpec } from './status';
import type {
  BaitingListFilters,
  BaitingPest,
  BaitingRange,
  BaitingRequestListRow,
  BaitingSortDir,
  BaitingSortField,
  DuplicateBaitingMatch,
} from './baiting.types';
import { pestDetails, readPestDetails } from './pest-details';

export const COCKROACH_CATCH_BASIN_TAG = 'Catch basin: cockroaches observed';
export const MOSQUITO_LARVAE_CATCH_BASIN_TAG = 'Catch basin: mosquito larvae observed';
export const DUPLICATE_RADIUS_FEET = 500;
export const DUPLICATE_WINDOW_DAYS = 30;
export const BAITING_PAGE_SIZE = 25;

const EARTH_RADIUS_FEET = 20_902_231;

const ACTIVITY_LEVEL_RANK: Record<string, number> = {
  High: 3,
  Moderate: 2,
  Low: 1,
};

/** Whether Pestec has a request, or may have it. Test sends never reached Pestec. */
export const pestecMayHave = (request: DeliveryFields) => Boolean(request.sentToPestecAt || request.status === 'Sent to Pestec' || request.needsResend
  // Opened, confirmed or reported on with no test send: Pestec got the email, and saving that it was sent failed.
  || (!request.demoSentAt && (request.emailFirstOpenedAt || request.acknowledgedAt || request.firstPestecResponseAt)));
/** Once Pestec has a request, the record stays: a supervisor closes it with a reason. */
export const isDeletableRequest = (request: DeliveryFields) => !pestecMayHave(request);
type DeliveryFields = Partial<Record<'sentToPestecAt' | 'status' | 'demoSentAt' | 'emailFirstOpenedAt' | 'acknowledgedAt' | 'firstPestecResponseAt', string | null>> & { needsResend?: boolean | null };

export type CatchBasinFlags = {
  cockroachesInCatchBasin: boolean;
  mosquitoLarvaeInCatchBasin: boolean;
  otherActivityNote: string;
};

/** Parses structured catch-basin observation tags out of `otherActivity` without losing free-text notes. */
export function parseCatchBasinNotes(otherActivity: string | null | undefined): CatchBasinFlags {
  if (!otherActivity) {
    return { cockroachesInCatchBasin: false, mosquitoLarvaeInCatchBasin: false, otherActivityNote: '' };
  }
  let cockroachesInCatchBasin = false;
  let mosquitoLarvaeInCatchBasin = false;
  const remaining: string[] = [];

  for (const rawLine of otherActivity.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (lower === COCKROACH_CATCH_BASIN_TAG.toLowerCase()) {
      cockroachesInCatchBasin = true;
    } else if (lower === MOSQUITO_LARVAE_CATCH_BASIN_TAG.toLowerCase()) {
      mosquitoLarvaeInCatchBasin = true;
    } else {
      remaining.push(trimmed);
    }
  }

  return {
    cockroachesInCatchBasin,
    mosquitoLarvaeInCatchBasin,
    otherActivityNote: remaining.join('\n'),
  };
}

/** Encodes catch-basin flags plus optional user free text into `otherActivity` cleanly. */
export function encodeCatchBasinNotes(input: CatchBasinFlags): string {
  // Strip any existing marker lines from free text before re-appending so repeated saves stay idempotent.
  const cleaned = parseCatchBasinNotes(input.otherActivityNote).otherActivityNote;
  const lines: string[] = [];
  if (input.cockroachesInCatchBasin) lines.push(COCKROACH_CATCH_BASIN_TAG);
  if (input.mosquitoLarvaeInCatchBasin) lines.push(MOSQUITO_LARVAE_CATCH_BASIN_TAG);
  if (cleaned) lines.push(cleaned);
  return lines.join('\n');
}

/** What was recorded about each pest, one line each. Staff only: Pestec isn't sent these. */
/** `pesticide` has to be passed, because it isn't on the activity record: use `pesticideLines`, or undefined to say nothing. */
export function staffPestDetails(record: Parameters<typeof readPestDetails>[0] & { pesticide: unknown }, pests: readonly string[], otherActivity: string) {
  const tagged = parseCatchBasinNotes(otherActivity);
  const details = readPestDetails(record, pests, tagged.otherActivityNote);
  // Phones with the older form saved larvae only as a tag, with no life stage.
  const olderLarvae = tagged.mosquitoLarvaeInCatchBasin && !details.mosquitoLifeStage.length;
  return [...(olderLarvae ? ['Larvae in catch basin'] : []), ...pestDetails({ ...details, pests })];
}

/** Ensures `pestsObserved` stays aligned with the catch-basin observation toggles. */
export function normalizePestsWithCatchBasin(
  pests: readonly BaitingPest[],
  flags: { cockroachesInCatchBasin: boolean; mosquitoLarvaeInCatchBasin: boolean },
): BaitingPest[] {
  const next = new Set<BaitingPest>(pests);
  if (flags.cockroachesInCatchBasin) next.add('Cockroaches');
  if (flags.mosquitoLarvaeInCatchBasin) next.add('Other pest');
  return [...next];
}

/** Great-circle distance in feet between two WGS84 coordinates. */
export function haversineFeet(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2)
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * EARTH_RADIUS_FEET * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function normalizeStreetPart(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(street|st|avenue|ave|boulevard|blvd|drive|dr|way|place|pl|court|ct|road|rd|lane|ln)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Produces a canonical key for an intersection (order-independent) or street address. */
export function normalizeLocationKey(location: string, crossStreet = ''): string {
  const combined = crossStreet.trim() ? `${location} & ${crossStreet}` : location;
  const parts = combined
    .split(/\s*(?:&|\/|\band\b|\bat\b)\s*/i)
    .map(normalizeStreetPart)
    .filter(Boolean);
  if (!parts.length) return '';
  if (parts.length >= 2) {
    return parts.slice(0, 2).sort().join(' & ');
  }
  return parts[0];
}

export type DuplicateCandidate = {
  excludeId?: string;
  latitude?: number | null;
  longitude?: number | null;
  complaintId?: string;
  location?: string;
  crossStreet?: string;
};

export type ExistingBaitingSummary = {
  id: string;
  requestNumber: string;
  locationOfSewer: string;
  crossStreet: string;
  complaintId: string;
  complaintIdEntered: string;
  dateActivityObserved: string;
  requestedByName: string;
  latitude: number | null;
  longitude: number | null;
};

const isFiniteCoord = (lat: number | null | undefined, lng: number | null | undefined): boolean =>
  typeof lat === 'number'
  && typeof lng === 'number'
  && Number.isFinite(lat)
  && Number.isFinite(lng)
  && !(lat === 0 && lng === 0);

/** Finds recent (last 30 SF days) baiting requests within 500 ft or matching Complaint ID / intersection. */
export function findDuplicateBaitingMatches(
  candidate: DuplicateCandidate,
  existing: readonly ExistingBaitingSummary[],
  today: string,
): DuplicateBaitingMatch[] {
  const cutoff = addDays(today, -(DUPLICATE_WINDOW_DAYS - 1));
  const candidateComplaint = (candidate.complaintId ?? '').trim().toUpperCase();
  const candidateLocKey = normalizeLocationKey(candidate.location ?? '', candidate.crossStreet ?? '');
  const candidateHasIntersection = candidateLocKey.includes(' & ');
  const candidateHasGps = isFiniteCoord(candidate.latitude, candidate.longitude);

  const matches: DuplicateBaitingMatch[] = [];
  for (const row of existing) {
    if (candidate.excludeId && row.id === candidate.excludeId) continue;
    if (!row.dateActivityObserved || row.dateActivityObserved < cutoff) continue;

    const locationLabel = [row.locationOfSewer, row.crossStreet].filter(Boolean).join(' & ') || row.locationOfSewer;
    let distanceFeet: number | null = null;
    if (candidateHasGps && isFiniteCoord(row.latitude, row.longitude)) {
      distanceFeet = Math.round(
        haversineFeet(candidate.latitude as number, candidate.longitude as number, row.latitude as number, row.longitude as number),
      );
    }

    const rowComplaintIds = [row.complaintId, row.complaintIdEntered]
      .map(value => value.trim().toUpperCase())
      .filter(Boolean);

    if (distanceFeet !== null && distanceFeet <= DUPLICATE_RADIUS_FEET) {
      matches.push({
        id: row.id,
        requestNumber: row.requestNumber,
        location: locationLabel,
        dateObserved: row.dateActivityObserved,
        requestedByName: row.requestedByName,
        reason: 'distance',
        distanceFeet,
      });
      continue;
    }

    if (candidateComplaint && rowComplaintIds.includes(candidateComplaint)) {
      matches.push({
        id: row.id,
        requestNumber: row.requestNumber,
        location: locationLabel,
        dateObserved: row.dateActivityObserved,
        requestedByName: row.requestedByName,
        reason: 'complaint_id',
        distanceFeet,
      });
      continue;
    }

    const rowLocKey = normalizeLocationKey(row.locationOfSewer, row.crossStreet);
    if (candidateHasIntersection && rowLocKey && candidateLocKey === rowLocKey) {
      matches.push({
        id: row.id,
        requestNumber: row.requestNumber,
        location: locationLabel,
        dateObserved: row.dateActivityObserved,
        requestedByName: row.requestedByName,
        reason: 'intersection',
        distanceFeet,
      });
    }
  }

  return matches.sort((a, b) => {
    if (a.distanceFeet !== null && b.distanceFeet !== null && a.distanceFeet !== b.distanceFeet) {
      return a.distanceFeet - b.distanceFeet;
    }
    return b.dateObserved.localeCompare(a.dateObserved);
  });
}

function cutoffForRange(today: string, range: BaitingRange): string | null {
  if (range === 'all') return null;
  const days = Number(range);
  return Number.isFinite(days) && days > 0 ? addDays(today, -(days - 1)) : null;
}

export function compareBaitingRows(
  a: BaitingRequestListRow,
  b: BaitingRequestListRow,
  sortBy: BaitingSortField,
  sortDir: BaitingSortDir,
): number {
  const mult = sortDir === 'asc' ? 1 : -1;
  let cmp = 0;
  switch (sortBy) {
    case 'location':
      cmp = a.locationOfSewer.localeCompare(b.locationOfSewer);
      break;
    case 'activityLevel':
      cmp = (ACTIVITY_LEVEL_RANK[a.activityLevel] ?? 0) - (ACTIVITY_LEVEL_RANK[b.activityLevel] ?? 0);
      break;
    case 'status':
      cmp = requestStatusRank(a) - requestStatusRank(b);
      break;
    case 'requestedBy':
      cmp = a.requestedByName.localeCompare(b.requestedByName);
      break;
    case 'dateObserved':
    default:
      cmp = a.dateActivityObserved.localeCompare(b.dateActivityObserved);
      break;
  }
  if (cmp !== 0) return cmp * mult;
  return b.createdAt.localeCompare(a.createdAt);
}

/** What the Requests page shows for Pestec's side of a request: how it is late, or else its status. */
export const requestPestecLabel = (row: Pick<BaitingRequestListRow, 'overdue' | 'acknowledgementLate' | 'pestecStatus' | 'baited'>) =>
  pestecLateWord(row) ?? pestecStatusLabel(row.pestecStatus, row.baited);

/** A test send went to a test address only. It never counts as sent, so the request stays "Not sent". */
export const isTestSendOnly = (row: { demoSentAt?: string | null; sentToPestecAt?: string | null }) =>
  Boolean(row.demoSentAt && !row.sentToPestecAt);

/**
 * Still to send. A test send never counts as sent, but once it is treated or closed there is nothing left to send.
 * The Activity map, Review and the Requests list all count with this.
 */
export const waitsToSend = (row: { status?: string | null; pestecStatus?: string | null }) =>
  row.status !== 'Sent to Pestec' && row.pestecStatus !== 'Treated' && row.pestecStatus !== 'Closed';

/** Pestec's side of a request that has nothing from Pestec, because it never went to them. Test sends included. */
export const PESTEC_NOT_SENT = 'Not sent';

/**
 * Where a request stands with Pestec, for the Requests list. A saved status wins: a report can come in through
 * a test send's link. With none saved, a request that was sent is awaiting Pestec, and any other was never sent.
 */
export const requestPestecState = (row: Pick<BaitingRequestListRow, 'pestecStatus' | 'sentToPestecAt'>) =>
  row.pestecStatus || (row.sentToPestecAt ? 'Awaiting Pestec' : PESTEC_NOT_SENT);

/** The "Pestec status" of a row in the Requests list and its CSV. Never blank, and always a word the filter offers. */
export const requestListPestecLabel = (row: Pick<BaitingRequestListRow, 'overdue' | 'acknowledgementLate' | 'pestecStatus' | 'sentToPestecAt' | 'baited'>) =>
  pestecLateWord(row) ?? pestecStatusLabel(requestPestecState(row), row.baited);

type StatusLineRow = Pick<BaitingRequestListRow, 'status' | 'pestecStatus' | 'baited' | 'overdue' | 'acknowledgementLate' | 'acknowledged' | 'sentToPestecAt' | 'demoSentAt' | 'needsResend' | 'pestecLinkExpiresAt' | 'mosquitoLarvaeInCatchBasin'>;

/** A badge in a request's status line. `state` is the key for its hover text (`PESTEC_STATE_TITLE`). */
export type RequestLineBadge = BadgeSpec & { state: string };

const lineBadge = (spec: BadgeSpec, state: string = spec.label): RequestLineBadge => ({ ...spec, state });

/** Awaiting Pestec, on time, confirmed by Pestec, and nothing for DPH to send again. */
export const isQueuedWithPestec = (row: StatusLineRow) =>
  requestPestecState(row) === 'Awaiting Pestec' && row.acknowledged && !row.needsResend && !pestecLateWord(row);

/**
 * The one status line a request gets in the Requests list: `text` to read first, then `pills`.
 * One plain status says where the request is, and a pill shows only when someone has to act:
 * - on its way: "Awaiting Pestec", or "Queued with Pestec" once Pestec confirmed receipt. No pill.
 * - late: "Awaiting Pestec" and an Overdue or Not confirmed pill.
 * - to send again: "Update pending" and the resend pill. It never reads "Awaiting Pestec" then, because
 *   the request is waiting on DPH. What Pestec already reported stays, since that did happen.
 * - reported with work left (Not finished, Partly treated, Could not treat): the pill alone.
 * The page lists requests, so "Sent to Pestec" is not repeated beside these. Stored values never change.
 * `arrangeBadges` in status.ts orders the pills and keeps them to two: a test pill first, then the most
 * pressing action. Larvae seen in the catch basin counts as one of the row's pills. What doesn't fit is text.
 */
export function requestStatusLine(row: StatusLineRow): { text: RequestLineBadge[]; pills: RequestLineBadge[] } {
  const badges: RequestLineBadge[] = [];
  const reason = resendReason(row);
  const late = pestecLateWord(row);
  const state = requestPestecState(row);
  const sent = row.status === 'Sent to Pestec';
  // A report can come in through a test send's link, so an unsent request can have a Pestec status.
  // Not "Not sent" when the email may have gone out: the pill beside it says so.
  if (!sent) badges.push(lineBadge(reason ? REQUEST_LINE_BADGES.update_pending : DELIVERY_BADGES.not_sent));
  if (isTestSendOnly(row)) badges.push(lineBadge(DELIVERY_BADGES.test_send));
  if (reason) badges.push(lineBadge(REQUEST_LINE_BADGES[`resend_${reason}`]));
  if (late || state === 'Awaiting Pestec') {
    if (sent) badges.push(reason ? lineBadge(REQUEST_LINE_BADGES.update_pending) : isQueuedWithPestec(row) ? lineBadge(REQUEST_LINE_BADGES.queued) : lineBadge(PESTEC_BADGES.awaiting));
    if (late) badges.push(lineBadge(pestecBadge(late)));
  } else if (state === PESTEC_NOT_SENT) {
    // Saved as sent, with no send time and nothing from Pestec: say what is saved.
    if (sent) badges.push(lineBadge(DELIVERY_BADGES.sent));
  } else {
    badges.push(lineBadge(pestecBadge(state, row.baited), state));
  }
  if (row.mosquitoLarvaeInCatchBasin) badges.push(lineBadge(REQUEST_LINE_BADGES.mosquito_larvae));
  return arrangeBadges(badges);
}

// The order a request moves in, for sorting by status. It follows the words the list shows.
function requestStatusRank(row: BaitingRequestListRow) {
  // An unsent request reads "Not sent" first, even with a report from a test send's link.
  if (row.status !== 'Sent to Pestec') return 0;
  const state = pestecLateWord(row) ? 'Awaiting Pestec' : requestPestecState(row);
  switch (state) {
    case 'Awaiting Pestec': return row.needsResend ? 1 : isQueuedWithPestec(row) ? 3 : 2;
    case 'Responded': return 4;
    case 'Could not treat': return 5;
    case 'Treated': return 6;
    case 'Closed': return 7;
    default: return 2;
  }
}

// A late or queued request is still awaiting Pestec, so it is found under both.
function matchesPestecStatus(row: BaitingRequestListRow, wanted: BaitingListFilters['pestecStatus']) {
  if (wanted === 'All') return true;
  if (wanted === 'Queued with Pestec') return isQueuedWithPestec(row);
  if (wanted === 'Overdue') return row.overdue;
  if (wanted === 'Not confirmed') return row.acknowledgementLate;
  return requestPestecState(row) === wanted;
}

/** Filters and sorts baiting request rows consistently for both table paging and filtered CSV export. */
export function filterAndSortBaitingRows(
  rows: readonly BaitingRequestListRow[],
  filters: Omit<BaitingListFilters, 'page'>,
  userId: string,
  today: string,
): BaitingRequestListRow[] {
  const cutoff = cutoffForRange(today, filters.range);
  const term = filters.q.trim().toLowerCase();

  const filtered = rows.filter(row => {
    if (filters.who === 'mine' && row.requestedById !== userId && !row.loggedByIds.includes(userId)) return false;
    if (filters.tech && row.requestedById !== filters.tech) return false;
    if (filters.status === 'Needs resend') {
      if (!row.needsResend) return false;
    } else if (filters.status === 'Waiting to send') {
      if (!waitsToSend(row)) return false;
    } else if (filters.status === 'Test send') {
      if (!isTestSendOnly(row)) return false;
    } else if (filters.status !== 'All' && row.status !== filters.status) {
      return false;
    }
    if (!matchesPestecStatus(row, filters.pestecStatus)) return false;
    if (filters.sign && !row.observedRodentActivity.includes(filters.sign)) return false;
    if (filters.level && row.activityLevel !== filters.level) return false;
    if (cutoff && (!row.dateActivityObserved || row.dateActivityObserved < cutoff)) return false;
    if (term) {
      const haystack = [
        row.requestNumber,
        row.locationOfSewer,
        row.crossStreet,
        row.zipCode,
        row.complaintId,
        row.complaintIdEntered,
        row.requestedByName,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(term)) return false;
    }
    return true;
  });

  return filtered.sort((a, b) => compareBaitingRows(a, b, filters.sortBy, filters.sortDir));
}

const CSV_HEADERS = [
  'Request Number',
  'Sewer Location',
  'Cross Street',
  'ZIP Code',
  'Complaint ID',
  'Observed Date',
  'Pests Observed',
  'Observed Rodent Activity',
  'Catch Basin Observations',
  'Activity Level',
  'Tree Wells With Activity',
  'Catch Basins With Activity',
  'Requested By',
  'Status',
  'Pestec Status',
  'Needs Resend',
  'Sent To Pestec At',
  'Latitude',
  'Longitude',
] as const;

/** Exports filtered baiting requests to CSV. Never includes complainant PII. */
export function baitingRequestsToCsv(rows: readonly BaitingRequestListRow[]): string {
  const cells: unknown[][] = [];
  for (const row of rows) {
    const catchBasinFlags: string[] = [];
    if (row.cockroachesInCatchBasin) catchBasinFlags.push('Cockroaches in catch basin');
    if (row.mosquitoLarvaeInCatchBasin) catchBasinFlags.push('Mosquito larvae in catch basin');
    const values = [
      row.requestNumber,
      row.locationOfSewer,
      row.crossStreet,
      row.zipCode,
      row.complaintId || row.complaintIdEntered,
      row.dateActivityObserved,
      row.pestsObserved.join('; '),
      row.observedRodentActivity.join('; '),
      catchBasinFlags.join('; '),
      row.activityLevel,
      row.treeWellsWithActivity ?? '',
      row.catchBasinsWithActivity ?? '',
      row.requestedByName,
      row.status,
      requestListPestecLabel(row),
      row.needsResend ? 'Yes' : 'No',
      row.sentToPestecAt,
      row.latitude ?? '',
      row.longitude ?? '',
    ];
    cells.push(values);
  }
  return serializeCsv([...CSV_HEADERS], cells);
}

/** Whether Pestec should be sent the request again. Never once it is closed: closed is final. */
export const needsResend = (request: { needsResend?: boolean | null; pestecStatus?: string | null }) =>
  Boolean(request.needsResend) && request.pestecStatus !== 'Closed';

/** Why a request has to be sent again. */
export type ResendReason = 'edited' | 'no_link' | 'not_saved';

/**
 * Two things ask for a resend. An edit leaves Pestec's link working, with the earlier answers behind it.
 * Revoke link ends the link and clears the day it runs out, so no day means no link, edited or not.
 * On a request that isn't saved as sent, the email may have gone out, and saving that failed.
 */
export const resendReason = (request: { status: string; needsResend: boolean; pestecLinkExpiresAt?: string | null }): ResendReason | null => {
  if (!request.needsResend) return null;
  if (request.status !== 'Sent to Pestec') return 'not_saved';
  return request.pestecLinkExpiresAt ? 'edited' : 'no_link';
};

/** Pestec has the request, but saving that failed. It shows Needs resend until it is sent again. */
export const SENT_NOT_SAVED = 'Pestec got the email, but the app couldn’t save that it was sent. Send it again to update it. Pestec may get a second copy.';
