import type { NoteView } from './reports.types';

export type TimelineYear = { year: string; notes: NoteView[] };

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

export const noteParagraphs = (text: string) => text.trim().split(/\n\s*\n/).map(part => part.trim()).filter(Boolean);

/** Long notes, such as pasted emails, start shortened. */
export const isLongNote = (text: string) => text.trim().length > PREVIEW_CHARS || text.trim().split('\n').length > PREVIEW_LINES;
