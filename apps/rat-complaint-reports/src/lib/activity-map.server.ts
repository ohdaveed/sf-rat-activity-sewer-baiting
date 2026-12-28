import { PESTICIDE_LINE_SQL } from './pesticide.server';
import { activityState, isRodentActivity } from './activity-groups';
import { zite } from './db.server';
import { areaBox, type AreaPoint } from './area-history';
import { pestecTiming, sfDayOf } from './pestec-timing';
import { supportByActivity } from './source-request';
import { loadSupportLinks } from './support-links.server';
import type {
  ActivityMapPayload,
  MapActivityAreaItem,
  MapBaitingRequestItem,
  MapComplaintItem,
  MapPestecLocationItem,
  MapStaffMember,
} from './activity-map.types';
import { parseCatchBasinNotes, staffPestDetails } from './baiting-logic';
import { isOtherPestsOnly } from './pest-details';
import { isTreatmentFailure } from './pesticide';
import { repeatCounts } from './repeat-basins';
import { FAILURE_STATUSES, type FailureStatus } from './treatment-failures';
import { FIRST_COMPLAINT_SQL } from './sql-pages';
import { loadRepeatBasins } from './treatment-failures.server';

// Read-only SQL behind the San Francisco Activity Map (§4.8).
// Never selects complainant identity or contact columns.
// Excludes archived complaints and their activity areas; baiting requests remain intact.

const APP_ID = '4zm1c9duzo';
const LAYER_LIMIT = 2000;
/** One area is small, so its whole history loads. The limit only guards against a runaway query. */
const AREA_LIMIT = 10_000;

const text = (value: unknown) =>
  value === null || value === undefined ? '' : value instanceof Date ? value.toISOString() : String(value);

const maybeNum = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

export const stringList = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.map(item => String(item)).filter(Boolean);
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.map(item => String(item)).filter(Boolean);
      // A plain value such as "5" or "true" also parses as JSON, and is still one item.
      return typeof parsed === 'string' ? [parsed.trim()].filter(Boolean) : [value.trim()];
    } catch {
      return [value.trim()];
    }
  }
  return [];
};

/** A list of rows built by the database, which can arrive as text. */
export const jsonList = (value: unknown): Array<Record<string, unknown>> => (typeof value === 'string' ? JSON.parse(value) : value) ?? [];

const firstId = (value: unknown): string => stringList(value)[0] ?? '';

/** Where Pestec's notice stands. Larvae or pupae in a catch basin wait for one until a supervisor acts. */
export function failureStatusOf(row: { failureStatus: unknown; standingWaterSource: unknown; mosquitoLifeStage: unknown; otherActivity: unknown }): FailureStatus | '' {
  const saved = FAILURE_STATUSES.find(status => status === row.failureStatus);
  if (saved) return saved;
  const stages = stringList(row.mosquitoLifeStage);
  // Phones with the older form saved larvae only as a tag, with no life stage.
  const failed = stages.length ? isTreatmentFailure(text(row.standingWaterSource), stages) : parseCatchBasinNotes(text(row.otherActivity)).mosquitoLarvaeInCatchBasin;
  return failed ? 'Waiting' : '';
}

const dayOf = (dateOnly: unknown, fallbackTimestamp: unknown): string => {
  const direct = text(dateOnly).slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(direct)) return direct;
  const fallback = text(fallbackTimestamp);
  return fallback ? sfDayOf(fallback) : '';
};

/** The Complaint ID typed on a request, unless that complaint is archived. Only supervisors see archived complaints. */
const enteredId = `CASE WHEN EXISTS (
            SELECT 1 FROM "Complaints" x WHERE COALESCE(x."archived", false) AND UPPER(TRIM(x."complaintId")) = UPPER(TRIM(r."complaintIdEntered"))
          ) THEN NULL ELSE r."complaintIdEntered" END`;

