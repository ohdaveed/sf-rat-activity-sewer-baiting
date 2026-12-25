import { z } from 'zod';
import { zite } from 'zitejs/db';
import { signedInFn } from 'zitejs/start';
import { isSupervisor } from './access.server';
import { stringList } from './activity-map.server';
import { staffPestDetails } from './baiting-logic';
import { readCorrections, readPurHistory } from './pesticide';
import { activitiesWithPurToDo, PESTICIDE_LINE_SQL } from './pesticide.server';

const PAGE_SIZE = 50;
/** The same rule as `isDemoText` in review-board.ts: the location starts with DEMO or TEST. */
const IS_DEMO_SQL = `(COALESCE(a.location, '') ~* '^\\s*(demo|test)\\y')`;
/** Alerts weren't recorded before this, so an older report without one says nothing about its email. */
const ALERTS_RECORDED_FROM = '2026-12-25T16:00:00Z';
/** Logged a few minutes ago or more, and no alert went out. */
const ALERT_MISSING_SQL = `(a."mosquitoAlertSentAt" IS NULL AND a.created_at >= '${ALERTS_RECORDED_FROM}'::timestamptz AND a.created_at < now() - interval '5 minutes')`;
const text = (value: unknown) => (value == null ? '' : value instanceof Date ? value.toISOString() : String(value));
const number = (value: unknown) => (value == null ? null : Number(value));

