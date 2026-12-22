import type { ActivityView, AttachmentRef, ComplaintSummary, NoteView, RequestView } from './reports.types';
import { pickSignLevels, signLabels, type SignLevelMap } from './sign-levels';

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

export type BaitingPrefillFromArea = {
  areaId: string;
  location: string;
  crossStreet: string;
  zipCode: string;
  latitude?: number;
  longitude?: number;
  signsObserved: ActivitySign[];
  signLevels: SignLevelMap;
  activityLevel: ActivityLevel | '';
  additionalInformation: string;
  availablePhotos: AttachmentRef[];
  selectedPhotos: AttachmentRef[];
};

const MAX_PREFILL_PHOTOS = 3;

/**
 * Builds prefilled baiting-request fields from a saved Activity Area (spec §4.6).
 * Selects the first 3 area photos by default while preserving all area photos so
 * the technician can swap thumbnails before sending.
 */
export function buildBaitingPrefillFromArea(
  area: ActivityView,
  complaint: Pick<ComplaintSummary, 'address' | 'crossStreet' | 'zipCode' | 'latitude' | 'longitude'>,
): BaitingPrefillFromArea {
  const signs = area.signsObserved.filter((s): s is ActivitySign =>
    (ACTIVITY_SIGNS as readonly string[]).includes(s),
  );
  const level = (ACTIVITY_LEVELS as readonly string[]).includes(area.activityLevel)
    ? (area.activityLevel as ActivityLevel)
    : '';
  const availablePhotos = area.photos.filter(p => Boolean(p.url));

  return {
    areaId: area.id,
    location: area.location.trim() || complaint.address.trim(),
    crossStreet: area.crossStreet.trim() || complaint.crossStreet.trim(),
    zipCode: area.zipCode.trim() || complaint.zipCode.trim(),
    latitude: area.latitude ?? complaint.latitude ?? undefined,
    longitude: area.longitude ?? complaint.longitude ?? undefined,
    signsObserved: signs,
    signLevels: pickSignLevels(signs, area.signLevels),
    activityLevel: level,
    additionalInformation: area.details.trim(),
    availablePhotos,
    selectedPhotos: availablePhotos.slice(0, MAX_PREFILL_PHOTOS),
  };
}

/** Toggle a thumbnail in or out of a capped (max 3) photo selection for Pestec handoff. */
export function toggleAreaPhotoSelection(
  current: AttachmentRef[],
  photo: AttachmentRef,
  maxPhotos = MAX_PREFILL_PHOTOS,
): { next: AttachmentRef[]; atLimit: boolean } {
  const exists = current.some(item => item.url === photo.url);
  if (exists) {
    return { next: current.filter(item => item.url !== photo.url), atLimit: false };
  }
  if (current.length >= maxPhotos) {
    return { next: current, atLimit: true };
  }
  return { next: [...current, photo], atLimit: false };
}

export type PrintableComplaintPayload = {
  complaint: ComplaintSummary;
  inspectorName: string;
  notes: NoteView[];
  activityAreas: ActivityView[];
  requests: RequestView[];
};

/**
 * Builds privacy-safe structured text sections for the printable EH Complaint Form PDF.
 * Complainant identity fields (name, phone, email, address) are never included.
 */
export function buildPrintableCaseFileSections(payload: PrintableComplaintPayload) {
  const { complaint, inspectorName, notes, activityAreas, requests } = payload;
  return {
    title: `SF DPH Environmental Health - Complaint ${complaint.complaintId || complaint.id}`,
    subtitle: 'Healthy Housing and Vector Control · Privacy-Safe Case File (Complainant PII Omitted)',
    metadata: [
      ['Complaint ID', complaint.complaintId || '-'],
      ['311 Case #', complaint.caseNumber || '-'],
      ['Status', complaint.archived ? 'Archived' : (complaint.status || 'Open')],
      ['Date Received', complaint.dateReceived || '-'],
      ['Date Assigned', complaint.dateAssigned || '-'],
      ['Date Closed', complaint.dateClosed || '-'],
      ['Assigned Inspector', inspectorName || 'Unassigned'],
      ['Program', complaint.assignedProgram || 'Healthy Housing and Vector Control'],
      ['Complaint Type', complaint.complaintType || '-'],
      ['Method Received', complaint.methodReceived || '-'],
    ] as Array<[string, string]>,
    location: [
      ['Address', complaint.address || '-'],
      ['Unit #', complaint.unitNumber || '-'],
      ['Cross Street', complaint.crossStreet || '-'],
      ['ZIP Code', complaint.zipCode || '-'],
      ['Location Type', complaint.locationType || '-'],
      ['Location ID', complaint.locationId || '-'],
      ['Block / Lot', complaint.blockLot || '-'],
      ['Census Tract', complaint.censusTract || '-'],
      ['GPS Pin', complaint.latitude !== null && complaint.longitude !== null ? `${complaint.latitude.toFixed(6)}, ${complaint.longitude.toFixed(6)} (${complaint.geocodeStatus || 'Mapped'})` : 'Needs Pin'],
    ] as Array<[string, string]>,
    facility: [
      ['Facility / Business Name', complaint.facilityName || '-'],
      ['Permit Owner / Ownership', complaint.facilityOwnership || '-'],
      ['Facility Contact', [complaint.facilityContactName, complaint.facilityContactPhone, complaint.facilityContactEmail].filter(Boolean).join(' | ') || '-'],
      ['Facility Website', complaint.facilityWebsite || '-'],
    ] as Array<[string, string]>,
    details: complaint.complaintDetails || 'No complaint narrative recorded.',
    areas: activityAreas.map((area, idx) => ({
      heading: `Area ${idx + 1}: ${area.location || 'Location not specified'}`,
      meta: [
        area.locationType || '',
        area.activityLevel ? `Level: ${area.activityLevel}` : '',
        area.signsObserved.length ? `Signs: ${signLabels(area.signsObserved, area.signLevels).join(', ')}` : '',
        area.latitude !== null && area.longitude !== null ? `GPS: ${area.latitude.toFixed(5)}, ${area.longitude.toFixed(5)}` : '',
        area.photos.length ? `${area.photos.length} photo(s)` : '',
      ].filter(Boolean).join(' | '),
      details: area.details || '',
    })),
    requests: requests.map((req, idx) => ({
      heading: req.requestNumber ? `${req.requestNumber} - ${req.locationOfSewer || complaint.address}` : `Baiting Request ${idx + 1}`,
      meta: [
        `Status: ${req.status}`,
        req.pestecStatus ? `Pestec: ${req.pestecStatus}` : '',
        req.dateActivityObserved ? `Observed: ${req.dateActivityObserved}` : '',
        req.activityLevel ? `Level: ${req.activityLevel}` : '',
        req.observedRodentActivity.length ? `Signs: ${signLabels(req.observedRodentActivity, req.signLevels).join(', ')}` : '',
      ].filter(Boolean).join(' | '),
    })),
    notes: notes.map(item => ({
      header: `${item.noteDate || 'Undated'} (${item.noteType || 'Field Note'})`,
      body: item.note || '',
    })),
  };
}