/** The whole city, newest records first, or everything around one point when `area` is given. */
export async function loadActivityMapData(area?: { center: AreaPoint; feet: number }, now = new Date()): Promise<ActivityMapPayload> {
  const box = area && areaBox(area.center, area.feet);
  const params = box ? [box.south, box.north, box.west, box.east] : [];
  const inBox = (latitude: string, longitude: string) => (box ? `${latitude} BETWEEN $1::numeric AND $2::numeric AND ${longitude} BETWEEN $3::numeric AND $4::numeric` : 'true');
  const limit = box ? AREA_LIMIT : LAYER_LIMIT;
  // Each layer asks for one row more than it shows. Zite says a list was cut off only when the query asked for more than it gives.
  const cutOff = (result: { rows: unknown[]; truncated: boolean }) => Boolean(result.truncated) || result.rows.length > limit;
  const [complaintsRes, areasRes, requestsRes, pestecRes, staffRes, links, repeatBasins, openRes] = await Promise.all([
    zite.sql({
      query: `
        SELECT c.id::text AS id,
          c."complaintId" AS "complaintId",
          c."_311CaseNumber" AS "caseNumber311",
          c.address AS address,
          c."crossStreet" AS "crossStreet",
          c."zipCode" AS "zipCode",
          c.latitude AS latitude,
          c.longitude AS longitude,
          c.status AS status,
          c."complaintType" AS "complaintType",
          c."locationType" AS "locationType",
          c."assignedInspector" AS "assignedInspector",
          to_char(c."dateReceived", 'YYYY-MM-DD') AS "dateReceived",
          c.created_at AS "createdAt"
        FROM "Complaints" c
        WHERE NOT COALESCE(c."archived", false) AND ${inBox('c.latitude', 'c.longitude')}
        ORDER BY c."dateReceived" DESC NULLS LAST, c.created_at DESC
        LIMIT ${limit + 1}
      `,
      params,
    }),
    zite.sql({
      query: `
        SELECT a.id::text AS id,
          a.location AS location,
          a."crossStreet" AS "crossStreet",
          COALESCE(NULLIF(a."zipCode", ''), MIN(c."zipCode")) AS "zipCode",
          a.latitude AS latitude,
          a.longitude AS longitude,
          a."locationType" AS "locationType",
          a."signsObserved" AS "signsObserved",
          a."activityLevel" AS "activityLevel",
          a."addedBy" AS "addedBy",
          to_char(a."dateObserved", 'YYYY-MM-DD') AS "dateObserved",
          a.created_at AS "createdAt",
          a."groupKey" AS "groupKey",
          a."pestsObserved" AS "pestsObserved",
          a."otherActivity" AS "otherActivity",
          a."mosquitoReportType" AS "mosquitoReportType",
          a."mosquitoStandingWater" AS "mosquitoStandingWater",
          a."standingWaterSource" AS "standingWaterSource",
          a."mosquitoLifeStage" AS "mosquitoLifeStage",
          a."mosquitoLevel" AS "mosquitoLevel",
          ${PESTICIDE_LINE_SQL} AS "pesticide",
          a."cockroachLocation" AS "cockroachLocation",
          a."noActivityObserved" AS "noActivityObserved",
          a."treatmentPoint" AS "treatmentPoint",
          (
            SELECT f.status FROM "ActivityAreasTreatmentFailures" af JOIN "TreatmentFailures" f ON f.id = af."treatmentFailuresId"
            WHERE af."activityAreasId" = a.id LIMIT 1
          ) AS "failureStatus",
          ${FIRST_COMPLAINT_SQL} AS "complaintRecordId",
          MIN(c."complaintId") AS "complaintId",
          COUNT(DISTINCT r.id) FILTER (WHERE r."sentToPestecAt" IS NOT NULL) AS "sentRequests",
          (array_agg(r.id::text ORDER BY r."requestNumber", r.id))[1] AS "requestId",
          MIN(r."requestNumber") AS "requestNumber",
          MIN(l.id::text) AS "locationRecordId",
          MIN(l."locationId") AS "locationId"
        FROM "ActivityAreas" a
        LEFT JOIN "ActivityAreasComplaints" ac ON ac."activityAreasId" = a.id
        LEFT JOIN "Complaints" c ON c.id = ac."complaintsId"
        LEFT JOIN "ActivityAreasSewerBaitingRequests" ar ON ar."activityAreasId" = a.id
        LEFT JOIN "SewerBaitingRequests" r ON r.id = ar."sewerBaitingRequestsId"
        LEFT JOIN "ActivityAreasInspections" ai ON ai."activityAreasId" = a.id
        LEFT JOIN "InspectionsLocations" il ON il."inspectionsId" = ai."inspectionsId"
        LEFT JOIN "Locations" l ON l.id = il."locationsId"
        WHERE ${inBox('a.latitude', 'a.longitude')}
        GROUP BY a.id
        HAVING NOT COALESCE(BOOL_OR(COALESCE(c."archived", false)), false)
        ORDER BY (COUNT(r.id) FILTER (WHERE r."sentToPestecAt" IS NOT NULL) > 0), a."dateObserved" DESC NULLS LAST, a.created_at DESC
        LIMIT ${limit + 1}
      `,
      params,
    }),
    zite.sql({
      query: `
        SELECT r.id::text AS id,
          r."requestNumber" AS "requestNumber",
          r."locationOfSewer" AS "locationOfSewer",
          r."crossStreet" AS "crossStreet",
          COALESCE(NULLIF(r."zipCode", ''), MIN(c."zipCode")) AS "zipCode",
          r.latitude AS latitude,
          r.longitude AS longitude,
          r."observedRodentActivity" AS "observedRodentActivity",
          r."activityLevel" AS "activityLevel",
          r."requestedBy" AS "requestedBy",
          r.status AS status,
          r."pestecStatus" AS "pestecStatus",
          r."acknowledgedAt" AS "acknowledgedAt",
          r."needsResend" AS "needsResend",
          (
            SELECT to_char(MIN(fv."dateResponded"), 'YYYY-MM-DD') FROM "PestecTreatmentVisitsSewerBaitingRequests" fl
            JOIN "PestecTreatmentVisits" fv ON fv.id = fl."pestecTreatmentVisitsId"
            WHERE fl."sewerBaitingRequestsId" = r.id
          ) AS "firstVisitDay",
          EXISTS (
          SELECT 1 FROM "PestecTreatmentVisitsSewerBaitingRequests" bv
          JOIN "PestecTreatmentLocationsPestecTreatmentVisits" bl ON bl."pestecTreatmentVisitsId" = bv."pestecTreatmentVisitsId"
          JOIN "PestecTreatmentLocations" b ON b.id = bl."pestecTreatmentLocationsId"
          WHERE bv."sewerBaitingRequestsId" = r.id AND b.treated = 'Baited'
        ) AS "baited",
          to_char(r."dateActivityObserved", 'YYYY-MM-DD') AS "dateActivityObserved",
          r."sentToPestecAt" AS "sentToPestecAt",
          r."demoSentAt" AS "demoSentAt",
          r.created_at AS "createdAt",
          ${FIRST_COMPLAINT_SQL} AS "complaintRecordId",
          COALESCE(MIN(c."complaintId"), ${enteredId}) AS "complaintId"
        FROM "SewerBaitingRequests" r
        LEFT JOIN "ComplaintsSewerBaitingRequests" cl ON cl."sewerBaitingRequestsId" = r.id
        LEFT JOIN "Complaints" c ON c.id = cl."complaintsId" AND NOT COALESCE(c."archived", false)
        WHERE ${inBox('r.latitude', 'r.longitude')}
        GROUP BY r.id
        ORDER BY r."dateActivityObserved" DESC NULLS LAST, r.created_at DESC
        LIMIT ${limit + 1}
      `,
      params,
    }),
    zite.sql({
      query: `
        SELECT loc.id::text AS id,
          v.id::text AS "visitId",
          r.id::text AS "requestId",
          r."requestNumber" AS "requestNumber",
          COALESCE(NULLIF(loc.location, ''), r."locationOfSewer") AS location,
          r."crossStreet" AS "crossStreet",
          COALESCE(NULLIF(r."zipCode", ''), MIN(c."zipCode")) AS "zipCode",
          COALESCE(loc.latitude, r.latitude) AS latitude,
          COALESCE(loc.longitude, r.longitude) AS longitude,
          loc."structureType" AS "structureType",
          loc."structureId" AS "structureId",
          loc.treated AS treated,
          loc."baitProduct" AS "baitProduct",
          loc."baitEaten" AS "baitEaten",
          COALESCE(loc.obstructed, false) AS obstructed,
          loc."obstructionTypes" AS "obstructionTypes",
          loc."missingHardware" AS "missingHardware",
          COALESCE(loc."hardwareReplaced", false) AS "hardwareReplaced",
          loc."standingWater" AS "standingWater",
          loc."mosquitoesSeen" AS "mosquitoesSeen",
          loc."mosquitoLevel" AS "mosquitoLevel",
          v."visitType" AS "visitType",
          v."pestecTechnician" AS "pestecTechnician",
          r."requestedBy" AS "requestedBy",
          to_char(v."dateResponded", 'YYYY-MM-DD') AS "dateResponded",
          loc.created_at AS "createdAt",
          ${FIRST_COMPLAINT_SQL} AS "complaintRecordId",
          COALESCE(MIN(c."complaintId"), ${enteredId}) AS "complaintId"
        FROM "PestecTreatmentLocations" loc
        LEFT JOIN "PestecTreatmentLocationsPestecTreatmentVisits" lv ON lv."pestecTreatmentLocationsId" = loc.id
        LEFT JOIN "PestecTreatmentVisits" v ON v.id = lv."pestecTreatmentVisitsId"
        LEFT JOIN "PestecTreatmentLocationsSewerBaitingRequests" lr ON lr."pestecTreatmentLocationsId" = loc.id
        LEFT JOIN "PestecTreatmentVisitsSewerBaitingRequests" vr ON vr."pestecTreatmentVisitsId" = v.id
        LEFT JOIN "SewerBaitingRequests" r ON r.id = COALESCE(lr."sewerBaitingRequestsId", vr."sewerBaitingRequestsId")
        LEFT JOIN "ComplaintsSewerBaitingRequests" cl ON cl."sewerBaitingRequestsId" = r.id
        LEFT JOIN "Complaints" c ON c.id = cl."complaintsId" AND NOT COALESCE(c."archived", false)
        WHERE ${inBox('COALESCE(loc.latitude, r.latitude)', 'COALESCE(loc.longitude, r.longitude)')}
        GROUP BY loc.id, v.id, r.id
        ORDER BY v."dateResponded" DESC NULLS LAST, loc.created_at DESC
        LIMIT ${limit + 1}
      `,
      params,
    }),
    zite.auth.findAllUsers({ appIds: [APP_ID], limit: 200, sort: [{ field: 'name', direction: 'asc' }] }),
    loadSupportLinks(),
    loadRepeatBasins(),
    // The same complaints the Open filter on the Complaints page finds.
    zite.sql({
      query: `SELECT c."assignedInspector" AS "assignedInspector", COUNT(*) AS count FROM "Complaints" c
        WHERE c.status = 'Open' AND NOT COALESCE(c."archived", false) GROUP BY c."assignedInspector"`,
      params: [],
    }),
  ]);
  const repeats = repeatCounts(repeatBasins);
  const support = supportByActivity(links);
  const supportingIds = new Map(links.map(link => [link.id, link.supportingIds]));

  const staff: MapStaffMember[] = staffRes.records
    .map(user => ({ id: user.id, name: user.name?.trim() || user.email }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const staffById = new Map(staff.map(member => [member.id, member.name]));

  const complaints: MapComplaintItem[] = complaintsRes.rows.slice(0, limit).map(raw => {
    const technicianId = firstId(raw.assignedInspector);
    return {
      id: text(raw.id),
      kind: 'complaints',
      complaintId: text(raw.complaintId),
      caseNumber311: text(raw.caseNumber311),
      address: text(raw.address),
      crossStreet: text(raw.crossStreet),
      zipCode: text(raw.zipCode),
      latitude: maybeNum(raw.latitude),
      longitude: maybeNum(raw.longitude),
      status: text(raw.status) || 'Open',
      complaintType: text(raw.complaintType),
      locationType: text(raw.locationType),
      technicianId,
      technicianName: staffById.get(technicianId) ?? '',
      dateDay: dayOf(raw.dateReceived, raw.createdAt),
    };
  });

  const areas: MapActivityAreaItem[] = areasRes.rows.slice(0, limit).map(raw => {
    const technicianId = firstId(raw.addedBy);
    const [signs, pests] = [stringList(raw.signsObserved), stringList(raw.pestsObserved)];
    return {
      id: text(raw.id),
      kind: 'areas',
      complaintRecordId: text(raw.complaintRecordId),
      complaintId: text(raw.complaintId),
      location: text(raw.location),
      crossStreet: text(raw.crossStreet),
      zipCode: text(raw.zipCode),
      latitude: maybeNum(raw.latitude),
      longitude: maybeNum(raw.longitude),
      locationType: text(raw.locationType),
      signsObserved: signs,
      activityLevel: text(raw.activityLevel),
      mosquitoLevel: text(raw.mosquitoLevel),
      failureStatus: failureStatusOf({ failureStatus: raw.failureStatus, standingWaterSource: raw.standingWaterSource, mosquitoLifeStage: raw.mosquitoLifeStage, otherActivity: raw.otherActivity }),
      technicianId,
      technicianName: staffById.get(technicianId) ?? '',
      state: activityState({ sentRequests: Number(raw.sentRequests ?? 0), openRequestId: text(raw.requestId) }),
      requestId: text(raw.requestId),
      requestNumber: text(raw.requestNumber),
      locationRecordId: text(raw.locationRecordId),
      locationId: text(raw.locationId),
      noActivityObserved: !isRodentActivity({
        noActivityObserved: Boolean(raw.noActivityObserved),
        groupKey: text(raw.groupKey),
        signs,
        pests,
      }),
      pests,
      pestDetails: staffPestDetails({ ...raw, pesticide: raw.pesticide, mosquitoLifeStage: stringList(raw.mosquitoLifeStage) }, pests, text(raw.otherActivity)),
      repeatCount: repeats.get(text(raw.id)) ?? 0,
      otherPestsOnly: isOtherPestsOnly({ pests, signs, otherActivity: text(raw.otherActivity) }),
      treatmentPoint: text(raw.treatmentPoint),
      supports: support.get(text(raw.id))?.supports ?? [],
      coveredBy: support.get(text(raw.id))?.coveredBy ?? null,
      dateDay: dayOf(raw.dateObserved, raw.createdAt),
    };
  });

  const requests: MapBaitingRequestItem[] = requestsRes.rows.slice(0, limit).map(raw => {
    const technicianId = firstId(raw.requestedBy);
    const sentToPestecAt = text(raw.sentToPestecAt);
    const demoSentAt = text(raw.demoSentAt);
    const firstVisitDay = text(raw.firstVisitDay);
    const { overdue, acknowledgementLate } = pestecTiming({
      sentToPestecAt, emailFirstOpenedAt: '', acknowledgedAt: text(raw.acknowledgedAt), pestecStatus: text(raw.pestecStatus),
      pestecVisits: firstVisitDay ? [{ dateResponded: firstVisitDay }] : [],
    }, now);
    return {
      id: text(raw.id),
      kind: 'requests',
      requestNumber: text(raw.requestNumber),
      complaintRecordId: text(raw.complaintRecordId),
      complaintId: text(raw.complaintId),
      location: text(raw.locationOfSewer),
      crossStreet: text(raw.crossStreet),
      zipCode: text(raw.zipCode),
      latitude: maybeNum(raw.latitude),
      longitude: maybeNum(raw.longitude),
      signsObserved: stringList(raw.observedRodentActivity),
      activityLevel: text(raw.activityLevel),
      technicianId,
      technicianName: staffById.get(technicianId) ?? '',
      dateDay: dayOf(raw.dateActivityObserved, raw.createdAt),
      status: text(raw.status) || 'Not sent',
      pestecStatus: text(raw.pestecStatus),
      baited: Boolean(raw.baited),
      sentToPestecAt,
      overdue,
      acknowledgementLate,
      needsResend: Boolean(raw.needsResend),
      isTestSendOnly: Boolean(demoSentAt && !sentToPestecAt),
      supportingIds: supportingIds.get(text(raw.id)) ?? [],
    };
  });

  const pestec: MapPestecLocationItem[] = pestecRes.rows.slice(0, limit).map(raw => {
    const technicianId = firstId(raw.requestedBy);
    return {
      id: text(raw.id),
      kind: 'pestec',
      visitId: text(raw.visitId),
      requestId: text(raw.requestId),
      requestNumber: text(raw.requestNumber),
      complaintRecordId: text(raw.complaintRecordId),
      complaintId: text(raw.complaintId),
      location: text(raw.location),
      crossStreet: text(raw.crossStreet),
      zipCode: text(raw.zipCode),
      latitude: maybeNum(raw.latitude),
      longitude: maybeNum(raw.longitude),
      structureType: text(raw.structureType),
      structureId: text(raw.structureId),
      treated: text(raw.treated),
      baitProduct: text(raw.baitProduct),
      baitEaten: text(raw.baitEaten),
      obstructed: Boolean(raw.obstructed),
      obstructionTypes: stringList(raw.obstructionTypes),
      missingHardware: stringList(raw.missingHardware).filter(item => item !== 'None'),
      hardwareReplaced: Boolean(raw.hardwareReplaced),
      standingWater: text(raw.standingWater),
      mosquitoesSeen: text(raw.mosquitoesSeen),
      mosquitoLevel: text(raw.mosquitoLevel),
      visitType: text(raw.visitType),
      pestecTechnician: text(raw.pestecTechnician),
      technicianId,
      technicianName: staffById.get(technicianId) ?? '',
      dateDay: dayOf(raw.dateResponded, raw.createdAt),
    };
  });

  return {
    today: sfDayOf(now),
    complaints,
    openComplaints: openRes.rows.map(raw => ({ technicianId: firstId(raw.assignedInspector), count: Number(raw.count) })),
    areas,
    requests,
    pestec,
    staff,
    truncated: {
      complaints: cutOff(complaintsRes),
      areas: cutOff(areasRes),
      requests: cutOff(requestsRes),
      pestec: cutOff(pestecRes),
    },
  };
}
