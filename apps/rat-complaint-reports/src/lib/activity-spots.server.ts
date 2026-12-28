import { PESTICIDE_LINE_SQL } from './pesticide.server';
import { zite } from './db.server';
import { activityState, isRodentActivity, type ReviewSpot } from './activity-groups';
import { wasBackdated } from './activity-row';
import { APP_ID } from './app-id';
import { sfDayOf } from './pestec-timing';
import { cleanAttachments } from './attachments';
import { readCorrections } from './pesticide';
import { parseSignLevels } from './sign-levels';
import { supportByActivity } from './source-request';
import { loadSupportLinks } from './support-links.server';
import { PAGE_SIZE, readAllPages, uuidsOnly } from './sql-pages';
import { staffPestDetails } from './baiting-logic';

// Logged activity as supervisors review it, with its inspection, location and request.

const text = (value: unknown) => (value === null || value === undefined ? '' : value instanceof Date ? value.toISOString() : String(value));
const iso = (value: unknown) => {
  const time = value ? Date.parse(text(value)) : Number.NaN;
  return Number.isFinite(time) ? new Date(time).toISOString() : '';
};
const num = (value: unknown) => (value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? null : Number(value));
const parsed = (value: unknown): unknown => {
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch { return null; }
};
const list = (value: unknown): unknown[] => { const items = parsed(value); return Array.isArray(items) ? items.filter(Boolean) : []; };
const strings = (value: unknown) => list(value).map(String);

/** Activity by id or by location, whatever its state. "None found" records are left out unless asked for. */
export type SpotFilter = { ids: readonly string[] } | { locationIds: readonly string[]; includeNone?: boolean };

