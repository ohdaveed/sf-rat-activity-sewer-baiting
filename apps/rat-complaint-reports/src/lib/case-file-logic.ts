import type { ActivityView, ComplaintSummary, NoteView, RequestView } from './reports.types';
import { formatFullDay } from './dates';
import { signLabels } from './sign-levels';

export const LOCATION_TYPES = [
  'Residential',
  'Business',
  'Park',
  'City Owned Property',
  'Street / Sidewalk',
  'Other',
] as const;

/** Logged activity has no "City Owned Property" choice. Only complaints do. */
export const ACTIVITY_LOCATION_TYPES = ['Residential', 'Business', 'Park', 'Street / Sidewalk', 'Other'] as const;
export type ActivityLocationType = (typeof ACTIVITY_LOCATION_TYPES)[number];

/** A complaint's location type as logged activity can store it: one activity doesn't have becomes "Other". */
export const activityLocationType = (type: string | null | undefined): ActivityLocationType | null =>
  !type ? null : ACTIVITY_LOCATION_TYPES.find(option => option === type) ?? 'Other';

export const COMPLAINT_TYPES = [
  'Animals and Pests / Rats',
  'Animals and Pests / Mice',
  'Animals and Pests / Other',
] as const;

export const METHODS_RECEIVED = [
  '311',
  'Phone',
  'Email',
  'Walk-in',
  'Referral',
] as const;

export const ACTIVITY_SIGNS = [
  'Droppings',
  'Rub Marks',
  'Gnawing',
  'Damaged Toters',
  'Live Rodent',
  'Burrows',
  'Other',
] as const;

export const ACTIVITY_LEVELS = ['Low', 'Moderate', 'High'] as const;

export type ActivitySign = (typeof ACTIVITY_SIGNS)[number];
export type ActivityLevel = (typeof ACTIVITY_LEVELS)[number];

/** How many notes, activities and requests a complaint's page shows, newest first. */
export const RELATED_LIMIT = 100;

/** Activity a supervisor still has to send to Pestec. Review leaves out the same kinds (`waitsForReview`). */
export const waitsToBeSent = (area: Pick<ActivityView, 'state' | 'coveredBy' | 'noActivityObserved' | 'otherPestsOnly' | 'treatmentPoint'>) =>
  area.state === 'unsent' && !area.coveredBy && !area.noActivityObserved && !area.otherPestsOnly && area.treatmentPoint !== 'None';

/** What a complaint says in place of its baiting requests when activity is logged but none of it is on a request here. */
export function noRequestReason(areas: Parameters<typeof waitsToBeSent>[0][], { archived, isSupervisor }: { archived: boolean; isSupervisor: boolean }): { title: string; detail: string } {
  if (areas.some(waitsToBeSent)) {
    if (archived) return { title: 'Not sent to Pestec', detail: 'This complaint is archived. Restore it to send its activity.' };
    return {
      title: 'Waiting for a supervisor to send this to Pestec',
      detail: isSupervisor ? 'Use Check and send on the activity above.' : 'The activity above is saved, so there is no need to log it again.',
    };
  }
  if (areas.some(area => area.coveredBy || (area.state && area.state !== 'unsent'))) {
    return { title: 'Already on another baiting request', detail: 'The activity above doesn’t need a request of its own.' };
  }
  return { title: 'No baiting request needed', detail: 'Nothing logged here is for Pestec to treat.' };
}

/** True when a complaint has no saved map coordinates or is explicitly marked Needs Pin. */
export function complaintNeedsPin(complaint: { latitude?: number | null; longitude?: number | null; geocodeStatus?: string | null }): boolean {
  const hasCoords = complaint.latitude != null
    && complaint.longitude != null
    && Number.isFinite(complaint.latitude)
    && Number.isFinite(complaint.longitude)
    && !(complaint.latitude === 0 && complaint.longitude === 0);
  if (!hasCoords) return true;
  return complaint.geocodeStatus === 'Needs Pin';
}

export const PIN_DETAILS = ['crossStreet', 'blockLot', 'censusTract'] as const;
export type PinDetails = Record<(typeof PIN_DETAILS)[number], string>;

/**
 * What the cross street, block/lot and census tract become when a complaint's pin is placed or moved, before the
 * city lookup answers. With no earlier pin they came from the complaint itself, so they stay. Otherwise they described
 * the old pin and are cleared. Anything typed on the form stays either way.
 */
export function detailsForNewPin(current: PinDetails, saved: PinDetails, hadPin: boolean, typed: ReadonlySet<string>): PinDetails {
  const keep = (key: keyof PinDetails) => (typed.has(key) ? current[key] : hadPin ? '' : saved[key]);
  return { crossStreet: keep('crossStreet'), blockLot: keep('blockLot'), censusTract: keep('censusTract') };
}

