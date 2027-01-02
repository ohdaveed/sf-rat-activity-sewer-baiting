import { parseSignLevels } from './sign-levels';
import { type ComplaintsRecordType, type ActivityAreasRecordType, type SewerBaitingRequestsRecordType, type ComplaintNotesRecordType } from './db.server';
import type { ComplaintSummary } from './reports.types';
import { needsResend } from './baiting-logic';
import { cleanAttachments } from './attachments';
import { staffPestDetails } from './baiting-logic';
import { isOtherPestsOnly } from './pest-details';
import { readCorrections } from './pesticide';

export function toComplaintSummary(record: ComplaintsRecordType): ComplaintSummary {
  return {
    id: record.id,
    complaintId: record.complaintId ?? '',
    caseNumber: record._311CaseNumber ?? '',
    locationId: record.locationId ?? '',
    locationRecordId: [record.locationRecord ?? []].flat()[0] ?? '',
    dateReceived: record.dateReceived ?? '',
    locationType: record.locationType ?? '',
    address: record.address ?? '',
    crossStreet: record.crossStreet ?? '',
    unitNumber: record.unitNumber ?? '',
    blockLot: record.blockLot ?? '',
    censusTract: record.censusTract ?? '',
    zipCode: record.zipCode ?? '',
    latitude: record.latitude ?? null,
    longitude: record.longitude ?? null,
    complaintType: record.complaintType ?? '',
    methodReceived: record.methodReceived ?? '',
    facilityName: record.facilityName ?? '',
    facilityWebsite: record.facilityWebsite ?? '',
    facilityOwnership: record.facilityOwnership ?? '',
    facilityContactName: record.facilityContactName ?? '',
    facilityContactPhone: record.facilityContactPhone ?? '',
    facilityContactEmail: record.facilityContactEmail ?? '',
    assignedProgram: record.assignedProgram ?? '',
    assignedInspector: [record.assignedInspector ?? []].flat().filter(Boolean) as string[],
    dateAssigned: record.dateAssigned ?? '',
    complaintDetails: record.complaintDetails ?? '',
    status: record.status ?? 'Open',
    dateClosed: record.dateClosed ?? '',
    geocodeStatus: record.geocodeStatus ?? '',
    sourceDocuments: cleanAttachments(record.sourceDocuments ?? []),
    archived: Boolean(record.archived),
    createdAt: record.createdAt ?? '',
  };
}

export function toNoteView(note: ComplaintNotesRecordType) {
  return { id: note.id, noteDate: note.noteDate ?? '', note: note.note ?? '', noteType: note.noteType ?? 'Field Note', createdAt: note.createdAt ?? '' };
}

export function toActivityView(area: ActivityAreasRecordType, pesticide: string | null | undefined) {
  return {
    id: area.id,
    location: area.location ?? '',
    crossStreet: area.crossStreet ?? '',
    locationType: area.locationType ?? '',
    zipCode: area.zipCode ?? '',
    latitude: area.latitude ?? null,
    longitude: area.longitude ?? null,
    details: area.details ?? '',
    treatmentPoint: area.treatmentPoint ?? '',
    exactSpot: area.exactSpot ?? '',
    pests: area.pestsObserved ?? [],
    pestDetails: staffPestDetails({ ...area, pesticide }, area.pestsObserved ?? [], area.otherActivity ?? ''),
    otherPestsOnly: !isRatArea(area),
    signsObserved: area.signsObserved ?? [],
    signLevels: parseSignLevels(area.signLevels),
    activityLevel: area.activityLevel ?? '',
    photos: cleanAttachments(area.photos ?? []),
    createdAt: area.createdAt ?? '',
    loggedAt: area.loggedAt ? String(area.loggedAt) : area.createdAt ?? '',
    noActivityObserved: Boolean(area.noActivityObserved),
    editCount: readCorrections(area.activityEdits).length,
  };
}

const isRatArea = (area: ActivityAreasRecordType) => !isOtherPestsOnly({ pests: area.pestsObserved ?? [], signs: area.signsObserved ?? [], otherActivity: area.otherActivity ?? '' });

export function toRequestView(request: SewerBaitingRequestsRecordType) {
  return {
    id: request.id,
    locationOfSewer: request.locationOfSewer ?? '',
    dateActivityObserved: request.dateActivityObserved ?? '',
    observedRodentActivity: request.observedRodentActivity ?? [],
    signLevels: parseSignLevels(request.signLevels),
    pestsObserved: request.pestsObserved ?? [],
    otherActivity: request.otherActivity ?? '',
    treeWellsWithActivity: request.treeWellsWithActivity ?? null,
    catchBasinsWithActivity: request.catchBasinsWithActivity ?? null,
    activityLevel: request.activityLevel ?? '',
    foodAndGarbageSources: request.foodAndGarbageSources ?? '',
    harborageSitesObserved: request.harborageSitesObserved ?? '',
    additionalInformation: request.additionalInformation ?? '',
    photosOrMaps: cleanAttachments(request.photosOrMaps ?? []),
    zipCode: request.zipCode ?? '',
    latitude: request.latitude ?? null,
    longitude: request.longitude ?? null,
    status: request.status ?? 'Not sent',
    sentToPestecAt: request.sentToPestecAt ? String(request.sentToPestecAt) : '',
    demoSentAt: request.demoSentAt ? String(request.demoSentAt) : '',
    needsResend: needsResend(request),
    createdAt: request.createdAt ?? '',
    requestNumber: request.requestNumber ?? '',
    pestecStatus: request.pestecStatus ?? '',
    pestecLinkVersion: Number(request.pestecLinkVersion ?? 1),
    pestecLinkExpiresAt: request.pestecLinkExpiresAt ? String(request.pestecLinkExpiresAt) : '',
    firstPestecResponseAt: request.firstPestecResponseAt ? String(request.firstPestecResponseAt) : '',
    lastPestecVisitAt: request.lastPestecVisitAt ? String(request.lastPestecVisitAt) : '',
    emailFirstOpenedAt: request.emailFirstOpenedAt ? String(request.emailFirstOpenedAt) : '',
    acknowledgedAt: request.acknowledgedAt ? String(request.acknowledgedAt) : '',
    closeReason: request.closeReason ?? '',
  };
}
