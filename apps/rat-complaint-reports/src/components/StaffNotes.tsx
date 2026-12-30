import { useQuery } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { listNotesForComplaints } from '../lib/source-request.functions';
import { NoteTimeline } from './NoteTimeline';
import { Disclosure } from '@project/components/ui/disclosure';

const MAX_COMPLAINTS = 20;

/** Notes on the complaints linked to a source, so a supervisor can read them before writing to Pestec. */
export function StaffNotes({ complaintIds }: { complaintIds: string[] }) {
  const ids = [...new Set(complaintIds)].sort().slice(0, MAX_COMPLAINTS);
  const notes = useQuery({ queryKey: ['complaints', 'staffNotes', ids], queryFn: () => listNotesForComplaints({ data: { complaintIds: ids } }), enabled: ids.length > 0, staleTime: 60_000 });
  if (!ids.length) return null;
  const found = (notes.data ?? []).filter(complaint => complaint.notes.length > 0);
  if (notes.isSuccess && !found.length) return null;
  return (
    <Disclosure icon={<Lock />} label="Staff only, not sent to Pestec" className="bg-muted/40" bodyClassName="space-y-5">
        {notes.isPending && <p className="text-sm text-muted-foreground">Loading notes…</p>}
        {notes.isError && <p role="alert" className="text-sm text-destructive">Could not load the complaint notes.</p>}
        {found.map(complaint => (
          <section key={complaint.id} aria-label={`Notes on complaint ${complaint.complaintId}`}>
            <h3 className="mb-2 font-label text-label-lg font-semibold">Complaint {complaint.complaintId}</h3>
            <NoteTimeline notes={complaint.notes} />
          </section>
        ))}
    </Disclosure>
  );
}
