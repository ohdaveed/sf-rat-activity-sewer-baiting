import { ZiteError } from 'zitejs/start';
import { zite } from 'zitejs/db';
import { activityState, isRodentActivity, mergeSpots, type ReviewSpot } from './activity-groups';
import { APP_ID } from './app-id';
import { sfToday } from './complaint-status.server';
import { findExistingRecordIdBySubmissionKey } from './offline-sync.server';
import { sfDayOf } from './pestec-timing';
import { cleanAttachments, ensureRequestNumber, sendInspectionToPestecRecord } from './reports.server';
import { parseSignLevels, type SignLevel } from './sign-levels';

// Supervisor review (spec 4.7): activity that hasn't gone to Pestec, and turning it into baiting requests.

const text = (value: unknown) => (value === null || value === undefined ? '' : value instanceof Date ? value.toISOString() : String(value));
const iso = (value: unknown) => {
  const time = value ? Date.parse(text(value)) : Number.NaN;
  return Number.isFinite(time) ? new Date(time).toISOString() : '';
};
const num = (value: unknown) => (value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? null : Number(value));
const parsed = (value: unknown): unknown => {
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch { return null; }
};
const list = (value: unknown): unknown[] => { const items = parsed(value); return Array.isArray(items) ? items.filter(Boolean) : []; };
const strings = (value: unknown) => list(value).map(String);

const REVIEW_LIMIT = 1000;

/** Activity not yet sent to Pestec. With ids, returns those records whatever their state. */
export async function loadReviewSpots(ids?: readonly string[]): Promise<ReviewSpot[]> {
  if (ids && !ids.length) return [];
  const only = ids ? `WHERE a.id::text IN (${ids.map((_, index) => `$${index + 1}`).join(', ')})` : '';
  const [{ rows }, users] = await Promise.all([
    zite.sql({
      query: `
        SELECT a.id::text AS id,
          a."groupKey" AS "groupKey",
          a."loggedAt" AS "loggedAt",
          a.created_at AS "createdAt",
          to_char(a."dateObserved", 'YYYY-MM-DD') AS "dateObserved",
          a.location AS location,
          a."crossStreet" AS "crossStreet",
          a."zipCode" AS "zipCode",
          a.latitude AS latitude,
          a.longitude AS longitude,
          a."signsObserved" AS "signsObserved",
          a."signLevels" AS "signLevels",
          a."activityLevel" AS "activityLevel",
          a."pestsObserved" AS "pestsObserved",
          a."otherActivity" AS "otherActivity",
          a."foodAndGarbageSources" AS "foodAndGarbageSources",
          a."harborageSitesObserved" AS "harborageSitesObserved",
          a."treeWellsWithActivity" AS "treeWellsWithActivity",
          a."catchBasinsWithActivity" AS "catchBasinsWithActivity",
          a."noActivityObserved" AS "noActivityObserved",
          a.details AS details,
          a.photos AS photos,
          a."addedBy" AS "addedBy",
          jsonb_agg(DISTINCT c.id::text) AS "complaintIds",
          jsonb_agg(DISTINCT c."complaintId") AS "complaintNumbers",
          COUNT(DISTINCT r.id) FILTER (WHERE r."sentToPestecAt" IS NOT NULL) AS "sentRequests",
          MIN(r.id::text) FILTER (WHERE r."sentToPestecAt" IS NULL) AS "openRequestId",
          MIN(r."requestNumber") FILTER (WHERE r."sentToPestecAt" IS NULL) AS "openRequestNumber"
        FROM "ActivityAreas" a
        LEFT JOIN "ActivityAreasComplaints" ac ON ac."activityAreasId" = a.id
        LEFT JOIN "Complaints" c ON c.id = ac."complaintsId"
        LEFT JOIN "ActivityAreasSewerBaitingRequests" ar ON ar."activityAreasId" = a.id
        LEFT JOIN "SewerBaitingRequests" r ON r.id = ar."sewerBaitingRequestsId"
        ${only}
        GROUP BY a.id
        HAVING NOT COALESCE(BOOL_OR(COALESCE(c."archived", false)), false)
          ${ids ? '' : 'AND COUNT(r.id) FILTER (WHERE r."sentToPestecAt" IS NOT NULL) = 0 AND NOT COALESCE(a."noActivityObserved", false)'}
        ORDER BY a.created_at DESC
        LIMIT ${REVIEW_LIMIT}
      `,
      params: ids ? [...ids] : [],
    }),
    zite.auth.findAllUsers({ appIds: [APP_ID], limit: 200 }),
  ]);
  const names = new Map(users.records.map(user => [user.id, user.name?.trim() || user.email]));

  return rows.flatMap((row): ReviewSpot[] => {
    const signs = strings(row.signsObserved);
    const pests = strings(row.pestsObserved);
    const groupKey = text(row.groupKey);
    if (!isRodentActivity({ noActivityObserved: Boolean(row.noActivityObserved), groupKey, signs, pests })) return [];
    const loggedAt = iso(row.loggedAt) || iso(row.createdAt);
    const requestId = text(row.openRequestId);
    const addedBy = Array.isArray(parsed(row.addedBy)) ? strings(row.addedBy)[0] : text(row.addedBy);
    return [{
      id: text(row.id),
      groupKey,
      loggedAt,
      dateObserved: text(row.dateObserved) || (loggedAt ? sfDayOf(loggedAt) : ''),
      location: text(row.location),
      crossStreet: text(row.crossStreet),
      zipCode: text(row.zipCode),
      latitude: num(row.latitude),
      longitude: num(row.longitude),
      signs,
      signLevels: parseSignLevels(row.signLevels),
      activityLevel: text(row.activityLevel),
      pests,
      otherActivity: text(row.otherActivity),
      foodAndGarbageSources: text(row.foodAndGarbageSources),
      harborageSitesObserved: text(row.harborageSitesObserved),
      treeWellsWithActivity: num(row.treeWellsWithActivity),
      catchBasinsWithActivity: num(row.catchBasinsWithActivity),
      details: text(row.details),
      photos: cleanAttachments(list(row.photos) as Parameters<typeof cleanAttachments>[0]).map(({ url, filename }) => ({ url, filename: filename || 'photo' })),
      technicianName: names.get(addedBy ?? '') ?? 'Staff member',
      complaintIds: strings(row.complaintIds),
      complaintNumbers: strings(row.complaintNumbers),
      state: activityState({ sentRequests: Number(row.sentRequests ?? 0), openRequestId: requestId }),
      requestId,
      requestNumber: text(row.openRequestNumber),
    }];
  });
}

