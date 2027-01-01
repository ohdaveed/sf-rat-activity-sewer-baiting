import { ZiteError } from 'zitejs/start';
import { zite, type ComplaintsRecordType } from './db.server';
import { loadVisibleComplaint } from './access.server';
import { activityLocationType } from './case-file-logic';
import { encodeCatchBasinNotes } from './baiting-logic';
import { sendTechnicianMosquitoAlert } from './baiting.server';
import { repeatLines } from './repeat-basins';
import { loadRepeatBasins } from './treatment-failures.server';
import { sfToday, statusAfterInspection } from './complaint-status.server';
import { inspectionForActivity, locationForActivity, type NewLocation } from './locations.server';
import { findExistingRecordIdBySubmissionKey } from './offline-sync.server';
import { sfDayOf } from './pestec-timing';
import { pesticideText, readPestDetails } from './pest-details';
import type { PesticideRecord } from './pesticide';
import type { PhotoExifRecord } from './photo-exif';
import { appliedPesticides, savePesticides } from './pesticide.server';
import { stringList } from './row-values';
import type { SignLevelMap, SignLevel } from './sign-levels';
import { signLevelFields } from './sign-levels.server';
import { activitySiteCandidate } from './treatment-site';
import { resolveTreatmentSite } from './treatment-site.server';

type AuthUser = { id: string; email: string; name?: string | null };

export type SaveActivityInput = {
  complaintId?: string;
  submissionKey: string;
  /** Pins sent together share this. */
  groupKey?: string;
  loggedAt?: string;
  noActivityObserved?: boolean;
  location: string;
  crossStreet?: string;
  zipCode?: string;
  locationType?: string | null;
  latitude?: number;
  longitude?: number;
  dateObserved?: string;
  activityObservedAt?: string;
  signsObserved: string[];
  signLevels?: SignLevelMap;
  activityLevel?: SignLevel | null;
  pestsObserved?: string[];
  mosquitoReportType?: string;
  mosquitoObservedAt?: string;
  mosquitoStandingWater?: string;
  standingWaterSource?: string;
  mosquitoLifeStage?: string[];
  mosquitoLevel?: string;
  pesticideProduct?: string;
  pesticideAmount?: number;
  pesticideUnit?: string;
  pesticides?: PesticideRecord[];
  pesticideAppliedAt?: string;
  cockroachLocation?: string;
  /** What another pest was. Saved in Other Activity. */
  otherPest?: string;
  cockroachesInCatchBasin?: boolean;
  mosquitoLarvaeInCatchBasin?: boolean;
  foodAndGarbageSources?: string;
  harborageSitesObserved?: string;
  treeWellsWithActivity?: number | null;
  catchBasinsWithActivity?: number | null;
  details?: string;
  photos?: Array<{ url: string; filename: string }>;
  photoExif?: PhotoExifRecord[];
  treatmentPoint?: string;
  exactSpot?: string;
  photoSkipped?: boolean;
  /** An existing location, or a new one to make. Neither (saved without signal) means it's matched here, or a supervisor files it. */
  locationRecordId?: string;
  newLocation?: NewLocation;
};

/** A phone's clock can be ahead; never store a time in the future. */
function loggedTime(value: string | undefined) {
  const time = value ? Date.parse(value) : Number.NaN;
  return new Date(Number.isFinite(time) ? Math.min(time, Date.now()) : Date.now()).toISOString();
}

/** The day it was seen. Like a time, never a day in the future. */
function observedDay(day: string | undefined) {
  const today = sfToday();
  return day && day <= today ? day : today;
}

const sfDay = (time: string) => `(${time} AT TIME ZONE 'America/Los_Angeles')::date`;

/**
 * Whether anything reached the complaint after a "no activity found" visit: something seen later, or a request sent to
 * Pestec. A visit entered on a later day has no time, so a request sent that same day counts as after it.
 * The record may have waited on a phone for days. If that can't be checked, assume so, and leave the status alone.
 */
async function hasNewerActivity(complaintId: string, activityId: string, day: string, loggedAt: string) {
  try {
    const { rows } = await zite.sql({
      query: `SELECT EXISTS (
          SELECT 1 FROM "ActivityAreas" a JOIN "ActivityAreasComplaints" ac ON ac."activityAreasId" = a.id
          WHERE ac."complaintsId" = $1::uuid AND a.id <> $2::uuid AND NOT COALESCE(a."noActivityObserved", false)
            AND (a."dateObserved"::date, COALESCE(a."loggedAt", a.created_at)) > ($3::date, $4::timestamptz)
        ) OR EXISTS (
          SELECT 1 FROM "SewerBaitingRequests" r JOIN "ComplaintsSewerBaitingRequests" cr ON cr."sewerBaitingRequestsId" = r.id
          WHERE cr."complaintsId" = $1::uuid AND (
            r."sentToPestecAt" > $4::timestamptz
            OR ($3::date < ${sfDay('$4::timestamptz')} AND ${sfDay('r."sentToPestecAt"')} >= $3::date)
          )
        ) AS newer`,
      params: [complaintId, activityId, day, loggedAt],
    });
    return Boolean(rows[0]?.newer);
  } catch (error) {
    console.error('Newer activity on the complaint could not be checked.', error);
    return true;
  }
}

