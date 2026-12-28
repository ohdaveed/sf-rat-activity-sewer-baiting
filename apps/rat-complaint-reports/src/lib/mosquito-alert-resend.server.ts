import { zite } from './db.server';
import { ZiteError } from 'zitejs/start';
import { isSupervisor } from './access.server';
import { stringList } from './activity-map.server';
import { sendTechnicianMosquitoAlert } from './baiting.server';
import { sfDayOf } from './pestec-timing';
import { readPestDetails } from './pest-details';
import { pesticideLines } from './pesticide.server';
import { repeatLines } from './repeat-basins';
import { loadRepeatBasins } from './treatment-failures.server';

const iso = (value: unknown) => (value ? new Date(value as string | Date).toISOString() : undefined);

/** Sends the mosquito alert for activity already saved, from what is recorded now. Does nothing if it already went out. */
export async function resendMosquitoAlert(id: string, user: { id: string; email: string }): Promise<{ sent: true }> {
  const area = await zite.activityAreas.findOne({ id });
  if (!area?.mosquitoReportType) throw new ZiteError('NOT_FOUND', 'This mosquito report no longer exists.');
  if (![area.addedBy ?? []].flat().includes(user.id) && !(await isSupervisor(user.email))) {
    throw new ZiteError('FORBIDDEN', 'Only the technician who logged it or a supervisor can send this alert.');
  }
  if (area.mosquitoAlertSentAt) return { sent: true };
  const [lines, extra, repeats] = await Promise.all([
    pesticideLines([id]),
    zite.sql({
      query: `SELECT u."name" AS "technicianName", (
          SELECT MIN(p."appliedAt") FROM "PesticideApplications" p JOIN "ActivityAreasPesticideApplications" ap ON ap."pesticideApplicationsId" = p.id
          WHERE ap."activityAreasId" = a.id AND NOT COALESCE(p."enteredByMistake", false)
        ) AS "appliedAt"
        FROM "ActivityAreas" a LEFT JOIN "ziteUsers" u ON u.id = a."addedBy"->>0 WHERE a.id = $1::uuid`,
      params: [id],
    }),
    loadRepeatBasins().then(basins => repeatLines(basins, id)).catch(error => {
      console.error('Earlier findings at this catch basin could not be checked.', error);
      return [];
    }),
  ]);
  const observedAt = iso(area.mosquitoObservedAt);
  const { otherPest: _, ...found } = readPestDetails({ ...area, pesticide: lines.get(id) ?? '' }, stringList(area.pestsObserved), '');
  const sent = await sendTechnicianMosquitoAlert({
    repeats,
    requestId: id,
    requestNumber: '',
    found,
    exactSpot: area.exactSpot ?? undefined,
    location: area.location ?? '',
    crossStreet: area.crossStreet ?? '',
    zipCode: area.zipCode ?? '',
    latitude: area.latitude ?? null,
    longitude: area.longitude ?? null,
    dateObserved: observedAt ? sfDayOf(observedAt) : iso(area.dateObserved)?.slice(0, 10) ?? '',
    observedAt,
    appliedAt: iso(extra.rows[0]?.appliedAt),
    requesterName: String(extra.rows[0]?.technicianName ?? ''),
    photos: (area.photos ?? []).map(photo => ({ url: photo.url, filename: photo.filename ?? 'photo' })),
  });
  if (!sent) throw new ZiteError('INTERNAL_ERROR', 'The alert did not go out. Try again in a few minutes.');
  return { sent };
}
