import { z } from 'zod';
import { formatFullDay } from './dates';
import { needsTreatment, treatmentPointLabel } from './locations';
import { pointKey, type ReportedVisit, type RequestedPoint } from './pestec-status';
import type { PestecVisitView } from './reports.types';

// Asking Pestec again about places they reported on but didn't bait. Client code imports this.

/** A source placed on the map, which has no activity id. */
export const SOURCE_PLACE = 'source';
export type Place = RequestedPoint & { id: string; exactSpot: string };
/** `count` places weren't baited. `sure` are certain; `unsure` could be the missed ones or not. */
export type MissedPlaces = { count: number; sure: string[]; unsure: string[] };

type Address = { crossStreet?: string | null; zipCode?: string | null; exactSpot?: string | null };
const inWords = (location: string | null | undefined, { crossStreet, zipCode }: Address) => [location, crossStreet ? `near ${crossStreet}` : '', zipCode].filter(Boolean).join(', ');

/** The places a request asks Pestec to treat, matching the cards on Pestec's form. An area names no single place. */
export function requestedPlaces(
  request: Address & { sourceType?: string | null; locationOfSewer?: string | null },
  areas: ReadonlyArray<Address & { id: string; treatmentPoint?: string | null; location?: string | null; sentBefore: boolean; isRat: boolean }>,
): Place[] {
  const placed = needsTreatment(request.sourceType ?? '') ? [{ id: SOURCE_PLACE, structureType: request.sourceType ?? '', location: inWords(request.locationOfSewer, request), exactSpot: request.exactSpot ?? '' }] : [];
  return [...placed, ...areas
    .filter(area => area.isRat && !area.sentBefore && needsTreatment(area.treatmentPoint ?? ''))
    .map(area => ({ id: area.id, structureType: area.treatmentPoint ?? '', location: inWords(area.location, area), exactSpot: area.exactSpot ?? '' }))].slice(0, 25);
}

/**
 * Worked out from Pestec's reports each time. Places match on type and address, as in `pointsNotReported`. A baited
 * row that matches no address could be any place of its type that the same visit doesn't list, so those are left
 * to the supervisor, unless there are enough such rows to account for all of them.
 */
export function missedPlaces(places: readonly Place[], visits: readonly ReportedVisit[]): MissedPlaces {
  const missed: MissedPlaces = { count: 0, sure: [], unsure: [] };
  const sure = new Set<string>();
  const unsure = new Set<string>();
  for (const type of new Set(places.map(place => place.structureType))) {
    const groups = new Map<string, Place[]>();
    for (const place of places) if (place.structureType === type) groups.set(pointKey(place), [...(groups.get(pointKey(place)) ?? []), place]);
    const reports = visits.map(visit => {
      const rows = visit.locations.filter(row => row.structureType === type);
      const listed = (key: string) => rows.filter(row => pointKey(row) === key).length;
      const baited = (key: string) => rows.filter(row => row.treated === 'Baited' && pointKey(row) === key).length;
      const matched = [...groups].reduce((total, [key, group]) => total + Math.min(group.length, baited(key)), 0);
      return { listed, baited, spare: rows.filter(row => row.treated === 'Baited').length - matched };
    });
    const open = [...groups].flatMap(([key, group]) => {
      const missing = group.length - Math.min(group.length, Math.max(0, ...reports.map(report => report.baited(key))));
      const maybeBaited = Math.max(0, ...reports.filter(report => report.spare > 0).map(report => Math.min(missing, group.length - report.listed(key))));
      return missing ? [{ group, missing, maybeBaited }] : [];
    });
    const spare = Math.max(0, ...reports.map(report => report.spare));
    const maybeBaited = open.reduce((total, item) => total + item.maybeBaited, 0);
    const allExplained = spare >= maybeBaited;
    for (const item of open) {
      const missing = allExplained ? item.missing - item.maybeBaited : item.missing;
      if (!missing) continue;
      const certain = missing === item.group.length && (allExplained || !item.maybeBaited);
      for (const place of item.group) (certain ? sure : unsure).add(place.id);
    }
    missed.count += open.reduce((total, item) => total + item.missing, 0) - Math.min(spare, maybeBaited);
  }
  const inOrder = (ids: Set<string>) => places.filter(place => ids.has(place.id)).map(place => place.id);
  return { ...missed, sure: inOrder(sure), unsure: inOrder(unsure) };
}

/** A partly treated request stays on the lists until someone asks again or settles it. "Could not treat" has its own line. */
export const stillMissed = (request: { pestecStatus: string; missed: number; closeReason: string; askedAgain: boolean }) =>
  request.pestecStatus === 'Treated' && request.missed > 0 && !request.closeReason && !request.askedAgain;

/** Pestec has answered and at least one place wasn't baited. `missed` is 0 for an area, which names no single place. */
export const canAskAgain = (request: { sent: boolean; pestecStatus: string; baited: boolean; missed: number }) => {
  if (!request.sent) return false;
  if (request.pestecStatus === 'Could not treat') return true;
  if (request.pestecStatus === 'Treated') return request.missed > 0;
  return request.pestecStatus === 'Closed' && (request.missed > 0 || !request.baited);
};

export const WHATS_DIFFERENT = ['The problem was fixed', 'Pestec should bring different equipment', 'Try again, nothing has changed', 'Other'] as const;
export const MAX_MESSAGE = 5000;

export const requestAgainSchema = z.object({
  requestId: z.string().min(1),
  placeIds: z.array(z.string().min(1)).max(25),
  different: z.enum(WHATS_DIFFERENT, { error: 'Say what’s different this time.' }),
  differentNote: z.string().trim().max(1000).optional(),
  /** The supervisor saw that Pestec still has another open request here. */
  confirmOpen: z.boolean(),
  additionalInformation: z.string().max(MAX_MESSAGE),
}).refine(input => input.different !== 'Other' || Boolean(input.differentNote), { message: 'Describe what’s different.', path: ['differentNote'] });
export type RequestAgainInput = z.infer<typeof requestAgainSchema>;

/** What Pestec reads, such as "Other: Tree removed". */
export const differentText = (different: string, note = '') => (different === 'Other' ? `Other: ${note.trim()}` : different);

const sentence = (value: string) => (/[.!?]$/.test(value) ? value : `${value}.`);

/** The first draft of the message to Pestec: their own words about the places they didn't bait. */
export function lastTimeText(requestNumber: string, visits: ReadonlyArray<Pick<PestecVisitView, 'dateResponded' | 'overallNotes' | 'locations'>>): string {
  const start = `This is a second request for ${requestNumber}.`;
  if (!visits.length) return `${start} We have no treatment report for it.`;
  const baited = new Set(visits.flatMap(visit => visit.locations.filter(row => row.treated === 'Baited').map(pointKey)));
  const reports = [...visits].sort((a, b) => a.dateResponded.localeCompare(b.dateResponded)).flatMap(visit => {
    const places = visit.locations.filter(row => !baited.has(pointKey(row))).map(row => {
      const why = [...row.obstructionTypes, row.obstructionNotes, row.notes].map(part => part.trim()).filter(Boolean).join(', ');
      return `${treatmentPointLabel(row.structureType)}, ${row.location}: ${why || 'not baited'}`;
    });
    const said = [places.join('; '), visit.overallNotes.trim()].filter(Boolean).map(sentence).join(' ');
    return said ? [`On ${formatFullDay(visit.dateResponded)}, Pestec reported: ${said}`] : [];
  });
  return [start, ...reports].join(' ').slice(0, MAX_MESSAGE);
}
