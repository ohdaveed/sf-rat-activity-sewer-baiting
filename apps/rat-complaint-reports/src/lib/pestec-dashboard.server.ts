import { pucIdSql, undilutedOzSql, zite } from './db.server';
import { text } from './row-values';
import { daysBetween, responsePeriod, responseWeeks, withEveryMonth, withEveryWeek, type SentRequest } from './pestec-response';
import { loadStillMissed } from './missed-places.server';
import { FIRST_COMPLAINT_SQL } from './sql-pages';
import { treatmentPointLabel } from './locations';
import { idText } from './structure-ids';
import { addDays, firstSentAt, pestecTiming, sfDayOf } from './pestec-timing';
import { shownReviewNote } from './visit-review';
import { HEAVY_TAKE, MOSQUITO_SEEN, UNRATED } from './pestec-dashboard.types';
import type { AwaitingRow, DashboardRange, FindingRow, PeriodTotals, PestecDashboard, ProductRow, ReviewRow, UnfinishedRow } from './pestec-dashboard.types';

// Read-only queries behind the Pestec dashboard. Never reads complainant fields.
// Periods are San Francisco calendar days; a report belongs to the day Pestec responded (Date Responded).

const ROW_LIMIT = 500;
const num = (value: unknown) => Number(value ?? 0) || 0;
/** Nothing recorded stays empty, so it never reads as zero. */
const amount = (value: unknown) => (value === null || value === undefined ? null : num(value));
const list = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);
const sqlList = (values: readonly string[]) => values.map(value => `'${value.replace(/'/g, "''")}'`).join(', ');

/** Missing wire or PVC that Pestec didn't replace on that visit. */
const MISSING_HARDWARE_SQL = `(NOT COALESCE(loc."hardwareReplaced", false) AND (COALESCE(loc."missingHardware" @> '["Wire"]'::jsonb, false) OR COALESCE(loc."missingHardware" @> '["PVC bait station"]'::jsonb, false)))`;
const MOSQUITO_SQL = `loc."mosquitoesSeen" IN (${sqlList(MOSQUITO_SEEN)})`;
const OBSTRUCTED_SQL = `COALESCE(loc.obstructed, false)`;
/** The visit answers no request that really went to Pestec. A test send leaves Sent To Pestec At empty. */
const UNSENT_VISIT_SQL = `NOT EXISTS (
  SELECT 1 FROM "PestecTreatmentVisitsSewerBaitingRequests" sv
  JOIN "SewerBaitingRequests" sr ON sr.id = sv."sewerBaitingRequestsId"
  WHERE sv."pestecTreatmentVisitsId" = v.id AND sr."sentToPestecAt" IS NOT NULL
)`;

// Each location row with its visit, and the visit's baiting request and complaint (any one, if several).
const LOCATION_JOINS = `
  FROM "PestecTreatmentLocations" loc
  JOIN "PestecTreatmentLocationsPestecTreatmentVisits" lv ON lv."pestecTreatmentLocationsId" = loc.id
  JOIN "PestecTreatmentVisits" v ON v.id = lv."pestecTreatmentVisitsId"
`;

/** The address on the request that "requestId" names. */
const REQUEST_ADDRESS_SQL = `(array_agg(r."locationOfSewer" ORDER BY r."requestNumber", r.id))[1] AS "locationOfSewer", (array_agg(r."zipCode" ORDER BY r."requestNumber", r.id))[1] AS "zipCode"`;
const REQUEST_CROSS_STREET_SQL = `(array_agg(r."crossStreet" ORDER BY r."requestNumber", r.id))[1] AS "crossStreet"`;

