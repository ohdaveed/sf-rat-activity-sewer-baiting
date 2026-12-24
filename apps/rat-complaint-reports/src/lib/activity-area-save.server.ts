import type { ActivityAreasRecordType } from 'zitejs/db';
import { ZiteError } from 'zitejs/start';
import { recordEdit, type ActivityAnswers } from './activity-edits';
import { afterSignChange, highestLevel, isRodentActivity } from './activity-groups';
import { gpsText } from './activity-row';
import { stringList } from './activity-map.server';
import { readCorrections } from './pesticide';
import { parseSignLevels, type SignLevel } from './sign-levels';

/** The answers the complaint's activity form saves. */
type AreaRecord = {
  location: string;
  crossStreet?: string | null;
  zipCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  signsObserved?: unknown;
  signLevels?: string | null;
  activityLevel?: SignLevel | null;
  pestsObserved?: string[] | null;
  exactSpot?: string | null;
  details?: string | null;
  photos?: ReadonlyArray<{ url: string; filename: string }>;
};

const answersOf = (area: AreaRecord): ActivityAnswers => ({
  signs: stringList(area.signsObserved),
  signLevels: parseSignLevels(area.signLevels),
  activityLevel: area.activityLevel ?? '',
  pests: stringList(area.pestsObserved),
  exactSpot: area.exactSpot ?? '',
  details: area.details ?? '',
  photos: area.photos ?? [],
  address: [area.location, area.crossStreet && `near ${area.crossStreet}`, area.zipCode].filter(Boolean).join(', '),
  pin: gpsText({ latitude: area.latitude ?? null, longitude: area.longitude ?? null }),
});

/**
 * The rules of the edit form on the location page, for the complaint's form. `seen` is how many edits the page showed;
 * pages opened before it existed don't send it. Returns the record with what else changes with the signs.
 */
export function checkAreaEdit<T extends AreaRecord>(area: ActivityAreasRecordType, record: T, seen: number | undefined): T & { treatmentPoint?: string | null } {
  if (seen !== undefined && readCorrections(area.activityEdits).length !== seen) {
    throw new ZiteError('CONFLICT', 'Someone else just changed this. Close this, refresh the page and open it again.');
  }
  const saved = { pests: stringList(area.pestsObserved), signs: stringList(area.signsObserved), otherActivity: area.otherActivity ?? '', treatmentPoint: area.treatmentPoint ?? '' };
  const signs = stringList(record.signsObserved);
  const { pests, treatmentPoint } = afterSignChange(saved, signs);
  const counts = { noActivityObserved: Boolean(area.noActivityObserved), groupKey: area.groupKey ?? '' };
  if (isRodentActivity({ ...counts, ...saved }) && !isRodentActivity({ ...counts, signs, pests })) throw new ZiteError('BAD_REQUEST', 'Choose at least one sign.');
  return {
    ...record,
    // Older activity can have an overall level and no signs. It keeps that level.
    ...(!saved.signs.length && !signs.length && { activityLevel: highestLevel([area.activityLevel ?? '']) }),
    ...(pests !== saved.pests && { pestsObserved: pests }),
    ...(treatmentPoint !== saved.treatmentPoint && { treatmentPoint: treatmentPoint || null }),
  };
}

/** Adds the old answers to the record about to be saved. A save that changes nothing adds nothing. */
export function withEditHistory<T extends AreaRecord>(area: ActivityAreasRecordType, record: T, by: { name: string; at: string }): T & { activityEdits?: string } {
  const saved = answersOf({ ...area, activityLevel: highestLevel([area.activityLevel ?? '']), location: area.location ?? '' });
  // The pests are in the record only when they change.
  const next = answersOf({ ...record, pestsObserved: record.pestsObserved ?? area.pestsObserved });
  // Pages opened before the exact spot existed don't send it, and it isn't changed.
  const edits = recordEdit(saved, record.exactSpot === undefined ? { ...next, exactSpot: saved.exactSpot } : next, readCorrections(area.activityEdits), by);
  return edits ? { ...record, activityEdits: JSON.stringify(edits) } : record;
}
