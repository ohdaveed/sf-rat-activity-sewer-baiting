import { useId, useRef, useState } from 'react';
import { FieldError } from '@project/components/ui/text-field';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@project/components/ui/alert-dialog';
import { Button } from '@project/components/ui/button';
import { Textarea } from '@project/components/ui/textarea';
import { Check, Flag } from 'lucide-react';
import { markPestecVisitReviewed } from '../lib/pestec-staff.functions';
import { canSetReview, REVIEW_NOTE_MAX, REVIEW_NOTE_REQUIRED, type VisitReview } from '../lib/visit-review';
import { RichTooltip } from './RichTooltip';

/** The follow-up note, shown wherever a report's review status is. DPH screens only. */
export function ReviewNote({ status, note }: { status: string; note: string }) {
  if (!note) return null;
  return (
    <p className="whitespace-pre-wrap rounded-lg bg-muted/60 px-3 py-2.5 text-sm [overflow-wrap:anywhere]">
      <span className="font-medium">{status === 'Needs follow-up' ? 'Still to do: ' : 'Follow-up note: '}</span>{note}
    </p>
  );
}

/** The review buttons for one Pestec report. The server checks again who may clear a flag. */
export function VisitReviewActions({ visitId, status, note, isSupervisor, subject, className = '' }: {
  visitId: string; status: string; note: string; isSupervisor: boolean;
  /** Which report, for the dialog's title. */
  subject: string;
  /** Added to each button. */
  className?: string;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const flagged = status === 'Needs follow-up';
  const reviewed = status === 'Reviewed';

  // Every screen that shows a review status or counts unreviewed reports.
  const refresh = () => Promise.all(['complaints', 'baiting', 'pestecTreatmentVisits'].map(name => queryClient.invalidateQueries({ queryKey: [name] })));
  const review = useMutation({
    mutationFn: (input: Omit<VisitReview, 'visitId'>) => markPestecVisitReviewed({ data: { visitId, ...input } }),
    onSuccess: async (_, input) => {
      await refresh();
      setOpen(false);
      toast.success(input.status === 'Needs follow-up' ? 'Saved for follow-up' : input.status === 'Reviewed' ? 'Marked reviewed' : 'Marked unreviewed');
    },
    // A refusal usually means someone else changed the report, so show what it says now.
    onError: async (error, input) => {
      if (input.status === 'Needs follow-up') setProblem(error.message);
      else toast.error(error.message);
      await refresh();
    },
  });
  const saving = review.isPending && review.variables?.status === 'Needs follow-up';
  const marking = review.isPending && !saving;

  const save = () => {
    if (draft.trim()) {
      setProblem('');
      review.mutate({ status: 'Needs follow-up', note: draft.trim() });
    } else {
      setProblem(REVIEW_NOTE_REQUIRED);
      field.current?.focus();
    }
  };

  return (
    <>
      {canSetReview(status, reviewed ? 'New' : 'Reviewed', isSupervisor) && (
        <Button variant={reviewed ? 'ghost' : 'outline'} size="sm" className={`h-11 ${className}`} disabled={review.isPending} onClick={() => review.mutate({ status: reviewed ? 'New' : 'Reviewed' })}>
          <Check className="mr-1.5 h-4 w-4" />{marking ? 'Saving…' : reviewed ? 'Mark unreviewed' : 'Mark reviewed'}
        </Button>
      )}
      <span className="inline-flex items-center gap-1">
        <AlertDialog open={open} onOpenChange={next => {
          if (review.isPending) return;
          if (next) { setDraft(flagged ? note : ''); setProblem(''); }
          setOpen(next);
        }}>
          <AlertDialogTrigger asChild>
            <Button variant="outline" size="sm" className={`h-11 ${className}`}><Flag className="mr-1.5 h-4 w-4" />{flagged ? 'Change note' : 'Needs follow-up'}</Button>
          </AlertDialogTrigger>
          <AlertDialogContent onOpenAutoFocus={event => { event.preventDefault(); field.current?.focus(); }}>
            <AlertDialogHeader>
              <AlertDialogTitle>{flagged ? 'Change the follow-up note' : 'Flag for follow-up'}: {subject}</AlertDialogTitle>
              <AlertDialogDescription>The report stays on To review until a supervisor marks it reviewed. Only DPH staff see this note.</AlertDialogDescription>
            </AlertDialogHeader>
            <div className="space-y-1.5">
              <label htmlFor={id} className="text-sm font-semibold">What still needs doing?</label>
              <Textarea
                id={id} ref={field} value={draft} maxLength={REVIEW_NOTE_MAX} required rows={4}
                aria-invalid={Boolean(problem)} aria-describedby={problem ? `${id}-problem` : undefined}
                onChange={event => { setDraft(event.target.value); setProblem(''); }}
              />
              {problem && <FieldError id={`${id}-problem`}>{problem}</FieldError>}
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={saving}>Cancel</AlertDialogCancel>
              <Button className="h-11" disabled={review.isPending} onClick={save}>{saving ? 'Saving…' : 'Save'}</Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <RichTooltip title="Follow-up flag" description="Keeps this report on To review until a supervisor marks it reviewed. Only DPH staff can see your follow-up note." label="About Needs follow-up" />
      </span>
    </>
  );
}