/** The newest locations with one kind of problem. Each kind has its own limit, so many of one never push out the other. */
const loadFindings = (condition: string, from: string, toExclusive: string) => zite.sql({
  query: `
    SELECT loc.id::text AS "locationId", to_char(v."dateResponded", 'YYYY-MM-DD') AS "dateResponded",
      loc."structureType" AS "structureType", loc."structureId" AS "structureId", ${pucIdSql()} AS "pucId", loc.location AS location,
      ${OBSTRUCTED_SQL} AS obstructed, loc."obstructionTypes" AS "obstructionTypes", loc."obstructionNotes" AS "obstructionNotes",
      loc."missingHardware" AS "missingHardware", COALESCE(loc."hardwareReplaced", false) AS "hardwareReplaced",
      loc."mosquitoesSeen" AS "mosquitoesSeen", loc."mosquitoLevel" AS "mosquitoLevel", loc."standingWater" AS "standingWater",
      (array_agg(r.id::text ORDER BY r."requestNumber", r.id))[1] AS "requestId", ${REQUEST_ADDRESS_SQL}, ${REQUEST_CROSS_STREET_SQL}, MIN(r."requestNumber") AS "requestNumber", ${FIRST_COMPLAINT_SQL} AS "complaintRecordId", MIN(c."complaintId") AS "complaintId"
    ${LOCATION_JOINS}
    LEFT JOIN "PestecTreatmentVisitsSewerBaitingRequests" vl ON vl."pestecTreatmentVisitsId" = v.id
    LEFT JOIN "SewerBaitingRequests" r ON r.id = vl."sewerBaitingRequestsId"
    LEFT JOIN "ComplaintsSewerBaitingRequests" cl ON cl."sewerBaitingRequestsId" = r.id
    LEFT JOIN "Complaints" c ON c.id = cl."complaintsId" AND NOT COALESCE(c."archived", false)
    WHERE v."dateResponded" >= $1::date AND v."dateResponded" < $2::date
      AND ${condition}
    GROUP BY loc.id, v.id
    ORDER BY v."dateResponded" DESC
    LIMIT ${ROW_LIMIT + 1}
  `,
  params: [from, toExclusive],
});

