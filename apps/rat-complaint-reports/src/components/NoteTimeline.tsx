import { useId, useRef, useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { Textarea } from '@project/components/ui/textarea';
import { buildNoteTimeline, isLongNote, noteParagraphs } from '../lib/note-timeline';
import type { NoteView } from '../lib/reports.types';

const monthDay = (value: string) => {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  return year && month && day ? new Date(year, month - 1, day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'No date';
};

/** "Add note" button that opens the note box. An unsaved draft keeps the box open. */
export function NoteComposer({ count, value, onChange, onSave, saving, disabled, saveLabel }: {
  count: number;
  value: string;
  onChange: (value: string) => void;
  /** Resolves to true once the note is saved, here or on this device. */
  onSave: () => Promise<boolean>;
  saving: boolean;
  disabled: boolean;
  saveLabel: string;
}) {
  const [open, setOpen] = useState(() => Boolean(value.trim()));
  // Put focus back on the button after the box closes, but not when the section first opens.
  const wasOpen = useRef(false);
  const close = () => { wasOpen.current = true; setOpen(false); };
  if (!open) {
    return (
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{count === 1 ? '1 note' : `${count} notes`}</p>
        <Button type="button" variant="outline" className="h-11 sm:h-9" disabled={disabled} autoFocus={wasOpen.current} onClick={() => setOpen(true)}>
          <Plus className="mr-2 h-4 w-4" aria-hidden="true" />Add note
        </Button>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <Textarea autoFocus aria-label="New field note" value={value} onChange={event => onChange(event.target.value)} rows={3} disabled={disabled || saving} className="text-base sm:text-sm" placeholder="Add an internal field note. Do not enter complainant contact details." />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" className="h-11 sm:h-9" disabled={saving} onClick={() => { onChange(''); close(); }}>Cancel</Button>
        <Button type="button" className="h-11 sm:h-9" disabled={disabled || saving || !value.trim()} onClick={() => void onSave().then(saved => { if (saved) close(); })}>
          {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
          {saving ? 'Saving...' : saveLabel}
        </Button>
      </div>
    </div>
  );
}

/** Saved notes, newest first, under year headings. Long gaps between notes are pointed out. */
export function NoteTimeline({ notes }: { notes: NoteView[] }) {
  return (
    <div className="space-y-6">
      {buildNoteTimeline(notes).map(({ year, entries }) => (
        <section key={year} aria-label={`Notes, ${year}`}>
          <h3 className="mb-3 text-sm font-semibold text-muted-foreground">{year}</h3>
          <ol className="ml-1 border-l border-border">
            {entries.map(({ note, quietMonths }) => (
              <li key={note.id} className="pb-6 last:pb-0">
                <div className="relative grid gap-1 pl-5 sm:grid-cols-[4rem_minmax(0,1fr)] sm:gap-4">
                  <span className="absolute -left-[5px] top-[7px] h-[9px] w-[9px] rounded-full bg-primary ring-4 ring-card" aria-hidden="true" />
                  <time dateTime={note.noteDate || undefined} className="text-sm font-semibold leading-6">{monthDay(note.noteDate)}</time>
                  <NoteBody note={note} />
                </div>
                {quietMonths > 0 && <p className="mt-6 pl-5 text-xs text-muted-foreground"><span className="rounded-full bg-muted px-2.5 py-1">{quietMonths} months with no notes</span></p>}
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}

function NoteBody({ note }: { note: NoteView }) {
  const [expanded, setExpanded] = useState(false);
  const bodyId = useId();
  const long = isLongNote(note.note);
  return (
    <div className="min-w-0 max-w-prose">
      {note.noteType && note.noteType !== 'Field Note' && <Badge variant="secondary" className="mb-1 shadow-none">{note.noteType}</Badge>}
      <div id={bodyId} className="break-words text-sm leading-6">
        {long && !expanded
          ? <p className="line-clamp-3">{note.note}</p>
          : <div className="space-y-2">{noteParagraphs(note.note).map((paragraph, index) => <p key={index} className="whitespace-pre-line">{paragraph}</p>)}</div>}
      </div>
      {long && (
        <button type="button" aria-expanded={expanded} aria-controls={bodyId} onClick={() => setExpanded(!expanded)} className="-mb-2 inline-flex min-h-11 items-center rounded text-sm font-medium text-link underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-8">
          {expanded ? 'Show less' : 'Show more'}<span className="sr-only"> of the {monthDay(note.noteDate)} note</span>
        </button>
      )}
    </div>
  );
}
