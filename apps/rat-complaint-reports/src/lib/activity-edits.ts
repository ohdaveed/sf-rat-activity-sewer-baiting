import type { PesticideCorrection } from './pesticide';
import { highestSignLevel, signLabels, type SignLevelMap } from './sign-levels';

/** The answers whose old values are kept. The address and pin change only when activity is edited from a complaint. */
export type ActivityAnswers = {
  signs: readonly string[];
  signLevels: SignLevelMap;
  activityLevel?: string;
  pests?: readonly string[];
  exactSpot: string;
  details: string;
  photos: ReadonlyArray<{ url: string; filename: string }>;
  address?: string;
  pin?: string;
};

/** The history with this edit added, or null when nothing changed. Lists only what changed. */
export function recordEdit(saved: ActivityAnswers, next: ActivityAnswers, history: readonly PesticideCorrection[], by: { name: string; at: string }): PesticideCorrection[] | null {
  const signs = (answers: ActivityAnswers) => signLabels(answers.signs, answers.signLevels);
  const urls = (answers: ActivityAnswers) => answers.photos.map(photo => photo.url).sort().join('\n');
  const names = (answers: ActivityAnswers) => answers.photos.map(photo => photo.filename).join(', ');
  const line = (label: string, was = '', now = ''): [string, string, string, boolean] => [label, was.trim(), now.trim(), was.trim() === now.trim()];
  // Older activity can have an overall level its signs don't explain. Without this row that level would be lost.
  const sameLevel = !saved.activityLevel || saved.activityLevel === next.activityLevel || saved.activityLevel === highestSignLevel(saved.signs, saved.signLevels);
  const rows: Array<[string, string, string, boolean]> = [
    line('Address', saved.address, next.address),
    line('Pin', saved.pin, next.pin),
    line('Pests', saved.pests?.join(', '), next.pests?.join(', ')),
    ['Signs', signs(saved).join(', '), signs(next).join(', '), signs(saved).sort().join() === signs(next).sort().join()],
    ['Overall level', saved.activityLevel ?? '', next.activityLevel ?? '', sameLevel],
    line('Exact spot', saved.exactSpot, next.exactSpot),
    line('Staff note', saved.details, next.details),
    ['Photos', names(saved), names(next), urls(saved) === urls(next)],
  ];
  const changed = rows.filter(([, , , same]) => !same);
  if (!changed.length) return null;
  const text = (index: 1 | 2) => changed.map(row => `${row[0]}: ${row[index] || 'none'}`).join(' · ');
  return [...history, { was: text(1), now: text(2), by: by.name, at: by.at }];
}
