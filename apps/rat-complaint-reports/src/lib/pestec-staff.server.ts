import { zite, type PestecTreatmentLocationsRecordType, type PestecTreatmentVisitsRecordType } from './db.server';
import type { AttachmentRef, PestecVisitView } from './reports.types';
import { rowHasMosquitoes, shownReviewNote } from './visit-review';

const files = (list: Array<{ url: string; filename?: string; originalName?: string; mimeType?: string }> = []): AttachmentRef[] =>
  list.map(file => ({ url: file.url, filename: file.filename || file.originalName || 'photo', mimeType: file.mimeType }));

export function toPestecLocationView(row: PestecTreatmentLocationsRecordType) {
  return {
    id: row.id,
    location: row.location ?? '',
    structureType: row.structureType ?? '',
    structureId: row.structureId ?? '',
    pucId: row.pucId ?? '',
    latitude: row.latitude ?? null,
    longitude: row.longitude ?? null,
    treated: row.treated ?? '',
    baitProduct: row.baitProduct ?? '',
    baitPlaced: row.baitPlaced ?? null,
    baitConsumed: row.baitConsumed ?? null,
    baitUnit: row.baitUnit ?? '',
    undilutedOz: row.undilutedQtyOz ?? null,
    baitEaten: row.baitEaten ?? '',
    evidence: row.evidenceOfActivity ?? [],
    obstructed: Boolean(row.obstructed),
    obstructionTypes: row.obstructionTypes ?? [],
    obstructionNotes: row.obstructionNotes ?? '',
    missingHardware: row.missingHardware ?? [],
    hardwareReplaced: Boolean(row.hardwareReplaced),
    standingWater: row.standingWater ?? '',
    mosquitoesSeen: row.mosquitoesSeen ?? '',
    mosquitoLevel: row.mosquitoLevel ?? '',
    photos: files(row.photos ?? []),
    notes: row.notes ?? '',
    sortOrder: Number(row.sortOrder ?? 0),
  };
}

export function toPestecVisitView(visit: PestecTreatmentVisitsRecordType, locations: PestecTreatmentLocationsRecordType[]) {
  return {
    id: visit.id,
    requestId: [visit.baitingRequest ?? []].flat()[0] ?? '',
    visitType: visit.visitType ?? '',
    dateResponded: visit.dateResponded ?? '',
    pestecTechnician: visit.pestecTechnician ?? '',
    overallNotes: visit.overallNotes ?? '',
    photos: files(visit.photos ?? []),
    source: visit.source ?? '',
    reviewStatus: visit.reviewStatus ?? 'New',
    reviewedAt: visit.reviewedAt ? String(visit.reviewedAt) : '',
    submittedAt: visit.submittedAt ? String(visit.submittedAt) : '',
    lastEditedAt: visit.lastEditedAt ? String(visit.lastEditedAt) : '',
    submissionKey: visit.submissionKey ?? '',
    mosquitoAlertSentAt: visit.mosquitoAlertSentAt ? String(visit.mosquitoAlertSentAt) : '',
    locations: locations.map(toPestecLocationView).sort((a, b) => a.sortOrder - b.sortOrder),
  };
}

/** A report's emails go out right after it is saved. Give them this long before saying one is missing. */
const EMAIL_WAIT_MS = 10 * 60_000;

/** The staff emails about a report from Pestec's form that the app has no record of sending. Someone who reviewed it has seen it. */
function emailsMissing(visit: PestecTreatmentVisitsRecordType, view: ReturnType<typeof toPestecVisitView>): NonNullable<PestecVisitView['emailsMissing']> {
  if (view.source !== 'Link form' || view.reviewStatus === 'Reviewed') return [];
  const savedAt = Math.max(...[view.submittedAt, view.lastEditedAt].map(time => (time ? new Date(time).getTime() : 0)));
  if (Date.now() - savedAt < EMAIL_WAIT_MS) return [];
  return [...(visit.summaryEmailedAt ? [] : ['report' as const]), ...(view.mosquitoAlertSentAt || !view.locations.some(rowHasMosquitoes) ? [] : ['mosquitoes' as const])];
}

/** For DPH screens only. The follow-up note is internal, so it is kept out of toPestecVisitView, which Pestec's page also gets. */
export const toStaffVisitView = (visit: PestecTreatmentVisitsRecordType, locations: PestecTreatmentLocationsRecordType[]) => {
  const view = toPestecVisitView(visit, locations);
  return {
    ...view,
    invoiceBaitTotal: visit.invoiceBaitTotal ?? null,
    locations: view.locations.map((row, index) => ({ ...row, reasonNotBaited: locations[index]?.reasonNotBaited ?? '' })),
    reviewNote: shownReviewNote(visit.reviewStatus, visit.reviewNote),
    emailsMissing: emailsMissing(visit, view),
  };
};

/** Pestec visits and their location rows for the given baiting requests, newest visit first. Pestec's page sees these. */
export const loadPestecResponses = (requestIds: string[]) => loadVisits(requestIds, toPestecVisitView);
export const loadStaffPestecResponses = (requestIds: string[]) => loadVisits(requestIds, toStaffVisitView);

async function loadVisits<View extends { dateResponded: string; submittedAt: string }>(
  requestIds: string[],
  toView: (visit: PestecTreatmentVisitsRecordType, locations: PestecTreatmentLocationsRecordType[]) => View,
) {
  if (!requestIds.length) return [];
  const visitLists = await Promise.all(requestIds.map(id => zite.pestecTreatmentVisits.findAll({
    filters: { baitingRequest: id }, sort: [{ field: 'dateResponded', direction: 'desc' }], limit: 100,
  })));
  const visits = visitLists.flatMap(list => list.records);
  if (!visits.length) return [];
  const locationLists = await Promise.all(visits.map(visit => zite.pestecTreatmentLocations.findAll({
    filters: { visit: visit.id }, sort: [{ field: 'sortOrder', direction: 'asc' }], limit: 100,
  })));
  return visits
    .map((visit, index) => toView(visit, locationLists[index]?.records ?? []))
    .sort((a, b) => (b.dateResponded || b.submittedAt).localeCompare(a.dateResponded || a.submittedAt));
}

export const DPH_CONTACT_TYPES = ['Mosquito alerts', 'Pestec replies', 'Technician emails'] as const;
export type DphContactType = (typeof DPH_CONTACT_TYPES)[number];
/** "Pestec replies" holds one address, which is replaced, never removed. */
export const REMOVABLE_CONTACT_TYPES: readonly string[] = ['Mosquito alerts', 'Technician emails'] satisfies DphContactType[];