/**
 * Saves one logged pin. Never emails Pestec: a supervisor sends baiting requests from the review screen.
 * Repeating a submissionKey returns the saved record, so a retry after a dropped signal changes nothing.
 */
export async function saveActivity(input: SaveActivityInput, user: AuthUser): Promise<{ id: string; deduplicated: boolean; alertFailed?: true }> {
  const existingId = await findExistingRecordIdBySubmissionKey('ActivityAreas', input.submissionKey);
  const pests = input.noActivityObserved ? [] : input.pestsObserved ?? [];
  // Phones with the older form send only the catch basin switch.
  const mosquitoes = pests.includes('Mosquitoes') || (!input.noActivityObserved && Boolean(input.mosquitoLarvaeInCatchBasin));
  const mosquitoSeenAt = mosquitoes ? loggedTime(input.mosquitoObservedAt ?? input.loggedAt) : null;
  // Standalone pesticide entries and mosquito activity both save application records; legacy product fields are mosquito-only.
  const pesticides = input.pesticides?.length ? input.pesticides : mosquitoes ? appliedPesticides(input) : [];
  const appliedAt = input.pesticideAppliedAt ? loggedTime(input.pesticideAppliedAt) : mosquitoSeenAt ?? loggedTime(input.loggedAt);
  const { otherPest, ...pestAnswers } = readPestDetails(input.noActivityObserved ? {} : { ...input, pesticide: pesticideText(pesticides) }, pests, input.otherPest?.trim() ?? '');
  /** The records are saved by now, so a failure in here must not make the phone think they weren't. Says when the mosquito email failed. */
  const afterSaving = async (activityId: string, complaint: ComplaintsRecordType | undefined): Promise<{ alertFailed?: true }> => {
    if (complaint) {
      const found = input.noActivityObserved ? 'nothing' : 'activity';
      const overtaken = found === 'nothing' && await hasNewerActivity(complaint.id, activityId, observedDay(input.dateObserved), loggedTime(input.loggedAt));
      // Read again last: someone may have closed it while this was saving.
      const { status } = await zite.complaints.findOne({ id: complaint.id }).catch(() => undefined) ?? complaint;
      const next = statusAfterInspection(status, found, { overtaken });
      if (next !== status) {
        await zite.complaints.update({ id: complaint.id, record: { status: next } })
          .catch(error => console.error('Activity was saved, but the complaint status was not updated.', error));
      }
    }
    if (mosquitoes) {
      // The alert still goes out if the history can't be read.
      const repeats = await loadRepeatBasins().then(basins => repeatLines(basins, activityId)).catch(error => {
        console.error('Earlier findings at this catch basin could not be checked.', error);
        return [];
      });
      const alert = {
        repeats,
        requestId: activityId,
        requestNumber: '',
        found: pestAnswers,
        exactSpot: input.exactSpot,
        location: input.location.trim(),
        crossStreet: input.crossStreet?.trim() || '',
        zipCode: input.zipCode?.trim() || '',
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
        dateObserved: mosquitoSeenAt ? sfDayOf(mosquitoSeenAt) : observedDay(input.dateObserved),
        observedAt: mosquitoSeenAt ?? undefined,
        appliedAt: pesticides.length ? appliedAt : undefined,
        requesterName: user.name?.trim() || '',
        photos: input.photos ?? [],
      };
      // One more try. Both use the same key, so the email can't go out twice.
      if (!(await sendTechnicianMosquitoAlert(alert)) && !(await sendTechnicianMosquitoAlert(alert))) return { alertFailed: true };
    }
    return {};
  };
  if (existingId) {
    // The first try may have stopped after the activity and before its pesticide. If so, finish what it left out.
    // Only for whoever logged it, so a key alone can't add pesticide to someone else's record.
    const existing = pesticides.length ? await zite.activityAreas.findOne({ id: existingId, fields: ['addedBy'] }) : undefined;
    let outcome = {};
    const own = [existing?.addedBy ?? []].flat().includes(user.id);
    if (await savePesticides(existingId, pesticides, input, appliedAt, user.id, own)) {
      // The pesticide is saved. A complaint archived since then mustn't stop the mosquito alert.
      const complaint = input.complaintId
        ? await zite.complaints.findOne({ id: input.complaintId }).then(found => loadVisibleComplaint(user, found)).catch(() => undefined)
        : undefined;
      outcome = await afterSaving(existingId, complaint);
    }
    return { id: existingId, deduplicated: true, ...outcome };
  }

  let complaint: ComplaintsRecordType | undefined;
  if (input.complaintId) {
    complaint = await loadVisibleComplaint(user, await zite.complaints.findOne({ id: input.complaintId }));
    if (complaint.archived) throw new ZiteError('BAD_REQUEST', 'Restore this complaint before logging activity.');
  }
  const noActivity = Boolean(input.noActivityObserved);
  if (noActivity && !complaint) throw new ZiteError('BAD_REQUEST', '"No activity found" needs a complaint.');

  const levels = noActivity
    ? { activityLevel: null, signLevels: null }
    : signLevelFields({ signs: input.signsObserved, signLevels: input.signLevels, activityLevel: input.activityLevel });
  const catchBasin = {
    cockroachesInCatchBasin: !noActivity && Boolean(input.cockroachesInCatchBasin),
    mosquitoLarvaeInCatchBasin: !noActivity && Boolean(input.mosquitoLarvaeInCatchBasin),
  };
  const photos = input.photos ?? [];
  const groupKey = input.groupKey?.trim() || input.submissionKey;
  const loggedAt = loggedTime(input.loggedAt);
  const dateObserved = observedDay(input.dateObserved);
  const location = await locationForActivity(input, complaint, user);
  const inspection = location ? await inspectionForActivity(location, { groupKey, day: dateObserved, at: mosquitoSeenAt && sfDayOf(mosquitoSeenAt) === dateObserved ? mosquitoSeenAt : loggedAt }, user) : null;
  const siteId = await resolveTreatmentSite(activitySiteCandidate({ ...input, standingWaterSource: pestAnswers.standingWaterSource, locationRecordId: location?.id }));
  const { records } = await zite.activityAreas.bulkCreate({
    records: [{
      location: input.location.trim(),
      crossStreet: input.crossStreet?.trim() || null,
      complaint: complaint ? [complaint.id] : null,
      locationType: activityLocationType(input.locationType || complaint?.locationType),
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      zipCode: input.zipCode?.trim() || complaint?.zipCode || null,
      dateObserved,
      activityObservedAt: input.activityObservedAt ? loggedTime(input.activityObservedAt) : null,
      details: input.details?.trim() || null,
      signsObserved: noActivity ? [] : input.signsObserved,
      ...levels,
      pestsObserved: pests,
      // Every mosquito report has one: the PUR Log page lists records by it.
      mosquitoReportType: mosquitoes ? pestAnswers.mosquitoReportType || 'Field visit' : null,
      mosquitoObservedAt: mosquitoSeenAt,
      mosquitoStandingWater: pestAnswers.mosquitoStandingWater || null,
      standingWaterSource: pestAnswers.standingWaterSource || null,
      mosquitoLifeStage: [...pestAnswers.mosquitoLifeStage],
      mosquitoLevel: pestAnswers.mosquitoLevel || null,
      cockroachLocation: pestAnswers.cockroachLocation || null,
      otherActivity: encodeCatchBasinNotes({ ...catchBasin, otherActivityNote: otherPest }) || null,
      foodAndGarbageSources: input.foodAndGarbageSources?.trim() || null,
      harborageSitesObserved: input.harborageSitesObserved?.trim() || null,
      treeWellsWithActivity: input.treeWellsWithActivity ?? null,
      catchBasinsWithActivity: input.catchBasinsWithActivity ?? null,
      noActivityObserved: noActivity,
      groupKey,
      loggedAt,
      inspection: inspection ? [inspection] : null,
      ...(siteId ? { treatmentSite: [siteId] } : {}),
      treatmentPoint: noActivity ? null : input.treatmentPoint || null,
      exactSpot: noActivity ? null : input.exactSpot?.trim() || null,
      photoSkipped: !noActivity && !photos.length && Boolean(input.photoSkipped),
      photos,
      photoExifMetadata: input.photoExif?.length ? JSON.stringify(input.photoExif) : null,
      addedBy: [user.id],
      submissionKey: input.submissionKey,
    }],
    matchOn: ['submissionKey'],
  });
  const saved = records[0];
  if (!saved) throw new ZiteError('CONFLICT', 'The activity could not be saved.');

  // A failure here must reach the phone, so it tries again: the state needs every application.
  await savePesticides(saved.id, pesticides, input, appliedAt, user.id);

  return { id: saved.id, deduplicated: false, ...await afterSaving(saved.id, complaint) };
}
