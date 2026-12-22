import type { NoteView } from './reports.types';

export type TimelineEntry = {
  note: NoteView;
  /** Whole months without notes between this note and the next older one, when long enough to point out. */
  quietMonths: number;
};
export type TimelineYear = { year: string; entries: TimelineEntry[] };

/** Gaps shorter than this are normal between visits. */
const MIN_QUIET_MONTHS = 3;
const PREVIEW_CHARS = 280;
const PREVIEW_LINES = 4;

const dayParts = (value: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return match ? { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) } : null;
};

function monthsBetween(older: string, newer: string) {
  const [a, b] = [dayParts(older), dayParts(newer)];
  if (!a || !b) return 0;
  return (b.year - a.year) * 12 + (b.month - a.month) - (b.day < a.day ? 1 : 0);
}

/** Notes newest first, grouped by year. Undated notes come last. */
export function buildNoteTimeline(notes: NoteView[]): TimelineYear[] {
  const sorted = [...notes].sort((a, b) => b.noteDate.localeCompare(a.noteDate) || b.createdAt.localeCompare(a.createdAt));
  const years: TimelineYear[] = [];
  sorted.forEach((note, index) => {
    const year = String(dayParts(note.noteDate)?.year ?? 'Undated');
    const gap = monthsBetween(sorted[index + 1]?.noteDate ?? '', note.noteDate);
    const entry = { note, quietMonths: gap >= MIN_QUIET_MONTHS ? gap : 0 };
    const current = years.at(-1);
    if (current?.year === year) current.entries.push(entry);
    else years.push({ year, entries: [entry] });
  });
  return years;
}

export const noteParagraphs = (text: string) => text.trim().split(/\n\s*\n/).map(part => part.trim()).filter(Boolean);

/** Long notes, such as pasted emails, start shortened. */
export const isLongNote = (text: string) => text.trim().length > PREVIEW_CHARS || text.trim().split('\n').length > PREVIEW_LINES;
