import { z } from 'zod';
import { formatFullDay } from './dates';
import { needsTreatment, treatmentPointLabel } from './locations';
import { formLocation, pointKey, type ReportedVisit, type RequestedPoint } from './pestec-status';
import type { PestecVisitView } from './reports.types';

// Asking Pestec again about places they reported on but didn't bait. Client code imports this.

/** A source placed on the map, which has no activity id. */
export const SOURCE_PLACE = 'source';
/** `formLocation` is the address already on the place's card when Pestec opens the form. */
export type Place = RequestedPoint & { id: string; exactSpot: string; formLocation: string };
/** `count` places weren't baited. `sure` are certain; `unsure` could be the missed ones or not. */
export type MissedPlaces = { count: number; sure: string[]; unsure: string[] };

type Address = { crossStreet?: string | null; zipCode?: string | null; exactSpot?: string | null };
const inWords = (location: string | null | undefined, { crossStreet, zipCode }: Address) => [location, crossStreet ? `near ${crossStreet}` : '', zipCode].filter(Boolean).join(', ');

/** The places a request asks Pestec to treat, matching the cards on Pestec's form. An area names no single place. */
export function requestedPlaces(
  request: Address & { sourceType?: string | null; locationOfSewer?: string | null },
  areas: ReadonlyArray<Address & { id: string; treatmentPoint?: string | null; location?: string | null; sentBefore: boolean; isRat: boolean }>,
): Place[] {
  const onForm = { location: request.locationOfSewer ?? '', crossStreet: request.crossStreet, zipCode: request.zipCode };
  const placeOf = (id: string, structureType: string, location: string, exactSpot: string): Place => ({ id, structureType, location, exactSpot, formLocation: formLocation({ location, exactSpot }, onForm) });
  const placed = needsTreatment(request.sourceType ?? '') ? [placeOf(SOURCE_PLACE, request.sourceType ?? '', inWords(request.locationOfSewer, request), request.exactSpot ?? '')] : [];
  return [...placed, ...areas
    .filter(area => area.isRat && !area.sentBefore && needsTreatment(area.treatmentPoint ?? ''))
    .map(area => placeOf(area.id, area.treatmentPoint ?? '', inWords(area.location, area), area.exactSpot ?? ''))].slice(0, 25);
}

/**
 * Worked out from Pestec's reports each time. Places match on type and address, as Pestec's form wrote it or without the
 * exact spot. A baited row that matches no place could be any place of its type that the same visit doesn't list, so
 * those are left to the supervisor, unless there are enough such rows to account for all of them. A place Pestec said
 * they didn't bait stays counted until they report it baited, or the supervisor decides.
 */
export function missedPlaces(places: readonly Place[], visits: readonly ReportedVisit[]): MissedPlaces {
  const missed: MissedPlaces = { count: 0, sure: [], unsure: [] };
  const sure = new Set<string>();
  const unsure = new Set<string>();
  for (const type of new Set(places.map(place => place.structureType))) {
    const groups = new Map<string, Place[]>();
    const withoutSpot = new Map<string, Set<string>>();
    for (const place of places) {
      if (place.structureType !== type) continue;
      const key = pointKey({ structureType: type, location: place.formLocation });
      groups.set(key, [...(groups.get(key) ?? []), place]);
      withoutSpot.set(pointKey(place), (withoutSpot.get(pointKey(place)) ?? new Set()).add(key));
    }
    /** The group a row names, or nothing when no place, or more than one, has that address. */
    const groupOf = (row: RequestedPoint) => {
      const key = pointKey(row);
      const named = [...(withoutSpot.get(key) ?? [])];
      return groups.has(key) ? key : named.length === 1 ? named[0] : undefined;
    };
    const reports = visits.map(visit => {
      const rows = visit.locations.filter(row => row.structureType === type).map(row => ({ key: groupOf(row), baited: row.treated === 'Baited' }));
      const listed = (key: string) => rows.filter(row => row.key === key).length;
      const baited = (key: string) => rows.filter(row => row.key === key && row.baited).length;
      const matched = [...groups].reduce((total, [key, group]) => total + Math.min(group.length, baited(key)), 0);
      return {
        listed,
        baited,
        // Nobody tries to bait on an inspection, so "Not baited" there isn't an answer.
        refused: (key: string) => (visit.visitType === 'Inspection only' ? 0 : listed(key) - baited(key)),
        spare: rows.filter(row => row.baited).length - matched,
      };
    });
    const open = [...groups].flatMap(([key, group]) => {
      const missing = group.length - Math.min(group.length, Math.max(0, ...reports.map(report => report.baited(key))));
      const refused = Math.min(missing, Math.max(0, ...reports.map(report => report.refused(key))));
      const inDoubt = Math.max(0, ...reports.filter(report => report.spare > 0).map(report => Math.min(missing, group.length - report.listed(key))));
      return missing ? [{ group, missing, inDoubt, maybeBaited: Math.min(inDoubt, missing - refused) }] : [];
    });
    const spare = Math.max(0, ...reports.map(report => report.spare));
    const allExplained = spare >= open.reduce((total, item) => total + item.inDoubt, 0);
    for (const item of open) {
      const missing = allExplained ? item.missing - item.maybeBaited : item.missing;
      if (!missing) continue;
      const certain = missing === item.group.length && !item.inDoubt;
      for (const place of item.group) (certain ? sure : unsure).add(place.id);
    }
    missed.count += open.reduce((total, item) => total + item.missing, 0) - Math.min(spare, open.reduce((total, item) => total + item.maybeBaited, 0));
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

/** Said in the form when some places are left unticked, because a request is only asked again once. */
export function leftOutText(labels: readonly string[]): string {
  if (!labels.length) return '';
  const it = labels.length === 1 ? 'it' : 'them';
  return `Not asking again for ${labels.join('; ')}. The app won’t remind you about ${it} after this is sent. To include ${it}, tick ${it} above.`;
}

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
