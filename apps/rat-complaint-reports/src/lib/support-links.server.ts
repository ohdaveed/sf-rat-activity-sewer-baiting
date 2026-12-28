import { zite } from './db.server';
import { PAGE_SIZE, readAllPages, uuidsOnly } from './sql-pages';
import type { SupportLink } from './source-request';
import { isTestSending } from './test-sends.server';

const text = (value: unknown) => (value === null || value === undefined ? '' : String(value));

/** Requests with the activity that backs them, for some activity or all of it. Rows whose request or activity is gone are left out. */
export async function loadSupportLinks(activityIds?: readonly string[]): Promise<SupportLink[]> {
  const ids = activityIds && uuidsOnly(activityIds);
  if (ids && !ids.length) return [];
  const rows = await readAllPages(async afterId => (await zite.sql({
    query: `
      SELECT s.id::text AS id,
        COALESCE(s.covered, false) AS covered,
        a.id::text AS "activityId",
        r.id::text AS "requestId",
        r."requestNumber" AS "requestNumber",
        r."pestecStatus" AS "pestecStatus",
        r."sentToPestecAt" AS "sentToPestecAt",
        r."demoSentAt" AS "demoSentAt",
        EXISTS (
          SELECT 1 FROM "PestecTreatmentVisitsSewerBaitingRequests" bv
          JOIN "PestecTreatmentLocationsPestecTreatmentVisits" bl ON bl."pestecTreatmentVisitsId" = bv."pestecTreatmentVisitsId"
          JOIN "PestecTreatmentLocations" b ON b.id = bl."pestecTreatmentLocationsId"
          WHERE bv."sewerBaitingRequestsId" = r.id AND b.treated = 'Baited'
        ) AS baited
      FROM "RequestSupport" s
      JOIN "RequestSupportSewerBaitingRequests" sr ON sr."requestSupportId" = s.id
      JOIN "SewerBaitingRequests" r ON r.id = sr."sewerBaitingRequestsId"
      JOIN "ActivityAreasRequestSupport" sa ON sa."requestSupportId" = s.id
      JOIN "ActivityAreas" a ON a.id = sa."activityAreasId"
      WHERE s.id > $1::uuid ${ids ? 'AND a.id = ANY(ARRAY(SELECT jsonb_array_elements_text($2::jsonb)::uuid))' : ''}
      ORDER BY s.id
      LIMIT ${PAGE_SIZE}
    `,
    params: ids ? [afterId, JSON.stringify(ids)] : [afterId],
  })).rows as Array<Record<string, unknown>>);
  // A test send counts only while every email is a test, so it stops covering real activity after go-live.
  const testsCount = rows.some(row => row.demoSentAt && !row.sentToPestecAt) && await isTestSending();
  const links = new Map<string, SupportLink>();
  for (const row of rows) {
    const id = text(row.requestId);
    const link = links.get(id) ?? {
      id, requestNumber: text(row.requestNumber), supportingIds: [], coveredIds: [], sent: Boolean(row.sentToPestecAt || (testsCount && row.demoSentAt)), pestecStatus: text(row.pestecStatus), baited: Boolean(row.baited),
    };
    link.supportingIds.push(text(row.activityId));
    if (row.covered) link.coveredIds.push(text(row.activityId));
    links.set(id, link);
  }
  return [...links.values()].sort((a, b) => a.requestNumber.localeCompare(b.requestNumber));
}
