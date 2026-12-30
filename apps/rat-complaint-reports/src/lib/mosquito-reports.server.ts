import { zite } from './db.server';
import { stringList, text } from './row-values';
import { isSupervisor } from './access.server';
import { appliedDays, type AppliedRange } from './pur-log';
import { staffPestDetails } from './baiting-logic';
import { readCorrections, readPurHistory } from './pesticide';
import { activitiesByPur, PESTICIDE_LINE_SQL } from './pesticide.server';
import { ACTIVITY_LOCATION_SQL } from './sql-pages';

const PAGE_SIZE = 50;
/** The same rule as `isDemoText` in review-board.ts: the location starts with DEMO or TEST. */
const IS_DEMO_SQL = `(COALESCE(a.location, '') ~* '^\\s*(demo|test)\\y')`;
/** Alerts weren't recorded before this, so an older report without one says nothing about its email. */
const ALERTS_RECORDED_FROM = '2026-12-25T16:00:00Z';
/** Logged a few minutes ago or more, and no alert went out. */
const ALERT_MISSING_SQL = `(a."mosquitoAlertSentAt" IS NULL AND a.created_at >= '${ALERTS_RECORDED_FROM}'::timestamptz AND a.created_at < now() - interval '5 minutes')`;
/** A linked pesticide record, or the one product the older form kept on the activity itself. */
const HAS_PESTICIDE_SQL = `(COALESCE(a."pesticideProduct", '') <> '' OR EXISTS (SELECT 1 FROM "ActivityAreasPesticideApplications" ap WHERE ap."activityAreasId" = a.id))`;
const number = (value: unknown) => (value == null ? null : Number(value));

/**
 * `technician` is who logged the report. `applied` narrows by the day the pesticide was applied. `missingEpa` keeps only reports
 * that can't go in PUR until someone adds an EPA registration number. `untreated` adds the reports with nothing applied.
 */
export type MosquitoReportQuery = { page: number; query: string; report?: string; purToDo: boolean; hideDemo: boolean; technician?: string; applied?: AppliedRange; missingEpa?: boolean; untreated?: boolean };

const VISIBLE_MOSQUITO_SQL = `a."mosquitoReportType" IS NOT NULL
  AND (EXISTS (SELECT 1 FROM "ActivityAreasPesticideApplications" ap WHERE ap."activityAreasId" = a.id)
    OR NOT EXISTS (SELECT 1 FROM "ActivityAreasComplaints" ac JOIN "Complaints" c ON c.id = ac."complaintsId" WHERE ac."activityAreasId" = a.id AND COALESCE(c."archived", false)))`;

/** Counts mosquito reports still to enter in PUR for the navigation menu badge. */
export async function loadPurTodoCount(): Promise<{ count: number; demo: number }> {
  const { toDo } = await activitiesByPur();
  if (!toDo.length) return { count: 0, demo: 0 };
  const { rows } = await zite.sql({
    query: `SELECT COUNT(*) AS count, COUNT(*) FILTER (WHERE ${IS_DEMO_SQL}) AS demo FROM "ActivityAreas" a WHERE ${VISIBLE_MOSQUITO_SQL} AND a.id = ANY(ARRAY(SELECT jsonb_array_elements_text($1::jsonb)::uuid))`,
    params: [JSON.stringify(toDo)],
  });
  return { count: Number(rows[0]?.count ?? 0), demo: Number(rows[0]?.demo ?? 0) };
}

