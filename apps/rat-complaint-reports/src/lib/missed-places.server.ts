import { zite } from './db.server';
import { jsonList, stringList } from './activity-map.server';
import { isOtherPestsOnly } from './pest-details';
import { wasSentBefore } from './pestec-timing';
import { missedPlaces, requestedPlaces, stillMissed } from './request-again';
import { PAGE_SIZE, readAllPages } from './sql-pages';

const text = (value: unknown) => (value === null || value === undefined ? '' : String(value));

/**
 * Treated requests with places Pestec didn't bait, until a supervisor asks again or says no more is needed. A second
 * request counts once it is really sent. Same rules as `readMissed`, read together because this runs over every request.
 */
export async function loadStillMissed(): Promise<Array<{ requestId: string; missed: number }>> {
  const rows = await readAllPages(async afterId => (await zite.sql({
    query: `
      SELECT r.id::text AS id, r."pestecStatus" AS "pestecStatus", r."closeReason" AS "closeReason",
        r."sourceType" AS "sourceType", r."locationOfSewer" AS "locationOfSewer", r."crossStreet" AS "crossStreet", r."zipCode" AS "zipCode", r."exactSpot" AS "exactSpot",
        EXISTS (SELECT 1 FROM "SewerBaitingRequests" n WHERE n."previousRequestId" = r.id::text AND n."sentToPestecAt" IS NOT NULL) AS "askedAgain",
        (SELECT json_agg(json_build_object(
            'id', a.id, 'treatmentPoint', a."treatmentPoint", 'location', a.location, 'crossStreet', a."crossStreet", 'zipCode', a."zipCode", 'exactSpot', a."exactSpot",
            'pests', a."pestsObserved", 'signs', a."signsObserved", 'otherActivity', a."otherActivity",
            'madeAt', r.created_at,
            'otherRequests', (SELECT json_agg(json_build_object('sentToPestecAt', e."sentToPestecAt", 'pestecLinkExpiresAt', e."pestecLinkExpiresAt"))
              FROM "ActivityAreasSewerBaitingRequests" o JOIN "SewerBaitingRequests" e ON e.id = o."sewerBaitingRequestsId"
              WHERE o."activityAreasId" = a.id AND e.id <> r.id AND COALESCE(r."previousRequestId", '') = '')))
          FROM "ActivityAreasSewerBaitingRequests" ar JOIN "ActivityAreas" a ON a.id = ar."activityAreasId"
          WHERE ar."sewerBaitingRequestsId" = r.id) AS areas,
        (SELECT json_agg(json_build_object('visit', v.id, 'visitType', v."visitType", 'structureType', loc."structureType", 'location', loc.location, 'treated', loc.treated))
          FROM "PestecTreatmentVisitsSewerBaitingRequests" vl
          JOIN "PestecTreatmentVisits" v ON v.id = vl."pestecTreatmentVisitsId"
          JOIN "PestecTreatmentLocationsPestecTreatmentVisits" lv ON lv."pestecTreatmentVisitsId" = v.id
          JOIN "PestecTreatmentLocations" loc ON loc.id = lv."pestecTreatmentLocationsId"
          WHERE vl."sewerBaitingRequestsId" = r.id) AS reported
      FROM "SewerBaitingRequests" r
      WHERE r.id > $1::uuid AND r."pestecStatus" = 'Treated' AND r."sentToPestecAt" IS NOT NULL
      ORDER BY r.id
      LIMIT ${PAGE_SIZE}
    `,
    params: [afterId],
  })).rows);
  return rows.flatMap(row => {
    const areas = jsonList(row.areas).map(area => ({
      id: text(area.id), treatmentPoint: text(area.treatmentPoint), location: text(area.location), crossStreet: text(area.crossStreet), zipCode: text(area.zipCode), exactSpot: text(area.exactSpot),
      sentBefore: wasSentBefore(jsonList(area.otherRequests), area.madeAt), isRat: !isOtherPestsOnly({ pests: stringList(area.pests), signs: stringList(area.signs), otherActivity: text(area.otherActivity) }),
    }));
    const visits = new Map<string, { visitType: string; locations: Array<{ structureType: string; location: string; treated: string }> }>();
    for (const place of jsonList(row.reported)) {
      const visit = visits.get(text(place.visit)) ?? { visitType: text(place.visitType), locations: [] };
      visit.locations.push({ structureType: text(place.structureType), location: text(place.location), treated: text(place.treated) });
      visits.set(text(place.visit), visit);
    }
    const request = { sourceType: text(row.sourceType), locationOfSewer: text(row.locationOfSewer), crossStreet: text(row.crossStreet), zipCode: text(row.zipCode), exactSpot: text(row.exactSpot) };
    const missed = missedPlaces(requestedPlaces(request, areas), [...visits.values()]).count;
    return stillMissed({ pestecStatus: text(row.pestecStatus), missed, closeReason: text(row.closeReason), askedAgain: Boolean(row.askedAgain) })
      ? [{ requestId: text(row.id), missed }] : [];
  });
}
