import { zite } from 'zitejs/db';
import { ZiteError } from 'zitejs/start';
import { complaintAccess, loadVisibleComplaint } from './access.server';
import { checkAreaEdit, withEditHistory } from './activity-area-save.server';
import type { AreaCorrection } from './case-file.functions';
import { activityLocationType } from './case-file-logic';
import { refileMovedActivity } from './moved-place.server';
import { pesticideLines } from './pesticide.server';
import { toActivityView } from './reports.server';
import { signLevelFields } from './sign-levels.server';

/** Saves the complaint page's activity form. `placeNote` says where the activity went, when its address or pin moved it. */
export async function correctArea(data: AreaCorrection, user: { id: string; email: string; name?: string | null }) {
  const complaint = await loadVisibleComplaint(user, await zite.complaints.findOne({ id: data.complaintId }));
  if (complaint.archived) {
    throw new ZiteError('BAD_REQUEST', 'Restore this complaint before editing activity.');
  }
  const { canEdit } = await complaintAccess(user, complaint);
  if (!canEdit) {
    throw new ZiteError('FORBIDDEN', 'Only the assigned inspector or a supervisor can edit activity on this complaint.');
  }

  const record = {
    location: data.location.trim(),
    crossStreet: data.crossStreet?.trim() || null,
    // Pages opened before the choices were narrowed can still send "City Owned Property".
    locationType: activityLocationType(data.locationType),
    zipCode: data.zipCode?.trim() || complaint.zipCode || null,
    latitude: data.latitude,
    longitude: data.longitude,
    signsObserved: data.signsObserved,
    ...signLevelFields({ signs: data.signsObserved, signLevels: data.signLevels, activityLevel: data.activityLevel }),
    // Pages opened before this field existed don't send it.
    ...(data.exactSpot === undefined ? {} : { exactSpot: data.exactSpot || null }),
    details: data.details?.trim() || null,
    photos: data.photos,
  };

  const existingArea = await zite.activityAreas.findOne({ id: data.areaId });
  const linkedIds = [existingArea?.complaint ?? []].flat();
  if (!existingArea || !linkedIds.includes(complaint.id)) {
    throw new ZiteError('NOT_FOUND', 'Activity not found on this complaint.');
  }
  // Deleted requests can leave their ids behind, so check that one still exists.
  const requests = await Promise.all([existingArea.sewerBaitingRequests ?? []].flat().map(id => zite.sewerBaitingRequests.findOne({ id })));
  if (requests.some(Boolean)) {
    throw new ZiteError('CONFLICT', 'This activity is already on a baiting request, so it can\'t be changed. Log new activity instead.');
  }
  const by = { name: user.name?.trim() || user.email, at: new Date().toISOString() };
  const checked = checkAreaEdit(existingArea, record, data.seen);
  const place = await refileMovedActivity(existingArea, checked, user);
  await zite.activityAreas.update({ id: data.areaId, record: { ...withEditHistory(existingArea, checked, by), ...place.change } });
  await place.tidy().catch(error => console.error('An empty visit was left over after its activity moved.', error));
  const refreshed = await zite.activityAreas.findOne({ id: data.areaId });
  if (!refreshed) throw new ZiteError('NOT_FOUND', 'Activity not found.');
  return { ...toActivityView(refreshed, (await pesticideLines([refreshed.id])).get(refreshed.id)), placeNote: place.note };
}
