import { zite, type SewerBaitingRequestsRecordType } from 'zitejs/db';
import { pestecStatusFor, type RequestedPoint } from './pestec-status';

// Same file in both apps. Call it after the visit's locations are saved, so it reads the final rows.

/** The request's Pestec Status, worked out from every report saved for it. */
export async function loadPestecStatus(request: Pick<SewerBaitingRequestsRecordType, 'id' | 'pestecStatus'>, points: readonly RequestedPoint[]) {
  const [visits, locations] = await Promise.all([
    zite.pestecTreatmentVisits.findAll({ filters: { baitingRequest: request.id }, limit: 200 }),
    zite.pestecTreatmentLocations.findAll({ filters: { baitingRequest: request.id }, limit: 2000 }),
  ]);
  return pestecStatusFor({
    current: request.pestecStatus,
    points,
    visits: visits.records.map(visit => ({
      visitType: visit.visitType ?? '',
      locations: locations.records
        .filter(row => [row.visit ?? []].flat()[0] === visit.id)
        .map(row => ({ structureType: row.structureType ?? '', location: row.location ?? '', treated: row.treated ?? '' })),
    })),
  });
}
