import type { ActivityAreasRecordType } from 'zitejs/db';
import { recordEdit, type ActivityAnswers } from './activity-edits';
import { gpsText } from './activity-row';
import { stringList } from './activity-map.server';
import { readCorrections } from './pesticide';
import { parseSignLevels } from './sign-levels';

/** The answers the complaint's activity form saves. */
type AreaRecord = {
  location: string;
  crossStreet?: string | null;
  zipCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  signsObserved?: unknown;
  signLevels?: string | null;
  exactSpot?: string | null;
  details?: string | null;
  photos?: ReadonlyArray<{ url: string; filename: string }>;
};

const answersOf = (area: AreaRecord): ActivityAnswers => ({
  signs: stringList(area.signsObserved),
  signLevels: parseSignLevels(area.signLevels),
  exactSpot: area.exactSpot ?? '',
  details: area.details ?? '',
  photos: area.photos ?? [],
  address: [area.location, area.crossStreet && `near ${area.crossStreet}`, area.zipCode].filter(Boolean).join(', '),
  pin: gpsText({ latitude: area.latitude ?? null, longitude: area.longitude ?? null }),
});

/** Adds the old answers to the record about to be saved. A save that changes nothing adds nothing. */
export function withEditHistory<T extends AreaRecord>(area: ActivityAreasRecordType, record: T, by: { name: string; at: string }): T & { activityEdits?: string } {
  const saved = answersOf({ ...area, location: area.location ?? '' });
  const next = answersOf(record);
  // Pages opened before the exact spot existed don't send it, and it isn't changed.
  const edits = recordEdit(saved, record.exactSpot === undefined ? { ...next, exactSpot: saved.exactSpot } : next, readCorrections(area.activityEdits), by);
  return edits ? { ...record, activityEdits: JSON.stringify(edits) } : record;
}
