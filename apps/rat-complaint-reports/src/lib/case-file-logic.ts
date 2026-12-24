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

/** True when a complaint has no saved map coordinates or is explicitly marked Needs Pin. */
export function complaintNeedsPin(complaint: Pick<ComplaintSummary, 'latitude' | 'longitude' | 'geocodeStatus'>): boolean {
  const hasCoords = complaint.latitude !== null
    && complaint.longitude !== null
    && Number.isFinite(complaint.latitude)
    && Number.isFinite(complaint.longitude)
    && !(complaint.latitude === 0 && complaint.longitude === 0);
  if (!hasCoords) return true;
  return complaint.geocodeStatus === 'Needs Pin';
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
