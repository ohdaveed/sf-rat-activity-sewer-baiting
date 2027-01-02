import { zite } from './db.server';
import { stringList } from './row-values';
import { MOSQUITO_LARVAE_CATCH_BASIN_TAG } from './baiting-logic';
import { sfToday } from './complaint-status.server';
import { isTreatmentFailure, readCorrections } from './pesticide';
import { PESTICIDE_LINE_SQL } from './pesticide.server';
import { sfDayOf } from './pestec-timing';
import { findRepeatBasins, REPEAT_DAYS, type RepeatBasin } from './repeat-basins';
import { ACTIVITY_LOCATION_SQL, PAGE_SIZE, readAllPages } from './sql-pages';
import { addDays, calendarDay, FAILURE_STATUSES, noticeNumberFor, type TreatmentFailure } from './treatment-failures';

/** A year of failures, for finding repeats. */
const YEAR_LIMIT = 5000;
const MAX_PHOTOS = 10;
/** Phones with the older form only ticked "larvae in a catch basin", which is saved as a tag. */
const OLDER_FORM = `COALESCE(a."otherActivity", '') LIKE '%${MOSQUITO_LARVAE_CATCH_BASIN_TAG}%'`;
const text = (value: unknown) => (value === null || value === undefined ? '' : String(value));
const number = (value: unknown) => (value === null || value === undefined || value === '' ? null : Number(value));
const sfDay = (value: unknown) => (value ? sfDayOf(value as string | Date) : '');

/** Older records have no life stage, only the tag. */
const showsFailure = (row: Record<string, unknown>) => {
  const stages = stringList(row.mosquitoLifeStage);
  return stages.length ? isTreatmentFailure(text(row.standingWaterSource), stages) : row.olderForm === true;
};

/**
 * Failures come from the logged activity itself, so logging one saves nothing extra. A record is added only when a
 * supervisor acts on it. Archiving the complaint doesn't hide a failure, because Pestec still has to be told.
 * The whole list is read a page at a time and comes back in no useful order: most catch basin reports aren't failures,
 * so a limit could drop an old one still waiting.
 */
export async function loadTreatmentFailures({ activityId, since }: { activityId?: string; since?: string } = {}): Promise<TreatmentFailure[]> {
  const read = async (where: string, order: string, params: string[]) => (await zite.sql({
    query: `
      SELECT a.id::text AS id, a.location AS location, a."crossStreet" AS "crossStreet", a."zipCode" AS "zipCode", a."exactSpot" AS "exactSpot",
        a.latitude AS latitude, a.longitude AS longitude, a."dateObserved"::text AS "dateObserved", a."mosquitoObservedAt" AS "mosquitoObservedAt", a."mosquitoReportType" AS "reportType", COALESCE(a."loggedAt", a.created_at) AS "loggedAt",
        a."standingWaterSource" AS "standingWaterSource", a."mosquitoLifeStage" AS "mosquitoLifeStage", a."mosquitoLevel" AS "mosquitoLevel",
        ${OLDER_FORM} AS "olderForm", a.photos AS photos, a."photoSkipped" AS "photoSkipped", a."mosquitoCorrections" AS "mosquitoCorrections",
        ${PESTICIDE_LINE_SQL} AS pesticide, ${ACTIVITY_LOCATION_SQL} AS "locationRecordId", u."name" AS "technicianName",
        f.id::text AS "recordId", f."noticeNumber" AS "noticeNumber", f.status AS status, f."sentAt" AS "sentAt", f."resolutionNote" AS "resolutionNote"
      FROM "ActivityAreas" a
      LEFT JOIN "ziteUsers" u ON u.id = a."addedBy"->>0
      LEFT JOIN "ActivityAreasTreatmentFailures" af ON af."activityAreasId" = a.id
      LEFT JOIN "TreatmentFailures" f ON f.id = af."treatmentFailuresId"
      WHERE ${where} AND (${OLDER_FORM} OR a."standingWaterSource" LIKE '%Catch basin%' OR f.id IS NOT NULL)
      ORDER BY ${order}`,
    params,
  })).rows;
  const newest = `a."loggedAt" DESC LIMIT ${YEAR_LIMIT}`;
  const rows = activityId ? await read('a.id = $1::uuid', newest, [activityId])
    : since ? await read(`(a."mosquitoObservedAt" >= $1::date OR a."dateObserved" >= $1::date
        OR (a."mosquitoObservedAt" IS NULL AND a."dateObserved" IS NULL AND COALESCE(a."loggedAt", a.created_at) >= $1::date))`, newest, [since])
      : await readAllPages(afterId => read('a.id > $1::uuid', `a.id LIMIT ${PAGE_SIZE}`, [afterId]));
  return rows
    // Once a supervisor has acted on one, it stays listed even if a correction shows it wasn't a failure.
    .filter(row => showsFailure(row) || Boolean(row.recordId))
    .map(row => {
      const corrected = readCorrections(row.mosquitoCorrections).at(-1);
      // The older form could leave out the date. The day it was logged is the closest there is.
      const dateObserved = sfDay(row.mosquitoObservedAt) || calendarDay(row.dateObserved) || sfDay(row.loggedAt);
      const photos = typeof row.photos === 'string' ? JSON.parse(row.photos) as unknown : row.photos;
      return {
        activityId: text(row.id),
        recordId: text(row.recordId),
        locationRecordId: text(row.locationRecordId),
        noticeNumber: text(row.noticeNumber) || noticeNumberFor(text(row.id), dateObserved),
        status: FAILURE_STATUSES.find(status => status === row.status) ?? 'Waiting',
        location: text(row.location),
        crossStreet: text(row.crossStreet),
        zipCode: text(row.zipCode),
        exactSpot: text(row.exactSpot),
        latitude: number(row.latitude),
        longitude: number(row.longitude),
        dateObserved,
        backdated: row.reportType === 'Backdated report',
        lifeStages: stringList(row.mosquitoLifeStage),
        level: text(row.mosquitoLevel),
        pesticide: text(row.pesticide),
        photos: (Array.isArray(photos) ? photos as Array<{ url?: string; filename?: string }> : []).filter(photo => photo.url?.startsWith('https://')).slice(0, MAX_PHOTOS).map((photo, index) => ({ url: photo.url!, filename: photo.filename || `catch-basin-${index + 1}.jpg` })),
        photoSkipped: row.photoSkipped === true,
        technicianName: text(row.technicianName),
        sentDay: sfDay(row.sentAt),
        resolutionNote: text(row.resolutionNote),
        stillFailure: showsFailure(row),
        correctedAfterSending: Boolean(corrected && row.sentAt) && Date.parse(corrected!.at) > new Date(row.sentAt as string | Date).getTime(),
      };
    });
}

export async function loadRepeatBasins(): Promise<RepeatBasin[]> {
  const today = sfToday();
  const failures = await loadTreatmentFailures({ since: addDays(today, -REPEAT_DAYS - 1) });
  // Photos, names and staff notes aren't needed, so they aren't passed on.
  return findRepeatBasins(failures.map(({ photos: _photos, photoSkipped: _skipped, technicianName: _name, resolutionNote: _note, ...sighting }) => sighting), today);
}