export type RequestFromActivityInput = {
  submissionKey: string;
  activityIds: string[];
  locationOfSewer: string;
  crossStreet?: string;
  zipCode?: string;
  latitude: number;
  longitude: number;
  activityLevel?: SignLevel | null;
  foodAndGarbageSources?: string;
  harborageSitesObserved?: string;
  additionalInformation?: string;
  treeWellsWithActivity?: number | null;
  catchBasinsWithActivity?: number | null;
  photoUrls: string[];
};

/**
 * Creates one baiting request from logged activity and emails Pestec. Signs, levels, pests and complaints are
 * read from the saved activity here, never from the browser. Callers must check that the user is a supervisor.
 */
export async function createRequestFromActivity(input: RequestFromActivityInput, user: { id: string }) {
  const existingId = await findExistingRecordIdBySubmissionKey('SewerBaitingRequests', input.submissionKey);
  let request = existingId ? await zite.sewerBaitingRequests.findOne({ id: existingId }) : undefined;

  if (!request) {
    const ids = [...new Set(input.activityIds)];
    const spots = await loadReviewSpots(ids);
    if (!ids.length || spots.length !== ids.length) {
      throw new ZiteError('BAD_REQUEST', 'Some of this activity is no longer available. Refresh the page and try again.');
    }
    const taken = spots.find(spot => spot.state !== 'unsent');
    if (taken) {
      throw new ZiteError('CONFLICT', `${taken.location || 'One of these pins'} is already on a baiting request. Refresh the page and try again.`);
    }
    const merged = mergeSpots(spots);
    const photos = merged.photos.filter(photo => input.photoUrls.includes(photo.url)).slice(0, 3);
    const { records } = await zite.sewerBaitingRequests.bulkCreate({
      records: [{
        locationOfSewer: input.locationOfSewer.trim(),
        crossStreet: input.crossStreet?.trim() || null,
        zipCode: input.zipCode?.trim() || null,
        latitude: input.latitude,
        longitude: input.longitude,
        dateActivityObserved: merged.dateObserved || sfToday(),
        complaint: merged.complaintIds.length ? merged.complaintIds : null,
        complaintIdEntered: merged.complaintNumbers[0] ?? null,
        activityArea: ids,
        observedRodentActivity: merged.signs,
        signLevels: Object.keys(merged.signLevels).length ? JSON.stringify(merged.signLevels) : null,
        activityLevel: merged.activityLevel ?? input.activityLevel ?? null,
        pestsObserved: merged.pests,
        otherActivity: merged.otherActivity || null,
        treeWellsWithActivity: input.treeWellsWithActivity ?? null,
        catchBasinsWithActivity: input.catchBasinsWithActivity ?? null,
        foodAndGarbageSources: input.foodAndGarbageSources?.trim() || null,
        harborageSitesObserved: input.harborageSitesObserved?.trim() || null,
        additionalInformation: input.additionalInformation?.trim() || null,
        photosOrMaps: photos,
        requestedBy: [user.id],
        status: 'Not sent',
        needsResend: false,
        resendCount: 0,
        lastEditedAt: new Date().toISOString(),
        submissionKey: input.submissionKey,
      }],
      matchOn: ['submissionKey'],
    });
    request = records[0];
  }
  if (!request) throw new ZiteError('CONFLICT', 'Could not save the baiting request.');
  const requestNumber = await ensureRequestNumber(request);
  const delivery = await sendInspectionToPestecRecord(request.id);
  return { id: request.id, requestNumber, sent: delivery.sent, deliveryReason: delivery.reason };
}
