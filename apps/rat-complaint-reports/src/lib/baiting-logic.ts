import { pestecLateWord } from './pestec-timing';
import { pestecStatusLabel } from './status';
import type { BaitingRequestListRow } from './baiting.types';
import { pestDetails, readPestDetails } from './pest-details';

export const COCKROACH_CATCH_BASIN_TAG = 'Catch basin: cockroaches observed';
export const MOSQUITO_LARVAE_CATCH_BASIN_TAG = 'Catch basin: mosquito larvae observed';

const EARTH_RADIUS_FEET = 20_902_231;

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

const isFiniteCoord = (lat: number | null | undefined, lng: number | null | undefined): boolean =>
  typeof lat === 'number'
  && typeof lng === 'number'
  && Number.isFinite(lat)
  && Number.isFinite(lng)
  && !(lat === 0 && lng === 0);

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

/** Whether Pestec should be sent the request again. Never once it is closed: closed is final. */
export const needsResend = (request: { needsResend?: boolean | null; pestecStatus?: string | null }) =>
  Boolean(request.needsResend) && request.pestecStatus !== 'Closed';
