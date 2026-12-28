import { zite, type SewerBaitingRequestsRecordType } from '../../../rat-complaint-reports/src/lib/db.server';
import { formLocation, pestecStatusFor, type RequestedPoint } from './pestec-status';

// Same file in both apps. Call it after the visit's locations are saved, so it reads the final rows.

/** The request's Pestec Status, worked out from every report saved for it. */
export async function loadPestecStatus(request: Pick<SewerBaitingRequestsRecordType, 'id' | 'pestecStatus' | 'locationOfSewer' | 'crossStreet' | 'zipCode'>, points: ReadonlyArray<RequestedPoint & { exactSpot?: string }>) {
  const [visits, locations] = await Promise.all([
    zite.pestecTreatmentVisits.findAll({ filters: { baitingRequest: request.id }, limit: 200 }),
    zite.pestecTreatmentLocations.findAll({ filters: { baitingRequest: request.id }, limit: 2000 }),
  ]);
  const onForm = { location: request.locationOfSewer ?? '', crossStreet: request.crossStreet, zipCode: request.zipCode };
  return pestecStatusFor({
    current: request.pestecStatus,
    points: points.map(point => ({ ...point, formLocation: formLocation(point, onForm) })),
    visits: visits.records.map(visit => ({
      visitType: visit.visitType ?? '',
      locations: locations.records
        .filter(row => [row.visit ?? []].flat()[0] === visit.id)
        .map(row => ({ structureType: row.structureType ?? '', location: row.location ?? '', treated: row.treated ?? '' })),
    })),
  });
}