export async function loadPestecDashboard(rangeDays: DashboardRange, now = new Date()): Promise<PestecDashboard> {
  const to = sfDayOf(now);
  const from = addDays(to, -(rangeDays - 1));
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -(rangeDays - 1));
  const toExclusive = addDays(to, 1);
  const baitBy = rangeDays > 90 ? 'month' : 'week';

  const [requests, totals, baitWeeks, products, sewerFindings, mosquitoFindings, review, anyVisit, stillMissed] = await Promise.all([
    // Every baiting request that went to Pestec, with its first report day.
    zite.sql({
      query: `
        SELECT r.id::text AS "requestId", r."requestNumber" AS "requestNumber", r."pestecStatus" AS "pestecStatus",
          r."sentToPestecAt" AS "sentToPestecAt", r."acknowledgedAt" AS "acknowledgedAt", r."emailFirstOpenedAt" AS "emailFirstOpenedAt", r."pestecLinkExpiresAt" AS "pestecLinkExpiresAt",
          to_char(MIN(v."dateResponded"), 'YYYY-MM-DD') AS "firstVisitDay",
          string_agg(DISTINCT to_char(v."dateResponded", 'YYYY-MM-DD'), ',') AS "visitDays", COUNT(DISTINCT v.id) AS "visitCount",
          ${FIRST_COMPLAINT_SQL} AS "complaintRecordId", MIN(c."complaintId") AS "complaintId",
          COALESCE(r."zipCode", MIN(c."zipCode")) AS "zipCode", r."locationOfSewer" AS "locationOfSewer",
        EXISTS (
          SELECT 1 FROM "PestecTreatmentVisitsSewerBaitingRequests" bv
          JOIN "PestecTreatmentLocationsPestecTreatmentVisits" bl ON bl."pestecTreatmentVisitsId" = bv."pestecTreatmentVisitsId"
          JOIN "PestecTreatmentLocations" b ON b.id = bl."pestecTreatmentLocationsId"
          WHERE bv."sewerBaitingRequestsId" = r.id AND b.treated = 'Baited'
        ) AS "baited"
        FROM "SewerBaitingRequests" r
        LEFT JOIN "PestecTreatmentVisitsSewerBaitingRequests" vl ON vl."sewerBaitingRequestsId" = r.id
        LEFT JOIN "PestecTreatmentVisits" v ON v.id = vl."pestecTreatmentVisitsId"
        LEFT JOIN "ComplaintsSewerBaitingRequests" cl ON cl."sewerBaitingRequestsId" = r.id
        LEFT JOIN "Complaints" c ON c.id = cl."complaintsId" AND NOT COALESCE(c."archived", false)
        WHERE r."sentToPestecAt" IS NOT NULL
        GROUP BY r.id
        ORDER BY r."sentToPestecAt" DESC
        LIMIT 2000
      `,
    }),
    // Location totals for this period and the one before it.
    zite.sql({
      query: `
        SELECT CASE WHEN v."dateResponded" >= $2::date THEN 'current' ELSE 'previous' END AS period,
          COUNT(DISTINCT v.id) AS visits, COUNT(*) AS locations,
          COUNT(DISTINCT v.id) FILTER (WHERE ${UNSENT_VISIT_SQL}) AS "unsentVisits",
          COUNT(*) FILTER (WHERE loc."baitEaten" IS NOT NULL AND loc."baitEaten" NOT IN (${sqlList(UNRATED)})) AS rated,
          COUNT(DISTINCT v.id) FILTER (WHERE ${UNSENT_VISIT_SQL} AND loc."baitEaten" IS NOT NULL AND loc."baitEaten" NOT IN (${sqlList(UNRATED)})) AS "unsentRatedVisits",
          COUNT(*) FILTER (WHERE loc."baitEaten" IN (${sqlList(HEAVY_TAKE)})) AS heavy,
          COUNT(*) FILTER (WHERE ${OBSTRUCTED_SQL}) AS obstructed,
          COUNT(*) FILTER (WHERE ${MISSING_HARDWARE_SQL}) AS "missingHardware",
          COUNT(*) FILTER (WHERE ${OBSTRUCTED_SQL} OR ${MISSING_HARDWARE_SQL}) AS "sewerProblems",
          COUNT(*) FILTER (WHERE ${MOSQUITO_SQL}) AS mosquito
        ${LOCATION_JOINS}
        WHERE v."dateResponded" >= $1::date AND v."dateResponded" < $3::date
        GROUP BY 1
      `,
      params: [prevFrom, from, toExclusive],
    }),
    // Bait eaten answers by week or month, this period.
    zite.sql({
      query: `
        SELECT to_char(date_trunc('${baitBy}', v."dateResponded"), 'YYYY-MM-DD') AS week, loc."baitEaten" AS "baitEaten", COUNT(*) AS n
        ${LOCATION_JOINS}
        WHERE v."dateResponded" >= $1::date AND v."dateResponded" < $2::date AND loc."baitEaten" IS NOT NULL
        GROUP BY 1, 2
        ORDER BY 1
      `,
      params: [from, toExclusive],
    }),
    // Bait used this period, by product and unit (amounts in different units are never added together).
    zite.sql({
      query: `
        SELECT COALESCE(NULLIF(trim(loc."baitProduct"), ''), 'Not recorded') AS product, COALESCE(loc."baitUnit", '') AS unit,
          COUNT(*) AS locations, SUM(loc."baitPlaced") AS placed, 
          -- Blank when a baited place has no ounces: a part of the weight would read as all of it.
          CASE WHEN COUNT(*) FILTER (WHERE loc."baitPlaced" > 0 AND ${undilutedOzSql()} IS NULL) = 0 THEN SUM(${undilutedOzSql()}) END AS "undilutedOz", SUM(loc."baitConsumed") AS consumed
        ${LOCATION_JOINS}
        WHERE v."dateResponded" >= $1::date AND v."dateResponded" < $2::date AND loc.treated = 'Baited'
        GROUP BY 1, 2
        ORDER BY 3 DESC
      `,
      params: [from, toExclusive],
    }),
    loadFindings(`(${OBSTRUCTED_SQL} OR ${MISSING_HARDWARE_SQL})`, from, toExclusive),
    loadFindings(MOSQUITO_SQL, from, toExclusive),
    // Reports staff haven't reviewed yet, or flagged for follow-up, any date.
    zite.sql({
      query: `
        SELECT v.id::text AS "visitId", to_char(v."dateResponded", 'YYYY-MM-DD') AS "dateResponded", v."visitType" AS "visitType",
          v."pestecTechnician" AS technician, COALESCE(v."reviewStatus", 'New') AS "reviewStatus", v."reviewNote" AS "reviewNote", v."submittedAt" AS "submittedAt",
          MAX(counts.locations) AS locations, MAX(counts.obstructed) AS obstructed,
          MAX(counts."missingHardware") AS "missingHardware", MAX(counts.mosquito) AS mosquito,
          (array_agg(r.id::text ORDER BY r."requestNumber", r.id))[1] AS "requestId", ${REQUEST_ADDRESS_SQL}, MIN(r."requestNumber") AS "requestNumber", ${FIRST_COMPLAINT_SQL} AS "complaintRecordId", MIN(c."complaintId") AS "complaintId"
        FROM "PestecTreatmentVisits" v
        LEFT JOIN LATERAL (
          SELECT COUNT(*) AS locations,
            COUNT(*) FILTER (WHERE ${OBSTRUCTED_SQL}) AS obstructed,
            COUNT(*) FILTER (WHERE ${MISSING_HARDWARE_SQL}) AS "missingHardware",
            COUNT(*) FILTER (WHERE ${MOSQUITO_SQL}) AS mosquito
          FROM "PestecTreatmentLocations" loc
          JOIN "PestecTreatmentLocationsPestecTreatmentVisits" lv ON lv."pestecTreatmentLocationsId" = loc.id
          WHERE lv."pestecTreatmentVisitsId" = v.id
        ) counts ON true
        LEFT JOIN "PestecTreatmentVisitsSewerBaitingRequests" vl ON vl."pestecTreatmentVisitsId" = v.id
        LEFT JOIN "SewerBaitingRequests" r ON r.id = vl."sewerBaitingRequestsId"
        LEFT JOIN "ComplaintsSewerBaitingRequests" cl ON cl."sewerBaitingRequestsId" = r.id
        LEFT JOIN "Complaints" c ON c.id = cl."complaintsId" AND NOT COALESCE(c."archived", false)
        WHERE v."reviewStatus" IS NULL OR v."reviewStatus" IN ('New', 'Needs follow-up')
        GROUP BY v.id
        ORDER BY v."submittedAt" DESC NULLS LAST, v."dateResponded" DESC NULLS LAST
        LIMIT ${ROW_LIMIT + 1}
      `,
    }),
    zite.sql({ query: `SELECT EXISTS (SELECT 1 FROM "PestecTreatmentVisits") AS "any"` }),
    loadStillMissed(),
  ]);
  const missedOn = new Map(stillMissed.map(({ requestId, missed }) => [requestId, missed]));

  // Response time and the awaiting list come from the requests.
  const awaiting: AwaitingRow[] = [];
  const unfinished: UnfinishedRow[] = [];
  const sent: SentRequest[] = [];
  for (const raw of requests.rows) {
    const sentAt = text(raw.sentToPestecAt);
    const firstVisitDay = text(raw.firstVisitDay);
    const lastSentDay = sfDayOf(sentAt);
    // Pestec had already answered before this last send, so their time counts from the first one.
    const sentDay = firstVisitDay && firstVisitDay < lastSentDay ? sfDayOf(firstSentAt(raw)) : lastSentDay;
    // Requests closed without a report aren't waiting for anything, so they count nowhere.
    if (!firstVisitDay && text(raw.pestecStatus) === 'Closed') continue;
    // A report dated before the request was sent can't answer it, so the first one after that is timed. With none, the request isn't timed.
    const answeredDay = text(raw.visitDays).split(',').filter(day => day >= sentDay).sort()[0] ?? '';
    if (answeredDay || !firstVisitDay) sent.push({ sentDay, firstVisitDay: answeredDay });
    if (firstVisitDay) {
      const pestecStatus = text(raw.pestecStatus);
      const missed = missedOn.get(text(raw.requestId)) ?? 0;
      if (pestecStatus === 'Responded' || pestecStatus === 'Could not treat' || missed) {
        unfinished.push({
          requestId: text(raw.requestId), requestNumber: text(raw.requestNumber),
          complaintRecordId: text(raw.complaintRecordId), complaintId: text(raw.complaintId),
          zipCode: text(raw.zipCode), locationOfSewer: text(raw.locationOfSewer),
          sentDay, firstReportDay: firstVisitDay, pestecStatus, baited: Boolean(raw.baited), missed,
        });
      }
      continue;
    }
    const timing = pestecTiming({
      sentToPestecAt: sentAt, emailFirstOpenedAt: text(raw.emailFirstOpenedAt), acknowledgedAt: text(raw.acknowledgedAt), pestecVisits: [],
    }, now);
    awaiting.push({
      requestId: text(raw.requestId), requestNumber: text(raw.requestNumber),
      complaintRecordId: text(raw.complaintRecordId), complaintId: text(raw.complaintId),
      zipCode: text(raw.zipCode), locationOfSewer: text(raw.locationOfSewer),
      sentDay, dueBy: timing.dueBy, daysWaiting: Math.max(0, daysBetween(sentDay, to)),
      acknowledged: Boolean(raw.acknowledgedAt), overdue: timing.overdue, acknowledgementLate: timing.acknowledgementLate,
    });
  }
  awaiting.sort((a, b) => b.daysWaiting - a.daysWaiting);
  unfinished.sort((a, b) => a.sentDay.localeCompare(b.sentDay));

  const emptyTotals = (): PeriodTotals => ({ visits: 0, unsentVisits: 0, unsentRatedVisits: 0, locations: 0, rated: 0, heavy: 0, obstructed: 0, missingHardware: 0, sewerProblems: 0, mosquito: 0 });
  const periods = { current: emptyTotals(), previous: emptyTotals() };
  for (const raw of totals.rows) {
    const target = text(raw.period) === 'current' ? periods.current : periods.previous;
    Object.assign(target, {
      visits: num(raw.visits), unsentVisits: num(raw.unsentVisits), unsentRatedVisits: num(raw.unsentRatedVisits), locations: num(raw.locations), rated: num(raw.rated), heavy: num(raw.heavy),
      obstructed: num(raw.obstructed), missingHardware: num(raw.missingHardware), sewerProblems: num(raw.sewerProblems), mosquito: num(raw.mosquito),
    });
  }

  const weeks = new Map<string, { week: string; total: number; counts: Record<string, number> }>();
  for (const raw of baitWeeks.rows) {
    const week = text(raw.week);
    const entry = weeks.get(week) ?? { week, total: 0, counts: {} };
    entry.counts[text(raw.baitEaten)] = num(raw.n);
    entry.total += num(raw.n);
    weeks.set(week, entry);
  }

  // A place with both kinds of problem is in both lists. It shows once.
  const found = new Map([sewerFindings, mosquitoFindings].flatMap(({ rows }) => rows.slice(0, ROW_LIMIT)).map(raw => [text(raw.locationId), raw]));
  const findingRows: FindingRow[] = [...found.values()].map(raw => ({
    locationId: text(raw.locationId), requestId: text(raw.requestId), requestNumber: text(raw.requestNumber),
    complaintRecordId: text(raw.complaintRecordId), complaintId: text(raw.complaintId), dateResponded: text(raw.dateResponded),
    zipCode: text(raw.zipCode), locationOfSewer: text(raw.locationOfSewer),
    structure: [treatmentPointLabel(text(raw.structureType)), idText({ structureId: text(raw.structureId), pucId: text(raw.pucId) })].filter(Boolean).join(' · '),
    location: text(raw.location).trim(), crossStreet: text(raw.crossStreet),
    obstructed: Boolean(raw.obstructed), obstructionTypes: list(raw.obstructionTypes), obstructionNotes: text(raw.obstructionNotes),
    missingHardware: list(raw.missingHardware).filter(item => item !== 'None'), hardwareReplaced: Boolean(raw.hardwareReplaced),
    mosquitoesSeen: text(raw.mosquitoesSeen), mosquitoLevel: text(raw.mosquitoLevel), standingWater: text(raw.standingWater),
  })).sort((a, b) => b.dateResponded.localeCompare(a.dateResponded));

  const reviewRows: ReviewRow[] = review.rows.slice(0, ROW_LIMIT).map(raw => ({
    visitId: text(raw.visitId), requestId: text(raw.requestId), requestNumber: text(raw.requestNumber),
    complaintRecordId: text(raw.complaintRecordId), complaintId: text(raw.complaintId),
    zipCode: text(raw.zipCode), locationOfSewer: text(raw.locationOfSewer),
    dateResponded: text(raw.dateResponded), visitType: text(raw.visitType), technician: text(raw.technician),
    reviewStatus: text(raw.reviewStatus), reviewNote: shownReviewNote(text(raw.reviewStatus), text(raw.reviewNote)), submittedDay: raw.submittedAt ? sfDayOf(text(raw.submittedAt)) : '',
    locations: num(raw.locations), obstructed: num(raw.obstructed), missingHardware: num(raw.missingHardware), mosquito: num(raw.mosquito),
  }));

  const productRows: ProductRow[] = products.rows.map(raw => ({
    product: text(raw.product), unit: text(raw.unit), locations: num(raw.locations), placed: amount(raw.placed), undilutedOz: amount(raw.undilutedOz), consumed: amount(raw.consumed),
  }));

  return {
    range: { days: rangeDays, from, to, prevFrom, prevTo },
    hasAnyData: requests.rows.length > 0 || Boolean(anyVisit.rows[0]?.any),
    current: periods.current,
    previous: periods.previous,
    response: {
      current: responsePeriod(sent, from, to, to),
      previous: responsePeriod(sent, prevFrom, prevTo, to),
      weeks: responseWeeks(sent, from, to),
    },
    baitBy,
    baitWeeks: (baitBy === 'month' ? withEveryMonth : withEveryWeek)([...weeks.values()], to, week => ({ week, total: 0, counts: {} })),
    awaiting,
    unfinished,
    review: reviewRows,
    findings: findingRows,
    products: productRows,
    truncated: requests.truncated || sewerFindings.rows.length > ROW_LIMIT || mosquitoFindings.rows.length > ROW_LIMIT || review.rows.length > ROW_LIMIT,
  };
}
