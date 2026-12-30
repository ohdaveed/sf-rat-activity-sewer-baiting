import { archiveTablesOn, zite } from './db.server';
import { ZiteError } from 'zitejs/start';
import { isSupervisor } from './access.server';
import { recordEdit } from './activity-edits';
import { afterSignChange, canEditActivity, hasMosquitoes, highestLevel, missingEditedSigns } from './activity-groups';
import { loadReviewSpots } from './activity-spots.server';
import type { ActivitySign } from './case-file-logic';
import type { SignLevelMap } from './sign-levels';
import { signLevelFields } from './sign-levels.server';

/** `seen` is how many edits the person saw, so two people can't overwrite each other. */
export type ActivityEdit = {
  activityId: string;
  seen: number;
  signs: ActivitySign[];
  signLevels: SignLevelMap;
  exactSpot: string;
  details: string;
  photos: Array<{ url: string; filename: string }>;
};

/** Corrects activity that is on no baiting request yet, and keeps the old answers. */
export async function saveLoggedActivity(edit: ActivityEdit, user: { id: string; email: string; name?: string | null }): Promise<void> {
  const [[spot], supervisor] = await Promise.all([loadReviewSpots({ ids: [edit.activityId] }), isSupervisor(user.email)]);
  if (!spot) throw new ZiteError('NOT_FOUND', 'That activity no longer exists. Refresh the page and try again.');
  if (spot.state !== 'unsent') throw new ZiteError('CONFLICT', 'This activity is already on a baiting request, so it can’t be changed. Log new activity instead.');
  if (!canEditActivity(spot, { id: user.id, isSupervisor: supervisor })) {
    throw new ZiteError('FORBIDDEN', 'Only the technician who logged this activity, or a supervisor, can change it.');
  }
  if (spot.edits.length !== edit.seen) throw new ZiteError('CONFLICT', 'Someone else just changed this. Close this and open it again.');
  const exactSpot = edit.exactSpot.trim();
  const details = edit.details.trim();
  if (hasMosquitoes(spot) && exactSpot !== spot.exactSpot.trim()) {
    throw new ZiteError('BAD_REQUEST', 'This activity has mosquitoes. To change where exactly, edit its report in the PUR Log.');
  }
  // Older activity can have an overall level and no signs. It keeps that level.
  const levels = signLevelFields({ signs: edit.signs, signLevels: edit.signLevels, activityLevel: spot.signs.length ? null : highestLevel([spot.activityLevel]) });
  const { pests, treatmentPoint } = afterSignChange(spot, edit.signs);
  if (missingEditedSigns({ noActivityObserved: spot.noActivity, groupKey: spot.groupKey, pests: spot.pests, signs: spot.signs, otherActivity: spot.otherActivity }, { pests, signs: edit.signs })) {
    throw new ZiteError('BAD_REQUEST', 'Choose at least one sign.');
  }
  const next = { signs: edit.signs, signLevels: edit.signLevels, activityLevel: levels.activityLevel ?? '', pests, exactSpot, details, photos: edit.photos };
  const edits = recordEdit(spot, next, spot.edits, { name: user.name?.trim() || user.email, at: new Date().toISOString() });
  if (!edits) throw new ZiteError('BAD_REQUEST', 'Nothing was changed.');

  await zite.activityAreas.update({
    id: spot.id,
    record: {
      signsObserved: edit.signs,
      ...levels,
      exactSpot: exactSpot || null,
      ...(!archiveTablesOn() && (exactSpot !== spot.exactSpot.trim() || treatmentPoint !== spot.treatmentPoint) ? { treatmentSite: [] } : {}),
      details: details || null,
      photos: edit.photos,
      ...(edit.photos.length > 0 && { photoSkipped: false }),
      ...(pests !== spot.pests && { pestsObserved: pests }),
      ...(treatmentPoint !== spot.treatmentPoint && { treatmentPoint: treatmentPoint || null }),
      activityEdits: JSON.stringify(edits),
    },
  });
}
