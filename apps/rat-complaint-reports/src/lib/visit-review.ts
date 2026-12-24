// Reviewing a Pestec report: who may set which status, the follow-up note, and the warnings review clears.
import { z } from 'zod';

export const REVIEW_NOTE_MAX = 1000;
export const REVIEW_NOTE_REQUIRED = 'Say what still needs doing.';

export const visitReviewSchema = z
  .object({
    visitId: z.string().min(1),
    status: z.enum(['Reviewed', 'Needs follow-up', 'New']),
    note: z.string().trim().max(REVIEW_NOTE_MAX, { error: `Keep it under ${REVIEW_NOTE_MAX} characters.` }).optional(),
  })
  .refine(review => review.status !== 'Needs follow-up' || Boolean(review.note), { path: ['note'], error: REVIEW_NOTE_REQUIRED });

export type VisitReview = z.infer<typeof visitReviewSchema>;

/** Anyone reviews and flags; only a supervisor clears a flag. */
export const canSetReview = (current: string, next: string, isSupervisor: boolean) =>
  isSupervisor || current !== 'Needs follow-up' || next === 'Needs follow-up';

/** The note stays saved when Pestec's edit sets a report back to New, but it is no longer a to-do. */
export const shownReviewNote = (status: string | null | undefined, note: string | null | undefined) =>
  status === 'Needs follow-up' || status === 'Reviewed' ? note ?? '' : '';

export const rowHasMosquitoes = (row: { mosquitoesSeen: string }) => Boolean(row.mosquitoesSeen && row.mosquitoesSeen !== 'None');

/** Mosquitoes on a report nobody has marked Reviewed. */
export const mosquitoesToReview = (visits: ReadonlyArray<{ reviewStatus: string; locations: ReadonlyArray<{ mosquitoesSeen: string }> }>) =>
  visits.some(visit => visit.reviewStatus !== 'Reviewed' && visit.locations.some(rowHasMosquitoes));
