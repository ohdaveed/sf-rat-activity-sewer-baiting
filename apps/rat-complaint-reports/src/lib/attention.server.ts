import { zite } from './db.server';
import { text } from './row-values';
import { waitsForReview } from './activity-groups';
import { loadReviewSpots } from './activity-spots.server';
import { countRequests, countToReview, type RequestCounts, type CountedRequest, type WaitingCounts } from './attention';
import { loadStillMissed } from './missed-places.server';
import { PAGE_SIZE, readAllPages } from './sql-pages';
import { isDemoText } from './review-board';
import { stillToSend } from './treatment-failures';
import { loadTreatmentFailures } from './treatment-failures.server';
import { summaryRecipients } from './waiting-email';


/** Requests Pestec has and hasn't finished, and any with a report still to review. */
export async function loadRequestCounts(now = new Date()): Promise<RequestCounts> {
  const rows = await readAllPages(async afterId => (await zite.sql({
    query: `
      SELECT r.id::text AS id, r."pestecStatus" AS "pestecStatus",
        r."sentToPestecAt" AS "sentToPestecAt", r."acknowledgedAt" AS "acknowledgedAt", r."emailFirstOpenedAt" AS "emailFirstOpenedAt",
        to_char(MIN(v."dateResponded"), 'YYYY-MM-DD') AS "firstVisitDay",
        COUNT(DISTINCT v.id) FILTER (WHERE v."reviewStatus" IS DISTINCT FROM 'Reviewed') AS "unreviewed",
        COUNT(c.id) > 0 AS "hasComplaint"
      FROM "SewerBaitingRequests" r
      LEFT JOIN "PestecTreatmentVisitsSewerBaitingRequests" vl ON vl."sewerBaitingRequestsId" = r.id
      LEFT JOIN "PestecTreatmentVisits" v ON v.id = vl."pestecTreatmentVisitsId"
      LEFT JOIN "ComplaintsSewerBaitingRequests" cl ON cl."sewerBaitingRequestsId" = r.id
      LEFT JOIN "Complaints" c ON c.id = cl."complaintsId" AND NOT COALESCE(c."archived", false)
      WHERE r.id > $1::uuid
      GROUP BY r.id
      HAVING (COALESCE(r."pestecStatus", '') NOT IN ('Treated', 'Closed') AND r."sentToPestecAt" IS NOT NULL)
        OR COUNT(DISTINCT v.id) FILTER (WHERE v."reviewStatus" IS DISTINCT FROM 'Reviewed') > 0
      ORDER BY r.id
      LIMIT ${PAGE_SIZE}
    `,
    params: [afterId],
  })).rows);
  return countRequests(rows.map((raw): CountedRequest => ({
    sentToPestecAt: text(raw.sentToPestecAt), emailFirstOpenedAt: text(raw.emailFirstOpenedAt), acknowledgedAt: text(raw.acknowledgedAt),
    pestecStatus: text(raw.pestecStatus), firstVisitDay: text(raw.firstVisitDay), unreviewed: Number(raw.unreviewed ?? 0), hasComplaint: Boolean(raw.hasComplaint),
  })), now);
}

export async function loadReviewCount(): Promise<{ toReview: number; failures: number }> {
  const [spots, failures] = await Promise.all([loadReviewSpots(), loadTreatmentFailures()]);
  return { toReview: countToReview(spots), failures: failures.filter(stillToSend).length };
}

/** The number beside Review. `demo` is how much of it Review leaves out while demo and test records are hidden, by the same rules. */
export async function loadReviewNavCount(): Promise<{ count: number; demo: number }> {
  const [spots, failures] = await Promise.all([loadReviewSpots(), loadTreatmentFailures()]);
  const toSend = failures.filter(stillToSend);
  const waiting = spots.filter(waitsForReview);
  const ids = [...new Set(waiting.map(spot => spot.locationRecordId).filter(Boolean))];
  const addresses = new Map<string, string>();
  if (ids.length) {
    const { records } = await zite.locations.findAll({ filters: { id: { in: ids } }, fields: ['address'], limit: 2000 });
    for (const record of records) addresses.set(record.id, record.address ?? '');
  }
  const isDemo = (spot: (typeof waiting)[number]) => isDemoText(spot.locationRecordId ? addresses.get(spot.locationRecordId) : spot.location);
  return {
    count: countToReview(waiting) + toSend.length,
    demo: countToReview(waiting.filter(isDemo)) + toSend.filter(item => isDemoText(item.location)).length,
  };
}

export async function loadWaitingCounts(now = new Date()): Promise<WaitingCounts> {
  const [review, { withoutComplaint: _withoutComplaint, ...requests }, missed] = await Promise.all([loadReviewCount(), loadRequestCounts(now), loadStillMissed()]);
  return { ...review, ...requests, missedPlaces: missed.length };
}

/** Who gets the weekday summary. Throws when there is nobody, so the automation fails where it can be seen. */
export async function loadSummaryRecipients(): Promise<string[]> {
  const [listed, supervisors] = await Promise.all([
    zite.emailRecipients.findAll({ filters: { recipientType: 'Daily summary' }, limit: 100 }),
    zite.supervisors.findAll({ limit: 200 }),
  ]);
  const to = summaryRecipients(listed.records.map(record => record.email ?? ''), supervisors.records.map(record => record.email ?? ''));
  if (!to.length) throw new Error('The weekday waiting summary has nobody to go to. Add a supervisor or a Daily summary address in Settings.');
  return to;
}