export const listMosquitoReports = signedInFn({ method: 'GET', description: 'Searches and pages mosquito reports logged by staff' })
  .validator(z.object({ page: z.number().int().min(0).max(100_000).default(0), query: z.string().trim().max(100).default(''), report: z.string().uuid().optional(), purToDo: z.boolean().default(false), hideDemo: z.boolean().default(false) }))
  .handler(async ({ data, context }) => {
    const search = data.query.toLowerCase();
    const has = (column: string) => `position($1 in lower(COALESCE(${column}, ''))) > 0`;
    // Archived complaints take their activity with them, as on the map and in Review. Pesticide records
    // stay for supervisors and whoever logged them, because they may still need correcting. Nobody else sees them.
    const supervisor = await isSupervisor(context.user.email);
    const seesAll = supervisor ? 'true' : `a."addedBy"->>0 = $2`;
    const params = supervisor ? [search] : [search, context.user.id];
    // One report, opened from its email.
    const only = data.report ? `AND a.id = $${params.push(data.report)}::uuid` : '';
    const purToDo = data.purToDo ? `AND a.id = ANY(ARRAY(SELECT jsonb_array_elements_text($${params.push(JSON.stringify(await activitiesWithPurToDo()))}::jsonb)::uuid))` : '';
    // A report opened from its email is shown whatever it is named.
    const hideDemo = data.hideDemo && !data.report ? `AND NOT ${IS_DEMO_SQL}` : '';
    // Everything this person can see. The demo count comes from it, so the switch stays put while they search.
    const visible = `a."mosquitoReportType" IS NOT NULL
      AND ((${seesAll} AND EXISTS (SELECT 1 FROM "ActivityAreasPesticideApplications" ap WHERE ap."activityAreasId" = a.id))
        OR NOT EXISTS (SELECT 1 FROM "ActivityAreasComplaints" ac JOIN "Complaints" c ON c.id = ac."complaintsId" WHERE ac."activityAreasId" = a.id AND COALESCE(c."archived", false)))`;
    const filters = `true ${only} ${purToDo} ${hideDemo}
      AND ($1 = '' OR ${['a.location', 'a."standingWaterSource"', PESTICIDE_LINE_SQL, 'a.details'].map(has).join(' OR ')}
        OR EXISTS (SELECT 1 FROM "ActivityAreasComplaints" ac JOIN "Complaints" c ON c.id = ac."complaintsId" WHERE ac."activityAreasId" = a.id AND ${has('c."complaintId"')}))`;
    const [page, count] = await Promise.all([
      zite.sql({
        query: `
          SELECT a.id::text AS id, a.location AS location, a."crossStreet" AS "crossStreet", a."zipCode" AS "zipCode",
            a.latitude AS latitude, a.longitude AS longitude, a.details AS details,
            a."pestsObserved" AS "pestsObserved", a."mosquitoReportType" AS "mosquitoReportType", a."mosquitoObservedAt" AS "mosquitoObservedAt",
            a."mosquitoStandingWater" AS "mosquitoStandingWater", a."standingWaterSource" AS "standingWaterSource",
            a."mosquitoLifeStage" AS "mosquitoLifeStage", a."mosquitoLevel" AS "mosquitoLevel",
            a."exactSpot" AS "exactSpot", a."mosquitoCorrections" AS "mosquitoCorrections", a."addedBy"->>0 AS "addedBy",
            ${ALERT_MISSING_SQL} AS "alertMissing",
            ${PESTICIDE_LINE_SQL} AS "pesticide",
            u."name" AS "technicianName"
          FROM "ActivityAreas" a
          LEFT JOIN "ziteUsers" u ON u.id = a."addedBy"->>0
          WHERE ${visible} AND ${filters}
          ORDER BY a."mosquitoObservedAt" DESC NULLS LAST, a.id DESC
          LIMIT ${PAGE_SIZE} OFFSET ${data.page * PAGE_SIZE}`,
        params,
      }),
      zite.sql({ query: `SELECT COUNT(*) FILTER (WHERE ${filters}) AS total, COUNT(*) FILTER (WHERE ${IS_DEMO_SQL}) AS "demoTotal" FROM "ActivityAreas" a WHERE ${visible}`, params }),
    ]);
    const ids = page.rows.map(row => text(row.id));
    const applied = ids.length ? await zite.sql({
        query: `SELECT p.id::text AS id, ap."activityAreasId"::text AS "activityId", p.product, p."registrationNumber" AS registration, p.amount, p.unit,
            p."appliedAt" AS "appliedAt", p."appliedBy"->>0 AS "appliedBy", p."enteredByMistake" AS mistake, p.corrections, p."purHistory" AS "purHistory"
          FROM "PesticideApplications" p JOIN "ActivityAreasPesticideApplications" ap ON ap."pesticideApplicationsId" = p.id
          WHERE ap."activityAreasId" = ANY(ARRAY(SELECT jsonb_array_elements_text($1::jsonb)::uuid)) ORDER BY p."applicationKey"`,
        params: [JSON.stringify(ids)],
      }) : { rows: [] };
    const pesticides = applied.rows.map(row => ({
      id: text(row.id), activityId: text(row.activityId), product: text(row.product), registration: text(row.registration),
      amount: number(row.amount), unit: text(row.unit), appliedAt: text(row.appliedAt), mistake: row.mistake === true,
      corrections: readCorrections(row.corrections), canCorrect: supervisor || text(row.appliedBy) === context.user.id,
      purHistory: readPurHistory(row.purHistory),
    }));
    return {
      total: Number(count.rows[0]?.total ?? 0),
      pageSize: PAGE_SIZE,
      /** Reports named DEMO or TEST, hidden or not. */
      demoTotal: Number(count.rows[0]?.demoTotal ?? 0),
      records: page.rows.map(row => ({
        id: text(row.id),
        location: text(row.location),
        crossStreet: text(row.crossStreet),
        zipCode: text(row.zipCode),
        latitude: number(row.latitude),
        longitude: number(row.longitude),
        reportType: text(row.mosquitoReportType),
        observedAt: text(row.mosquitoObservedAt),
        level: text(row.mosquitoLevel),
        // The page shows the level and report type as badges, and lists pesticide records below. Phones with the older form only say larvae in a catch basin.
        summary: staffPestDetails({ ...row, mosquitoLevel: '', mosquitoReportType: '', mosquitoLifeStage: stringList(row.mosquitoLifeStage), pesticide: pesticides.some(item => item.activityId === text(row.id)) ? undefined : row.pesticide }, stringList(row.pestsObserved), '').find(line => line.startsWith('Mosquitoes: '))?.slice('Mosquitoes: '.length) ?? 'Larvae in a catch basin',
        pesticides: pesticides.filter(item => item.activityId === text(row.id)),
        answers: {
          observedAt: row.mosquitoObservedAt ? new Date(text(row.mosquitoObservedAt)).toISOString() : '',
          standingWater: text(row.mosquitoStandingWater), waterSource: text(row.standingWaterSource),
          lifeStages: stringList(row.mosquitoLifeStage), level: text(row.mosquitoLevel), exactSpot: text(row.exactSpot),
        },
        corrections: readCorrections(row.mosquitoCorrections),
        canCorrect: supervisor || text(row.addedBy) === context.user.id,
        /** Staff may not have been emailed about it. */
        alertMissing: row.alertMissing === true,
        notes: text(row.details),
        technicianName: text(row.technicianName),
      })),
    };
  });
