import { zite } from 'zitejs/db';
import { ZiteError } from 'zitejs/start';
import { stringList } from './activity-map.server';
import { MOSQUITO_LARVAE_CATCH_BASIN_TAG } from './baiting-logic';
import { sfToday } from './complaint-status.server';
import { EMAIL_SIGNATURE, sendOutgoingEmail } from './outgoing-email.server';
import { isTreatmentFailure } from './pesticide';
import { PESTICIDE_LINE_SQL } from './pesticide.server';
import { sfDayOf } from './pestec-timing';
import { findRepeatBasins, REPEAT_DAYS, repeatLines, type RepeatBasin } from './repeat-basins';
import { detailTable, escapeHtml, pestecAddresses } from './reports.server';
import { addDays, calendarDay, FAILURE_DUE_DAYS, FAILURE_STATUSES, lifeStageText, noticeNumberFor, noticeRows, type TreatmentFailure } from './treatment-failures';

type Supervisor = { id: string; email: string };

const LIMIT = 500;
/** A year of failures, for finding repeats. */
const YEAR_LIMIT = 5000;
const MAX_PHOTOS = 10;
/** Phones with the older form only ticked "larvae in a catch basin", which is saved as a tag. */
const OLDER_FORM = `COALESCE(a."otherActivity", '') LIKE '%${MOSQUITO_LARVAE_CATCH_BASIN_TAG}%'`;
const text = (value: unknown) => (value === null || value === undefined ? '' : String(value));
const number = (value: unknown) => (value === null || value === undefined || value === '' ? null : Number(value));
const sfDay = (value: unknown) => (value ? sfDayOf(value as string | Date) : '');

/**
 * Failures come from the logged activity itself, so logging one saves nothing extra. A record is added only when a
 * supervisor acts on it. Archiving the complaint doesn't hide a failure, because Pestec still has to be told.
 */
export async function loadTreatmentFailures({ activityId, since }: { activityId?: string; since?: string } = {}): Promise<TreatmentFailure[]> {
  const { rows } = await zite.sql({
    query: `
      SELECT a.id::text AS id, a.location AS location, a."crossStreet" AS "crossStreet", a."zipCode" AS "zipCode", a."exactSpot" AS "exactSpot",
        a.latitude AS latitude, a.longitude AS longitude, a."dateObserved"::text AS "dateObserved", a."mosquitoObservedAt" AS "mosquitoObservedAt",
        a."standingWaterSource" AS "standingWaterSource", a."mosquitoLifeStage" AS "mosquitoLifeStage", a."mosquitoLevel" AS "mosquitoLevel",
        ${OLDER_FORM} AS "olderForm", a.photos AS photos, a."photoSkipped" AS "photoSkipped",
        ${PESTICIDE_LINE_SQL} AS pesticide, u."name" AS "technicianName",
        f.id::text AS "recordId", f."noticeNumber" AS "noticeNumber", f.status AS status, f."sentAt" AS "sentAt", f."dueDate"::text AS "dueDate", f."resolutionNote" AS "resolutionNote"
      FROM "ActivityAreas" a
      LEFT JOIN "ziteUsers" u ON u.id = a."addedBy"->>0
      LEFT JOIN "ActivityAreasTreatmentFailures" af ON af."activityAreasId" = a.id
      LEFT JOIN "TreatmentFailures" f ON f.id = af."treatmentFailuresId"
      WHERE ${activityId ? 'a.id = $1::uuid AND ' : since ? '(a."mosquitoObservedAt" >= $1::date OR a."dateObserved" >= $1::date) AND ' : ''}(${OLDER_FORM} OR a."standingWaterSource" LIKE '%Catch basin%')
      ORDER BY (COALESCE(f.status, 'Waiting') IN ('Waiting', 'Sent')) DESC, a."loggedAt" DESC
      LIMIT ${since ? YEAR_LIMIT : LIMIT}`,
    params: activityId ? [activityId] : since ? [since] : [],
  });
  return rows
    .filter(row => (stringList(row.mosquitoLifeStage).length ? isTreatmentFailure(text(row.standingWaterSource), stringList(row.mosquitoLifeStage)) : row.olderForm === true))
    .map(row => {
      const dateObserved = sfDay(row.mosquitoObservedAt) || calendarDay(row.dateObserved);
      const photos = typeof row.photos === 'string' ? JSON.parse(row.photos) as unknown : row.photos;
      return {
        activityId: text(row.id),
        recordId: text(row.recordId),
        noticeNumber: text(row.noticeNumber) || noticeNumberFor(text(row.id), dateObserved),
        status: FAILURE_STATUSES.find(status => status === row.status) ?? 'Waiting',
        location: text(row.location),
        crossStreet: text(row.crossStreet),
        zipCode: text(row.zipCode),
        exactSpot: text(row.exactSpot),
        latitude: number(row.latitude),
        longitude: number(row.longitude),
        dateObserved,
        lifeStages: stringList(row.mosquitoLifeStage),
        level: text(row.mosquitoLevel),
        pesticide: text(row.pesticide),
        photos: (Array.isArray(photos) ? photos as Array<{ url?: string; filename?: string }> : []).filter(photo => photo.url?.startsWith('https://')).slice(0, MAX_PHOTOS).map((photo, index) => ({ url: photo.url!, filename: photo.filename || `catch-basin-${index + 1}.jpg` })),
        photoSkipped: row.photoSkipped === true,
        technicianName: text(row.technicianName),
        sentDay: sfDay(row.sentAt),
        dueDate: calendarDay(row.dueDate),
        resolutionNote: text(row.resolutionNote),
      };
    });
}

