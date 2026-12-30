import { archiveTablesOn, zite } from './db.server';
import type { ReportedApplication } from './pesticide-report-email';

// Read by the monthly pesticide report email and by the PUR Log's monthly summary, so the two always agree.

const PAGE = 1000;

/**
 * In San Francisco by ZIP code or by map pin, so a mistyped ZIP doesn't drop a record the state needs. With neither, it is
 * kept, so it is never dropped without anyone knowing. The email says the ZIP is missing.
 */
export function inSanFrancisco(row: Record<string, unknown>): boolean {
  const zip = String(row.zipCode ?? '').trim();
  const [latitude, longitude] = [Number(row.latitude ?? 0), Number(row.longitude ?? 0)];
  const hasPin = Boolean(latitude && longitude);
  return zip.startsWith('941') || (!zip && !hasPin) || (hasPin && latitude >= 37.70 && latitude <= 37.84 && longitude >= -122.52 && longitude <= -122.35);
}
/** Practice records are named for it: "TEST 2", "TEST DEMO 14 - Mission St", "DEMO 27 - Ocean Ave". The email says they are left out. */
const notPractice = (row: string) => `COALESCE(${row}.location, '') NOT ILIKE 'TEST%' AND COALESCE(${row}.location, '') NOT ILIKE 'DEMO%'`;
const sfDay = (column: string) => `(${column} AT TIME ZONE 'America/Los_Angeles')::date`;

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