/** One page of the PUR Log. */
export async function loadMosquitoReports(data: MosquitoReportQuery, user: { id: string; email: string }) {
  const search = data.query.toLowerCase();
  const has = (column: string) => `position($1 in lower(COALESCE(${column}, ''))) > 0`;
  // Archived complaints take their activity with them, as on the map and in Review. Pesticide records
  // stay for everyone, because any staff member can enter them in PUR. The archived Complaint ID stays hidden:
  // only a supervisor or whoever logged the activity can find it by that ID.
  const [supervisor, pur] = await Promise.all([isSupervisor(user.email), activitiesByPur()]);
  const [toDoIds, blockedIds, enteredIds] = [pur.toDo, pur.blocked, pur.entered].map(ids => JSON.stringify(ids));
  const seesArchivedId = supervisor ? 'true' : `a."addedBy"->>0 = $2`;
  const params = supervisor ? [search] : [search, user.id];
  // One report, opened from its email.
  const only = data.report ? `AND a.id = $${params.push(data.report)}::uuid` : '';
  const technician = data.technician ? `AND a."addedBy"->>0 = $${params.push(data.technician)}` : '';
  const days = data.applied && appliedDays(data.applied);
  const appliedDay = `(p."appliedAt" AT TIME ZONE 'America/Los_Angeles')::date`;
  const inDays = days && [params.push(days.start), params.push(days.end)];
  const within = (day: string) => inDays && `${day} >= $${inDays[0]}::date AND ${day} < $${inDays[1]}::date`;
  // Keeps an entry made by mistake, because it may still have to come out of PUR. Activity logged with the older form has its
  // one product on the activity itself, as in the monthly summary (pesticide-applications.server.ts).
  const applied = inDays ? `AND (EXISTS (SELECT 1 FROM "ActivityAreasPesticideApplications" ap JOIN "PesticideApplications" p ON p.id = ap."pesticideApplicationsId"
      WHERE ap."activityAreasId" = a.id AND ${within(appliedDay)})
    OR (COALESCE(a."pesticideProduct", '') <> '' AND ${within(`(a."loggedAt" AT TIME ZONE 'America/Los_Angeles')::date`)}
      AND NOT EXISTS (SELECT 1 FROM "ActivityAreasPesticideApplications" ap WHERE ap."activityAreasId" = a.id)))` : '';
  const isIn = (param: number) => `a.id = ANY(ARRAY(SELECT jsonb_array_elements_text($${param}::jsonb)::uuid))`;
  const purToDo = data.purToDo ? `AND ${isIn(params.push(toDoIds))}` : '';
  const missingEpa = data.missingEpa ? `AND ${isIn(params.push(blockedIds))}` : '';
  // The count always needs the reports to do. The page query gets them only with the filter on: a value it doesn't use is an error.
  const countParams = [...params];
  const toDoParam = countParams.push(toDoIds);
  const blockedParam = countParams.push(blockedIds);
  const enteredParam = countParams.push(enteredIds);
  // A report opened from its email is shown whatever it is named.
  const hideDemo = data.hideDemo && !data.report ? `AND NOT ${IS_DEMO_SQL}` : '';
  // Everything this person can see. The demo count comes from it, so the switch stays put while they search.
  const visible = VISIBLE_MOSQUITO_SQL;
  const filters = `true ${only} ${purToDo} ${missingEpa} ${technician} ${applied} ${hideDemo}
    AND ($1 = '' OR ${['a.location', 'a."standingWaterSource"', PESTICIDE_LINE_SQL, 'a.details'].map(has).join(' OR ')}
      OR EXISTS (SELECT 1 FROM "ActivityAreasPesticideApplications" ap JOIN "PesticideApplications" p ON p.id = ap."pesticideApplicationsId" WHERE ap."activityAreasId" = a.id AND ${has('p."registrationNumber"')})
      OR EXISTS (SELECT 1 FROM "ActivityAreasComplaints" ac JOIN "Complaints" c ON c.id = ac."complaintsId" WHERE ac."activityAreasId" = a.id AND (${seesArchivedId} OR NOT COALESCE(c."archived", false)) AND ${has('c."complaintId"')}))`;
  // A report with nothing applied has nothing to enter in PUR, so it stays off the list until someone asks for it. One whose alert
  // never went out stays on, because this page is the only place that says so. A link to one report always opens it.
  const onList = `(${HAS_PESTICIDE_SQL} OR ${ALERT_MISSING_SQL})`;
  const shown = data.untreated || data.report ? 'true' : onList;
  // Leaves out the search and the filter, so the number beside the title is always all that is left to do.
  const counted = (param: number) => `${isIn(param)}${data.hideDemo ? ` AND NOT ${IS_DEMO_SQL}` : ''}`;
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
          ${PESTICIDE_LINE_SQL} AS "pesticide", ${ACTIVITY_LOCATION_SQL} AS "locationRecordId",
          u."name" AS "technicianName"
        FROM "ActivityAreas" a
        LEFT JOIN "ziteUsers" u ON u.id = a."addedBy"->>0
        WHERE ${visible} AND ${shown} AND ${filters}
        ORDER BY a."mosquitoObservedAt" DESC NULLS LAST, a.id DESC
        LIMIT ${PAGE_SIZE} OFFSET ${data.page * PAGE_SIZE}`,
      params,
    }),
    zite.sql({ query: `SELECT COUNT(*) FILTER (WHERE ${shown} AND ${filters}) AS total, COUNT(*) FILTER (WHERE NOT ${onList} AND ${filters}) AS "untreatedTotal", COUNT(*) FILTER (WHERE ${shown} AND ${IS_DEMO_SQL}) AS "demoTotal", COUNT(*) FILTER (WHERE ${counted(toDoParam)}) AS "toDoTotal", COUNT(*) FILTER (WHERE ${counted(blockedParam)}) AS "blockedTotal", COUNT(*) FILTER (WHERE ${counted(enteredParam)}) AS "enteredTotal" FROM "ActivityAreas" a WHERE ${visible}`, params: countParams }),
  ]);
  const ids = page.rows.map(row => text(row.id));
  const applications = ids.length ? await zite.sql({
      query: `SELECT p.id::text AS id, ap."activityAreasId"::text AS "activityId", p.product, p."registrationNumber" AS registration, p.amount, p.unit,
          p."appliedAt" AS "appliedAt", p."appliedBy"->>0 AS "appliedBy", p."enteredByMistake" AS mistake, p.corrections, p."purHistory" AS "purHistory"
        FROM "PesticideApplications" p JOIN "ActivityAreasPesticideApplications" ap ON ap."pesticideApplicationsId" = p.id
        WHERE ap."activityAreasId" = ANY(ARRAY(SELECT jsonb_array_elements_text($1::jsonb)::uuid)) ORDER BY p."applicationKey"`,
      params: [JSON.stringify(ids)],
    }) : { rows: [] };
  const pesticides = applications.rows.map(row => ({
    id: text(row.id), activityId: text(row.activityId), product: text(row.product), registration: text(row.registration),
    amount: number(row.amount), unit: text(row.unit), appliedAt: text(row.appliedAt), mistake: row.mistake === true,
    corrections: readCorrections(row.corrections), canCorrect: supervisor || text(row.appliedBy) === user.id,
    purHistory: readPurHistory(row.purHistory),
  }));
  return {
    total: Number(count.rows[0]?.total ?? 0),
    pageSize: PAGE_SIZE,
    /** Reports with nothing applied that match the search and filters, on the list or not. */
    untreatedTotal: Number(count.rows[0]?.untreatedTotal ?? 0),
    /** Reports named DEMO or TEST, hidden or not. Leaves out the ones with nothing applied while they are off the list. */
    demoTotal: Number(count.rows[0]?.demoTotal ?? 0),
    /** Every report still to do in PUR, whatever the page, search or filter. Leaves out DEMO and TEST only while they are hidden. */
    toDoTotal: Number(count.rows[0]?.toDoTotal ?? 0),
    /** Every report waiting only for an EPA registration number, counted the same way. It is in neither of the other two. */
    blockedTotal: Number(count.rows[0]?.blockedTotal ?? 0),
    /** Every report whose pesticide PUR already holds, counted the same way. */
    enteredTotal: Number(count.rows[0]?.enteredTotal ?? 0),
    records: page.rows.map(row => ({
      id: text(row.id),
      location: text(row.location),
      /** The location it is filed under. '' while it still needs one. */
      locationRecordId: text(row.locationRecordId),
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
      /** The product and amount from the older form, which has no pesticide record to mark. */
      olderPesticide: pesticides.some(item => item.activityId === text(row.id)) ? '' : text(row.pesticide),
      answers: {
        observedAt: row.mosquitoObservedAt ? new Date(text(row.mosquitoObservedAt)).toISOString() : '',
        standingWater: text(row.mosquitoStandingWater), waterSource: text(row.standingWaterSource),
        lifeStages: stringList(row.mosquitoLifeStage), level: text(row.mosquitoLevel), exactSpot: text(row.exactSpot),
      },
      corrections: readCorrections(row.mosquitoCorrections),
      canCorrect: supervisor || text(row.addedBy) === user.id,
      /** Staff may not have been emailed about it. */
      alertMissing: row.alertMissing === true,
      notes: text(row.details),
      technicianName: text(row.technicianName),
    })),
  };
}
