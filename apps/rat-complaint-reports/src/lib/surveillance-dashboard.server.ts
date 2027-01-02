import { archiveTablesOn, zite } from './db.server';
import { isSupervisor } from './access.server';
import { loadApplications } from './pesticide-applications.server';
import { summaryRows } from './pur-log';
import { MOSQUITO_LARVAE_CATCH_BASIN_TAG } from './baiting-logic';
import { legacyBreakdownFilter } from './surveillance-breakdown';
import { count, LEVEL_LABELS, makeMonths, SOURCE_LABELS, STAGE_LABELS, surveillancePeriod, type SurveillanceDashboard, type SurveillanceRange } from './surveillance-dashboard';

// Scope dates to San Francisco, preferring when the mosquito was seen, not the upload date.
const day = `COALESCE((a."mosquitoObservedAt" AT TIME ZONE 'America/Los_Angeles')::date, a."dateObserved"::date, (COALESCE(a."loggedAt", a.created_at) AT TIME ZONE 'America/Los_Angeles')::date)`;
const legacy = `COALESCE(a."otherActivity", '') LIKE '%${MOSQUITO_LARVAE_CATCH_BASIN_TAG}%'`;
const stages = `COALESCE(a."mosquitoLifeStage", '[]'::jsonb)`;
const source = `string_to_array(split_part(COALESCE(a."standingWaterSource", ''), 'Other: ', 1), ', ')`;
const stage = (label: string) => `${stages} ? '${label}'`;
const water = (label: string) => label === 'Other'
  ? `('Other' = ANY(${source}) OR position('Other: ' in COALESCE(a."standingWaterSource", '')) > 0)`
  : `'${label}' = ANY(${source})`;
// Match the existing failure rule; a legacy tag only stands in for a missing life stage.
const failure = `((jsonb_array_length(${stages}) > 0 AND ${water('Catch basin')} AND (${stage('Larvae')} OR ${stage('Pupae')}))
  OR (jsonb_array_length(${stages}) = 0 AND ${legacy}))
  AND NOT EXISTS (SELECT 1 FROM "ActivityAreasTreatmentFailures" af JOIN "TreatmentFailures" f ON f.id = af."treatmentFailuresId" WHERE af."activityAreasId" = a.id AND f.status = 'Not a failure')`;
const practice = (column: string) => `(COALESCE(${column}, '') ILIKE 'TEST%' OR COALESCE(${column}, '') ILIKE 'DEMO%')`;
const reportFilter = `(a."mosquitoReportType" IS NOT NULL OR ${legacy}) AND ${day} >= $1::date AND ${day} < $2::date AND ($3::boolean OR NOT ${practice('a.location')})`;
// Legacy reports imply larvae and catch basin only for the corresponding unanswered field.
const stageFilter = (label: string) => legacyBreakdownFilter(label, 'Larvae', `jsonb_array_length(${stages}) = 0`, legacy, stage);
const sourceFilter = (label: string) => legacyBreakdownFilter(label, 'Catch basin', `COALESCE(TRIM(a."standingWaterSource"), '') = ''`, legacy, water);
const levelFilter = (label: string) => label === 'Not recorded' ? `COALESCE(a."mosquitoLevel", '') NOT IN ('Low', 'Moderate', 'High')` : `a."mosquitoLevel" = '${label}'`;
const breakdown = (labels: readonly string[], prefix: string, filter: (label: string) => string) =>
  labels.map((label, index) => `COUNT(*) FILTER (WHERE ${filter(label)}) AS "${prefix}${index}"`).join(', ');

export async function loadSurveillanceDashboard(range: SurveillanceRange, includePractice: boolean, user: { id: string; email: string }): Promise<SurveillanceDashboard> {
  const { start, end, today } = surveillancePeriod(range);
  const params = [start, end, includePractice];
  const supervisor = await isSupervisor(user.email);
  // The registry and follow-up tables are not used under the old archive cutover.
  const registryOn = !archiveTablesOn();
  const [monthly, applications, repeats, followUps] = await Promise.all([
    zite.sql({
      query: `SELECT to_char(${day}, 'YYYY-MM') AS month, COUNT(*) AS reports, COUNT(*) FILTER (WHERE ${failure}) AS failures,
        ${breakdown(STAGE_LABELS, 'stage', stageFilter)}, ${breakdown(SOURCE_LABELS, 'source', sourceFilter)}, ${breakdown(LEVEL_LABELS, 'level', levelFilter)}
        FROM "ActivityAreas" a WHERE ${reportFilter} GROUP BY 1 ORDER BY 1`, params,
    }),
    // Reuse the PUR report's complete, paged application reader and unit-safe totals, rather than a second source of truth.
    loadApplications(start, end, includePractice),
    registryOn ? zite.sql({
      query: `SELECT COUNT(*) AS count FROM (SELECT link."treatmentSitesId" AS site
        FROM "ActivityAreas" a JOIN "ActivityAreasTreatmentSites" link ON link."activityAreasId" = a.id
        WHERE ${reportFilter} AND ${failure}
        GROUP BY link."treatmentSitesId" HAVING COUNT(DISTINCT ${day}) >= 2) repeats`, params,
    }) : Promise.resolve(null),
    registryOn ? zite.sql({
      query: `SELECT COUNT(*) AS open, COUNT(*) FILTER (WHERE f."dueDate"::date < $3::date) AS overdue,
        COUNT(*) FILTER (WHERE f.status = 'In progress' AND COALESCE(TRIM(f."completionNotes"), '') <> '') AS ready
        FROM "TreatmentSiteFollowUps" f WHERE f.status IN ('Open', 'In progress')
          AND ($1::boolean OR COALESCE(f."assignedTechnician", '[]'::jsonb) ? $2)
          AND ($4::boolean OR NOT EXISTS (
            SELECT 1 FROM "TreatmentSiteFollowUpsTreatmentSites" link JOIN "TreatmentSites" s ON s.id = link."treatmentSitesId"
            WHERE link."treatmentSiteFollowUpsId" = f.id AND (${practice('s."addressOrDescription"')} OR ${practice('s."siteReference"')})))`,
      params: [supervisor, user.id, today, includePractice],
    }) : Promise.resolve(null),
  ]);
  const sum = (key: string) => monthly.rows.reduce((total, row) => total + count(row[key]), 0);
  const totals = (labels: readonly string[], prefix: string) => labels.map((label, index) => ({ label, count: sum(prefix + index) }));
  const current = followUps?.rows[0];
  return {
    start, end, today, includePractice,
    reports: sum('reports'), failures: sum('failures'), repeatSites: repeats ? count(repeats.rows[0]?.count) : null,
    months: makeMonths(start, today, monthly.rows.map(row => ({ month: String(row.month), reports: count(row.reports), failures: count(row.failures) }))),
    stages: totals(STAGE_LABELS, 'stage'), sources: totals(SOURCE_LABELS, 'source'), levels: totals(LEVEL_LABELS, 'level'),
    pesticide: summaryRows(applications),
    followUps: current ? { open: count(current.open), overdue: count(current.overdue), ready: count(current.ready), scope: supervisor ? 'team' : 'mine' } : null,
  };
}
