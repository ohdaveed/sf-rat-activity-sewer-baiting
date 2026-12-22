import { zite } from 'zitejs/db';
import { sfDayOf } from './pestec-timing';
import type {
  ActivityMapPayload,
  MapActivityAreaItem,
  MapBaitingRequestItem,
  MapComplaintItem,
  MapStaffMember,
} from './activity-map.types';

// Read-only SQL behind the San Francisco Activity Map (§4.8).
// Never selects complainant identity or contact columns.
// Excludes archived complaints and their activity areas; baiting requests remain intact.

const APP_ID = '4zm1c9duzo';
const LAYER_LIMIT = 2000;

const text = (value: unknown) =>
  value === null || value === undefined ? '' : value instanceof Date ? value.toISOString() : String(value);

const maybeNum = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const stringList = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.map(item => String(item)).filter(Boolean);
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.map(item => String(item)).filter(Boolean);
    } catch {
      return [value.trim()];
    }
  }
  return [];
};

const firstId = (value: unknown): string => stringList(value)[0] ?? '';

const dayOf = (dateOnly: unknown, fallbackTimestamp: unknown): string => {
  const direct = text(dateOnly).slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(direct)) return direct;
  const fallback = text(fallbackTimestamp);
  return fallback ? sfDayOf(fallback) : '';
};

export async function loadActivityMapData(now = new Date()): Promise<ActivityMapPayload> {
  const [complaintsRes, areasRes, requestsRes, staffRes] = await Promise.all([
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
          c."locationType" AS "locationType",
          c."assignedInspector" AS "assignedInspector",
          to_char(c."dateReceived", 'YYYY-MM-DD') AS "dateReceived",
          c.created_at AS "createdAt"
        FROM "Complaints" c
        WHERE NOT COALESCE(c."archived", false)
        ORDER BY c."dateReceived" DESC NULLS LAST, c.created_at DESC
        LIMIT ${LAYER_LIMIT}
      `,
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
          MIN(c.id::text) AS "complaintRecordId",
          MIN(c."complaintId") AS "complaintId"
        FROM "ActivityAreas" a
        LEFT JOIN "ActivityAreasComplaints" ac ON ac."activityAreasId" = a.id
        LEFT JOIN "Complaints" c ON c.id = ac."complaintsId"
        GROUP BY a.id
        HAVING NOT COALESCE(BOOL_OR(COALESCE(c."archived", false)), false)
        ORDER BY a."dateObserved" DESC NULLS LAST, a.created_at DESC
        LIMIT ${LAYER_LIMIT}
      `,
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
          to_char(r."dateActivityObserved", 'YYYY-MM-DD') AS "dateActivityObserved",
          r."sentToPestecAt" AS "sentToPestecAt",
          r."demoSentAt" AS "demoSentAt",
          r.created_at AS "createdAt",
          MIN(c.id::text) AS "complaintRecordId",
          COALESCE(MIN(c."complaintId"), r."complaintIdEntered") AS "complaintId"
        FROM "SewerBaitingRequests" r
        LEFT JOIN "ComplaintsSewerBaitingRequests" cl ON cl."sewerBaitingRequestsId" = r.id
        LEFT JOIN "Complaints" c ON c.id = cl."complaintsId" AND NOT COALESCE(c."archived", false)
        GROUP BY r.id
        ORDER BY r."dateActivityObserved" DESC NULLS LAST, r.created_at DESC
        LIMIT ${LAYER_LIMIT}
      `,
    }),
    zite.auth.findAllUsers({ appIds: [APP_ID], limit: 200, sort: [{ field: 'name', direction: 'asc' }] }),
  ]);

  const staff: MapStaffMember[] = staffRes.records
    .map(user => ({ id: user.id, name: user.name?.trim() || user.email }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const staffById = new Map(staff.map(member => [member.id, member.name]));

  const complaints: MapComplaintItem[] = complaintsRes.rows.map(raw => {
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
      locationType: text(raw.locationType),
      technicianId,
      technicianName: staffById.get(technicianId) ?? '',
      dateDay: dayOf(raw.dateReceived, raw.createdAt),
    };
  });

  const areas: MapActivityAreaItem[] = areasRes.rows.map(raw => {
    const technicianId = firstId(raw.addedBy);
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
      signsObserved: stringList(raw.signsObserved),
      activityLevel: text(raw.activityLevel),
      technicianId,
      technicianName: staffById.get(technicianId) ?? '',
      dateDay: dayOf(raw.dateObserved, raw.createdAt),
    };
  });

  const requests: MapBaitingRequestItem[] = requestsRes.rows.map(raw => {
    const technicianId = firstId(raw.requestedBy);
    const sentToPestecAt = text(raw.sentToPestecAt);
    const demoSentAt = text(raw.demoSentAt);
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
      sentToPestecAt,
      isTestSendOnly: Boolean(demoSentAt && !sentToPestecAt),
    };
  });

  return {
    today: sfDayOf(now),
    complaints,
    areas,
    requests,
    staff,
    truncated: {
      complaints: complaintsRes.truncated,
      areas: areasRes.truncated,
      requests: requestsRes.truncated,
    },
  };
}
