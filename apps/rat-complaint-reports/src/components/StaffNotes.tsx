import { useQuery } from '@tanstack/react-query';
import { ChevronDown, Lock } from 'lucide-react';
import { listNotesForComplaints } from '../lib/source-request.functions';
import { NoteTimeline } from './NoteTimeline';

const MAX_COMPLAINTS = 20;

/** Notes on the complaints linked to a source, so a supervisor can read them before writing to Pestec. */
export function StaffNotes({ complaintIds }: { complaintIds: string[] }) {
  const ids = [...new Set(complaintIds)].sort().slice(0, MAX_COMPLAINTS);
  const notes = useQuery({ queryKey: ['complaints', 'staffNotes', ids], queryFn: () => listNotesForComplaints({ data: { complaintIds: ids } }), enabled: ids.length > 0, staleTime: 60_000 });
  if (!ids.length) return null;
  const found = (notes.data ?? []).filter(complaint => complaint.notes.length > 0);
  if (notes.isSuccess && !found.length) return null;
  return (
    <details className="group rounded-lg border bg-muted/40">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <Lock className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="flex-1">Staff only, not sent to Pestec</span>
        <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="space-y-5 border-t p-3">
        {notes.isPending && <p className="text-sm text-muted-foreground">Loading notes…</p>}
        {notes.isError && <p role="alert" className="text-sm text-destructive">Could not load the complaint notes.</p>}
        {found.map(complaint => (
          <section key={complaint.id} aria-label={`Notes on complaint ${complaint.complaintId}`}>
            <h3 className="mb-2 text-sm font-semibold">Complaint {complaint.complaintId}</h3>
            <NoteTimeline notes={complaint.notes} />
          </section>
        ))}
      </div>
    </details>
  );
}