/** Activity not yet sent to Pestec, or everything that matches a filter. */
export async function loadReviewSpots(filter?: SpotFilter): Promise<ReviewSpot[]> {
  const values = !filter ? [] : uuidsOnly('ids' in filter ? filter.ids : filter.locationIds);
  if (filter && !values.length) return [];
  const includeNone = Boolean(filter && 'includeNone' in filter && filter.includeNone);
  const column = filter && 'ids' in filter ? 'a.id' : 'il."locationsId"';
  const only = filter ? `AND ${column} = ANY(ARRAY(SELECT jsonb_array_elements_text($2::jsonb)::uuid))` : '';
  // Every page is read: a pin missing here would never reach Pestec.
  const readPage = async (afterId: string) => (await zite.sql({
      query: `
        SELECT a.id::text AS id,
          a."groupKey" AS "groupKey",
          a."loggedAt" AS "loggedAt",
          a.created_at AS "createdAt",
          to_char(a."dateObserved", 'YYYY-MM-DD') AS "dateObserved",
          a.location AS location,
          a."crossStreet" AS "crossStreet",
          a."zipCode" AS "zipCode",
          a.latitude AS latitude,
          a.longitude AS longitude,
          a."signsObserved" AS "signsObserved",
          a."signLevels" AS "signLevels",
          a."activityLevel" AS "activityLevel",
          a."pestsObserved" AS "pestsObserved",
          a."otherActivity" AS "otherActivity",
          a."mosquitoReportType" AS "mosquitoReportType",
          a."mosquitoStandingWater" AS "mosquitoStandingWater",
          a."standingWaterSource" AS "standingWaterSource",
          a."mosquitoLifeStage" AS "mosquitoLifeStage",
          a."mosquitoLevel" AS "mosquitoLevel",
          ${PESTICIDE_LINE_SQL} AS "pesticide",
          a."cockroachLocation" AS "cockroachLocation",
          a."foodAndGarbageSources" AS "foodAndGarbageSources",
          a."harborageSitesObserved" AS "harborageSitesObserved",
          a."treeWellsWithActivity" AS "treeWellsWithActivity",
          a."catchBasinsWithActivity" AS "catchBasinsWithActivity",
          a."noActivityObserved" AS "noActivityObserved",
          a."treatmentPoint" AS "treatmentPoint",
          a."exactSpot" AS "exactSpot",
          a."photoSkipped" AS "photoSkipped",
          a."activityEdits" AS "activityEdits",
          MIN(ai."inspectionsId"::text) AS "inspectionId",
          MIN(il."locationsId"::text) AS "locationRecordId",
          a.details AS details,
          a.photos AS photos,
          a."addedBy" AS "addedBy",
          jsonb_agg(DISTINCT c.id::text) AS "complaintIds",
          jsonb_agg(DISTINCT c."complaintId") AS "complaintNumbers",
          COUNT(DISTINCT r.id) FILTER (WHERE r."sentToPestecAt" IS NOT NULL) AS "sentRequests",
          MIN(r.id::text) FILTER (WHERE r."sentToPestecAt" IS NULL) AS "openRequestId",
          MIN(r."requestNumber") FILTER (WHERE r."sentToPestecAt" IS NULL) AS "openRequestNumber"
        FROM "ActivityAreas" a
        LEFT JOIN "ActivityAreasComplaints" ac ON ac."activityAreasId" = a.id
        LEFT JOIN "Complaints" c ON c.id = ac."complaintsId"
        LEFT JOIN "ActivityAreasSewerBaitingRequests" ar ON ar."activityAreasId" = a.id
        LEFT JOIN "SewerBaitingRequests" r ON r.id = ar."sewerBaitingRequestsId"
        LEFT JOIN "ActivityAreasInspections" ai ON ai."activityAreasId" = a.id
        LEFT JOIN "InspectionsLocations" il ON il."inspectionsId" = ai."inspectionsId"
        WHERE a.id > $1::uuid ${only}
        GROUP BY a.id
        HAVING NOT COALESCE(BOOL_OR(COALESCE(c."archived", false)), false)
          ${filter ? '' : 'AND COUNT(r.id) FILTER (WHERE r."sentToPestecAt" IS NOT NULL) = 0 AND NOT COALESCE(a."noActivityObserved", false)'}
        ORDER BY a.id
        LIMIT ${PAGE_SIZE}
      `,
      params: filter ? [afterId, JSON.stringify(values)] : [afterId],
    })).rows as Array<Record<string, unknown>>;
  const [rows, users, links] = await Promise.all([
    readAllPages(readPage),
    zite.auth.findAllUsers({ appIds: [APP_ID], limit: 200 }),
    loadSupportLinks(filter && 'ids' in filter ? values : undefined),
  ]);
  const support = supportByActivity(links);
  // Newest first.
  rows.sort((a, b) => iso(b.createdAt).localeCompare(iso(a.createdAt)) || text(a.id).localeCompare(text(b.id)));
  const names = new Map(users.records.map(user => [user.id, user.name?.trim() || user.email]));

  return rows.flatMap((row): ReviewSpot[] => {
    const signs = strings(row.signsObserved);
    const pests = strings(row.pestsObserved);
    const groupKey = text(row.groupKey);
    const noActivity = Boolean(row.noActivityObserved);
    if (!(includeNone && noActivity) && !isRodentActivity({ noActivityObserved: noActivity, groupKey, signs, pests })) return [];
    const loggedAt = iso(row.loggedAt) || iso(row.createdAt);
    const dateObserved = text(row.dateObserved) || (loggedAt ? sfDayOf(loggedAt) : '');
    const requestId = text(row.openRequestId);
    const addedBy = Array.isArray(parsed(row.addedBy)) ? strings(row.addedBy)[0] : text(row.addedBy);
    return [{
      id: text(row.id),
      groupKey,
      loggedAt,
      dateObserved,
      backdated: wasBackdated({ dateObserved, loggedAt, reportType: text(row.mosquitoReportType) }),
      location: text(row.location),
      crossStreet: text(row.crossStreet),
      zipCode: text(row.zipCode),
      latitude: num(row.latitude),
      longitude: num(row.longitude),
      signs,
      signLevels: parseSignLevels(row.signLevels),
      activityLevel: text(row.activityLevel),
      pests,
      pestDetails: staffPestDetails({ ...row, pesticide: row.pesticide, mosquitoLifeStage: strings(row.mosquitoLifeStage) }, pests, text(row.otherActivity)),
      otherActivity: text(row.otherActivity),
      foodAndGarbageSources: text(row.foodAndGarbageSources),
      harborageSitesObserved: text(row.harborageSitesObserved),
      treeWellsWithActivity: num(row.treeWellsWithActivity),
      catchBasinsWithActivity: num(row.catchBasinsWithActivity),
      details: text(row.details),
      photos: cleanAttachments(list(row.photos) as Parameters<typeof cleanAttachments>[0]).map(({ url, filename }) => ({ url, filename: filename || 'photo' })),
      technicianId: addedBy ?? '',
      technicianName: names.get(addedBy ?? '') ?? 'Staff member',
      complaintIds: strings(row.complaintIds),
      complaintNumbers: strings(row.complaintNumbers),
      state: activityState({ sentRequests: Number(row.sentRequests ?? 0), openRequestId: requestId }),
      requestId,
      requestNumber: text(row.openRequestNumber),
      inspectionId: text(row.inspectionId),
      locationRecordId: text(row.locationRecordId),
      treatmentPoint: text(row.treatmentPoint),
      exactSpot: text(row.exactSpot),
      photoSkipped: Boolean(row.photoSkipped),
      noActivity,
      edits: readCorrections(row.activityEdits),
      supports: support.get(text(row.id))?.supports ?? [],
      coveredBy: support.get(text(row.id))?.coveredBy ?? null,
    }];
  });
}