export async function loadRepeatBasins(): Promise<RepeatBasin[]> {
  const today = sfToday();
  const failures = await loadTreatmentFailures({ since: addDays(today, -REPEAT_DAYS - 1) });
  // Photos, names and staff notes aren't needed, so they aren't passed on.
  return findRepeatBasins(failures.map(({ photos: _photos, photoSkipped: _skipped, technicianName: _name, resolutionNote: _note, ...sighting }) => sighting), today);
}

async function findFailure(activityId: string) {
  const [failure] = await loadTreatmentFailures({ activityId });
  if (!failure) throw new ZiteError('NOT_FOUND', 'This treatment failure no longer exists.');
  return failure;
}

export type NoticeOutcome = 'sent' | 'already_sent' | 'no_recipient' | 'send_failed' | 'test_inbox' | 'sent_not_saved';

export async function sendFailureNotice(activityId: string, user: Supervisor): Promise<NoticeOutcome> {
  const failure = await findFailure(activityId);
  if (failure.status !== 'Waiting') return 'already_sent';
  const { emails, replyTo, testMode, isTestSend, copy } = await pestecAddresses();
  if (!emails.length) return 'no_recipient';
  const dueDate = addDays(sfToday(), FAILURE_DUE_DAYS);
  const rows = noticeRows(failure, dueDate, repeatLines(await loadRepeatBasins(), activityId)).map(([label, value]): [string, string] => [label, escapeHtml(value)]);
  if (failure.latitude !== null && failure.longitude !== null) {
    const pin = `${failure.latitude},${failure.longitude}`;
    rows.push(['Map', `<a href="https://www.google.com/maps/search/?api=1&amp;query=${pin}">Open in Google Maps (${pin})</a>`]);
  }
  try {
    const result = await sendOutgoingEmail({
      to: emails,
      cc: copy(user.email),
      replyTo,
      subject: `${isTestSend && !testMode ? '[Demo] ' : ''}Treatment Failure Notice ${failure.noticeNumber}: ${[failure.location, failure.zipCode].filter(Boolean).join(', ')}`,
      html: `<h1 style="margin:0 0 10px;font-size:22px;">Treatment Failure Notice</h1>`
        + `<p style="margin:0 0 12px;">Hello Pestec team,</p>`
        + `<p style="margin:0 0 12px;">During a field inspection, Healthy Housing and Vector Control staff found live mosquito ${escapeHtml(lifeStageText(failure.lifeStages))} in a catch basin covered by your monthly treatment. The details are below.</p>`
        + `<p style="margin:0 0 12px;"><strong>Please re-treat the catch basin at the location below by ${rows.find(([label]) => label === 'Re-treatment due by')?.[1] ?? ''}</strong>, and reply to this email to confirm when the work is complete.</p>`
        + `${detailTable(rows)}`
        + `<p style="margin:16px 0 0;font-size:14px;">If you have any questions about this notice, please reply to this email.</p>`
        + `<p style="margin:12px 0 0;font-size:14px;">Thank you,</p>${EMAIL_SIGNATURE}`,
      attachments: failure.photos,
      idempotencyKey: isTestSend ? `treatment-failure-test-${activityId}-${Date.now()}` : `treatment-failure-${activityId}`,
    });
    if (!result.success) {
      console.error('The treatment failure notice was not accepted by the sender.', result.warnings ?? []);
      return 'send_failed';
    }
  } catch (error) {
    console.error('The treatment failure notice could not be sent.', error);
    return 'send_failed';
  }
  if (isTestSend) return 'test_inbox';
  try {
    const record = { status: 'Sent', sentAt: new Date().toISOString(), sentBy: [user.id], dueDate };
    await saveFailure(failure, record).catch(() => saveFailure(failure, record));
    return 'sent';
  } catch (error) {
    // Pestec has it, and the save was tried twice.
    console.error(`Notice ${failure.noticeNumber} was emailed, but its status was not saved.`, error);
    return 'sent_not_saved';
  }
}

export async function settleFailure(activityId: string, status: 'Resolved' | 'Not a failure', note: string, user: Supervisor) {
  const failure = await findFailure(activityId);
  if (failure.status === 'Resolved' || failure.status === 'Not a failure') throw new ZiteError('CONFLICT', 'Someone else already settled this.');
  await saveFailure(failure, { status, resolvedAt: new Date().toISOString(), resolvedBy: [user.id], resolutionNote: note });
}

/** One record for each activity: its notice number is the key. */
async function saveFailure(failure: TreatmentFailure, record: Omit<Parameters<typeof zite.treatmentFailures.create>[0]['record'], 'noticeNumber' | 'activity'>) {
  if (failure.recordId) await zite.treatmentFailures.update({ id: failure.recordId, record });
  else await zite.treatmentFailures.bulkCreate({ records: [{ ...record, noticeNumber: failure.noticeNumber, activity: [failure.activityId] }], matchOn: ['noticeNumber'] });
}
