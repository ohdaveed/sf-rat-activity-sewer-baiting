import type { NoteView } from './reports.types';

export type TimelineYear = { year: string; notes: NoteView[] };

/** The longest field note the server takes. The note box checks it too, so a note saved offline can always sync. */
export const MAX_NOTE_LENGTH = 20_000;

const PREVIEW_CHARS = 280;
const PREVIEW_LINES = 4;

/** Notes newest first, grouped by year. Undated notes come last. */
export function buildNoteTimeline(notes: NoteView[]): TimelineYear[] {
  const sorted = [...notes].sort((a, b) => b.noteDate.localeCompare(a.noteDate) || b.createdAt.localeCompare(a.createdAt));
  const years: TimelineYear[] = [];
  sorted.forEach(note => {
    const year = /^\d{4}/.exec(note.noteDate)?.[0] ?? 'Undated';
    const current = years.at(-1);
    if (current?.year === year) current.notes.push(note);
    else years.push({ year, notes: [note] });
  });
  return years;
}

/** The newest note as one short line, for a folded notes section. */
export function latestNoteLine(notes: NoteView[]): string {
  const latest = buildNoteTimeline(notes)[0]?.notes[0];
  if (!latest) return '';
  const text = latest.note.trim().replace(/\s+/g, ' ');
  return latest.noteDate ? `${monthDayShort(latest.noteDate)}: ${text}` : text;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthDayShort = (day: string) => {
  const match = /^\d{4}-(\d{2})-(\d{2})/.exec(day);
  return match ? `${MONTHS[Number(match[1]) - 1]} ${Number(match[2])}` : day;
};

export const noteParagraphs = (text: string) => text.trim().split(/\n\s*\n/).map(part => part.trim()).filter(Boolean);

/** Long notes, such as pasted emails, start shortened. */
export const isLongNote = (text: string) => text.trim().length > PREVIEW_CHARS || text.trim().split('\n').length > PREVIEW_LINES;
