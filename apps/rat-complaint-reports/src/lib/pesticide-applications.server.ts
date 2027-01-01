import { archiveTablesOn, zite } from './db.server';
import type { ReportedApplication, SummaryRow } from './pur-log';

// Read by the PUR Log's monthly summary.

const PAGE = 1000;

/**
 * In San Francisco by ZIP code or by map pin, so a mistyped ZIP doesn't drop a record the state needs. With neither, it is
 * kept, so it is never dropped without anyone knowing.
 */
export function inSanFrancisco(row: Record<string, unknown>): boolean {
  const zip = String(row.zipCode ?? '').trim();
  const [latitude, longitude] = [Number(row.latitude ?? 0), Number(row.longitude ?? 0)];
  const hasPin = Boolean(latitude && longitude);
  return zip.startsWith('941') || (!zip && !hasPin) || (hasPin && latitude >= 37.70 && latitude <= 37.84 && longitude >= -122.52 && longitude <= -122.35);
}
/** Practice records are named for it: "TEST 2", "TEST DEMO 14 - Mission St", "DEMO 27 - Ocean Ave". */
const notPractice = (row: string) => `COALESCE(${row}."location", '') NOT ILIKE 'TEST%' AND COALESCE(${row}."location", '') NOT ILIKE 'DEMO%'`;
const sfDay = (column: string) => `(${column} AT TIME ZONE 'America/Los_Angeles')::date`;

/** The same rule as inSanFrancisco, for a question that can't filter its rows afterwards. */
const sfPlace = (zip: string, lat: string, lng: string) => {
  const cleanZip = `BTRIM(COALESCE(${zip}, ''))`;
  const latitude = `COALESCE(${lat}::float8, 0)`;
  const longitude = `COALESCE(${lng}::float8, 0)`;
  const hasPin = `(${latitude} <> 0 AND ${longitude} <> 0)`;
  return `(${cleanZip} LIKE '941%' OR (${cleanZip} = '' AND NOT ${hasPin}) OR (${hasPin} AND ${latitude} BETWEEN 37.70 AND 37.84 AND ${longitude} BETWEEN -122.52 AND -122.35))`;
};
/** Applications that go in staff's PUR: not a mistake, tied to staff activity, not practice, and in San Francisco. */
export const staffPurApplication = (row: string) => `NOT COALESCE(${row}."enteredByMistake", false)
        AND EXISTS (SELECT 1 FROM "ActivityAreasPesticideApplications" AS "staff" WHERE "staff"."pesticideApplicationsId" = ${row}.id)
        ${archiveTablesOn() ? '' : `AND NOT EXISTS (SELECT 1 FROM "PestecTreatmentLocationsPesticideApplications" AS "contractor" WHERE "contractor"."pesticideApplicationsId" = ${row}.id)`}
        AND ${notPractice(row)}
        AND ${sfPlace(`${row}."zipCode"`, `${row}."latitude"`, `${row}."longitude"`)}`;

/** Every application from `start` up to, but not including, `end`. Both are San Francisco days, YYYY-MM-DD. */
export async function loadApplications(start: string, end: string, includePractice = false): Promise<ReportedApplication[]> {
  const found: ReportedApplication[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { rows } = await zite.sql({
      query: `
        SELECT p.id::text AS id, p.product, p."registrationNumber", p.amount, p.unit, p."appliedAt" AS "appliedAt", p.location, p."crossStreet", p."zipCode", p.latitude, p.longitude
        FROM "PesticideApplications" p
        WHERE ${sfDay('p."appliedAt"')} >= $1::date AND ${sfDay('p."appliedAt"')} < $2::date
          AND NOT COALESCE(p."enteredByMistake", false)
          -- Only applications tied to staff activity belong in the staff PUR summary.
          AND EXISTS (SELECT 1 FROM "ActivityAreasPesticideApplications" staff WHERE staff."pesticideApplicationsId" = p.id)
          ${archiveTablesOn() ? '' : 'AND NOT EXISTS (SELECT 1 FROM "PestecTreatmentLocationsPesticideApplications" contractor WHERE contractor."pesticideApplicationsId" = p.id)'}
          AND ${includePractice ? 'true' : notPractice('p')}
        UNION ALL
        -- Activity logged with the older form has its one product on the activity itself.
        SELECT a.id::text, a."pesticideProduct", NULL, a."pesticideAmount", a."pesticideUnit", a."loggedAt", a.location, a."crossStreet", a."zipCode", a.latitude, a.longitude
        FROM "ActivityAreas" a
        WHERE COALESCE(a."pesticideProduct", '') <> ''
          AND ${sfDay('a."loggedAt"')} >= $1::date AND ${sfDay('a."loggedAt"')} < $2::date
          AND ${includePractice ? 'true' : notPractice('a')}
          AND NOT EXISTS (SELECT 1 FROM "ActivityAreasPesticideApplications" link WHERE link."activityAreasId" = a.id)
        ORDER BY "appliedAt", id
        LIMIT ${PAGE} OFFSET $3`,
      params: [start, end, offset],
    });
    found.push(...rows.filter(inSanFrancisco) as ReportedApplication[]);
    if (rows.length < PAGE) return found;
  }
}

/** Aggregates the monthly PUR rows in the database instead of transferring every application to the page. */
export async function loadMonthlyApplicationSummary(start: string, end: string): Promise<SummaryRow[]> {
  const { rows } = await zite.sql({
    query: `WITH "ApplicationsForMonth" AS (
      SELECT p."product" AS "product", p."registrationNumber" AS "registration", p."amount"::float8 AS "amount", p."unit" AS "unit"
      FROM "PesticideApplications" AS "p"
      WHERE ${sfDay('"p"."appliedAt"')} >= $1::date AND ${sfDay('"p"."appliedAt"')} < $2::date
        AND ${staffPurApplication('"p"')}
      UNION ALL
      SELECT "a"."pesticideProduct" AS "product", NULL::text AS "registration", "a"."pesticideAmount"::float8 AS "amount", "a"."pesticideUnit" AS "unit"
      FROM "ActivityAreas" AS "a"
      WHERE COALESCE("a"."pesticideProduct", '') <> ''
        AND ${sfDay('"a"."loggedAt"')} >= $1::date AND ${sfDay('"a"."loggedAt"')} < $2::date
        AND ${notPractice('"a"')}
        AND ${sfPlace('"a"."zipCode"', '"a"."latitude"', '"a"."longitude"')}
        AND NOT EXISTS (SELECT 1 FROM "ActivityAreasPesticideApplications" AS "link" WHERE "link"."activityAreasId" = "a".id)
    )
    SELECT COALESCE(NULLIF(BTRIM("product"), ''), 'Product not recorded') AS "product",
      COALESCE(BTRIM("registration"), '') AS "registration", COALESCE(BTRIM("unit"), '') AS "unit",
      ROUND(COALESCE(SUM("amount"), 0)::numeric, 4)::float8 AS "total",
      COUNT(*)::int AS "applications", COUNT(*) FILTER (WHERE "amount" IS NULL)::int AS "noAmount"
    FROM "ApplicationsForMonth"
    GROUP BY 1, 2, 3
    ORDER BY 1, 2, 3`,
    params: [start, end],
  });
  return rows.map(row => ({
    product: String(row.product ?? 'Product not recorded'), registration: String(row.registration ?? ''), unit: String(row.unit ?? ''),
    total: Number(row.total ?? 0), applications: Number(row.applications ?? 0), noAmount: Number(row.noAmount ?? 0),
  })).sort((a, b) => a.product.localeCompare(b.product) || a.registration.localeCompare(b.registration) || a.unit.localeCompare(b.unit));
}
