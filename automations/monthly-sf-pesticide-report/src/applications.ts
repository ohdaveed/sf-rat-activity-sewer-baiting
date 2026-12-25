import { zite } from 'zitejs/db';
import type { ReportedApplication } from '../../../apps/rat-complaint-reports/src/lib/pesticide-report-email';

const PAGE = 1000;

/**
 * In San Francisco by ZIP code or, without one, by its map pin. With neither it is kept, so it is never dropped
 * without anyone knowing. The email says the ZIP is missing.
 */
const inSanFrancisco = (row: string) => `(left(${row}."zipCode", 3) = '941' OR (COALESCE(${row}."zipCode", '') = '' AND (
  ${row}.latitude IS NULL OR ${row}.longitude IS NULL OR (${row}.latitude BETWEEN 37.70 AND 37.84 AND ${row}.longitude BETWEEN -122.52 AND -122.35))))`;
/** Practice records are named for it: "TEST 2", "TEST DEMO 14 - Mission St", "DEMO 27 - Ocean Ave". The email says they are left out. */
const notPractice = (row: string) => `COALESCE(${row}.location, '') NOT ILIKE 'TEST%' AND COALESCE(${row}.location, '') NOT ILIKE 'DEMO%'`;
const sfDay = (column: string) => `(${column} AT TIME ZONE 'America/Los_Angeles')::date`;

/** Every application from `start` up to, but not including, `end`. Both are San Francisco days, YYYY-MM-DD. */
export async function loadApplications(start: string, end: string): Promise<ReportedApplication[]> {
  const found: ReportedApplication[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { rows } = await zite.sql({
      query: `
        SELECT p.id::text AS id, p.product, p."registrationNumber", p.amount, p.unit, p."appliedAt" AS "appliedAt", p.location, p."crossStreet", p."zipCode"
        FROM "PesticideApplications" p
        WHERE ${sfDay('p."appliedAt"')} >= $1::date AND ${sfDay('p."appliedAt"')} < $2::date
          AND NOT COALESCE(p."enteredByMistake", false)
          AND ${notPractice('p')}
          AND ${inSanFrancisco('p')}
        UNION ALL
        -- Activity logged with the older form has its one product on the activity itself.
        SELECT a.id::text, a."pesticideProduct", NULL, a."pesticideAmount", a."pesticideUnit", a."loggedAt", a.location, a."crossStreet", a."zipCode"
        FROM "ActivityAreas" a
        WHERE COALESCE(a."pesticideProduct", '') <> ''
          AND ${sfDay('a."loggedAt"')} >= $1::date AND ${sfDay('a."loggedAt"')} < $2::date
          AND ${notPractice('a')}
          AND ${inSanFrancisco('a')}
          AND NOT EXISTS (SELECT 1 FROM "ActivityAreasPesticideApplications" link WHERE link."activityAreasId" = a.id)
        ORDER BY "appliedAt", id
        LIMIT ${PAGE} OFFSET $3`,
      params: [start, end, offset],
    });
    found.push(...rows as ReportedApplication[]);
    if (rows.length < PAGE) return found;
  }
}