/** Computes the persisted geocodeStatus for edited coordinates. */
export function geocodeStatusForCoords(latitude: number | null | undefined, longitude: number | null | undefined): 'Mapped' | 'Needs Pin' {
  if (
    typeof latitude === 'number'
    && typeof longitude === 'number'
    && Number.isFinite(latitude)
    && Number.isFinite(longitude)
    && !(latitude === 0 && longitude === 0)
  ) {
    return 'Mapped';
  }
  return 'Needs Pin';
}

export type PrintableComplaintPayload = {
  complaint: ComplaintSummary;
  inspectorName: string;
  notes: NoteView[];
  activityAreas: ActivityView[];
  requests: RequestView[];
};

/** Leaves out the facts nobody recorded. */
const recorded = (rows: Array<[string, string]>) => rows.filter(([, value]) => value?.trim());

/**
 * Builds privacy-safe structured text sections for the printable EH Complaint Form PDF.
 * Complainant identity fields (name, phone, email, address) are never included.
 */
export function buildPrintableCaseFileSections(payload: PrintableComplaintPayload) {
  const { complaint, inspectorName, notes, activityAreas, requests } = payload;
  return {
    title: `SF DPH Environmental Health - Complaint ${complaint.complaintId || complaint.id}`,
    subtitle: 'Healthy Housing and Vector Control · Complainant\'s name and contact details are not included',
    metadata: recorded([
      ['Complaint ID', complaint.complaintId],
      ['311 Case #', complaint.caseNumber],
      ['Status', complaint.archived ? 'Archived' : (complaint.status || 'Open')],
      ['Date Received', formatFullDay(complaint.dateReceived)],
      ['Date Assigned', formatFullDay(complaint.dateAssigned)],
      ['Date Closed', formatFullDay(complaint.dateClosed)],
      ['Assigned Inspector', inspectorName || 'Unassigned'],
      ['Program', complaint.assignedProgram || 'Healthy Housing and Vector Control'],
      ['Complaint Type', complaint.complaintType],
      ['Method Received', complaint.methodReceived],
    ]),
    location: recorded([
      ['Address', complaint.address || 'Not recorded'],
      ['Unit #', complaint.unitNumber],
      ['Cross Street', complaint.crossStreet],
      ['ZIP Code', complaint.zipCode],
      ['Location Type', complaint.locationType],
      ['Location ID', complaint.locationId],
      ['Block / Lot', complaint.blockLot],
      ['Census Tract', complaint.censusTract],
      ['GPS Pin', complaint.latitude !== null && complaint.longitude !== null ? `${complaint.latitude.toFixed(6)}, ${complaint.longitude.toFixed(6)} (${complaint.geocodeStatus || 'Mapped'})` : 'No map pin yet'],
    ]),
    facility: recorded([
      ['Facility / Business Name', complaint.facilityName],
      ['Permit Owner / Ownership', complaint.facilityOwnership],
      ['Facility Contact', [complaint.facilityContactName, complaint.facilityContactPhone, complaint.facilityContactEmail].filter(Boolean).join(' | ')],
      ['Facility Website', complaint.facilityWebsite],
    ]),
    details: complaint.complaintDetails || 'No complaint narrative recorded.',
    areas: activityAreas.map((area, idx) => ({
      heading: `${area.noActivityObserved ? 'No activity found' : `Activity ${idx + 1}`}: ${area.location || 'Location not specified'}`,
      meta: [
        area.locationType || '',
        area.pests.length ? `Seen: ${area.pests.join(', ')}` : '',
        area.activityLevel ? `Level: ${area.activityLevel}` : '',
        area.signsObserved.length ? `Signs: ${signLabels(area.signsObserved, area.signLevels).join(', ')}` : '',
        area.latitude !== null && area.longitude !== null ? `GPS: ${area.latitude.toFixed(5)}, ${area.longitude.toFixed(5)}` : '',
        area.photos.length ? `${area.photos.length} photo${area.photos.length === 1 ? '' : 's'}` : '',
      ].filter(Boolean).join(' | '),
      details: [...area.pestDetails, area.details].filter(Boolean).join('\n'),
    })),
    requests: requests.map((req, idx) => ({
      heading: req.requestNumber ? `${req.requestNumber} - ${req.locationOfSewer || complaint.address}` : `Baiting Request ${idx + 1}`,
      meta: [
        `Status: ${req.status}`,
        req.pestecStatus ? `Pestec: ${req.pestecStatus}` : '',
        req.dateActivityObserved ? `Observed: ${formatFullDay(req.dateActivityObserved)}` : '',
        req.activityLevel ? `Level: ${req.activityLevel}` : '',
        req.observedRodentActivity.length ? `Signs: ${signLabels(req.observedRodentActivity, req.signLevels).join(', ')}` : '',
      ].filter(Boolean).join(' | '),
    })),
    notes: notes.map(item => ({
      header: `${formatFullDay(item.noteDate) || 'Undated'} (${item.noteType || 'Field Note'})`,
      body: item.note || '',
    })),
  };
}
