import { ZiteError } from 'zitejs/start';
import { zite } from './db.server';
import { isSupervisor } from './access.server';
import { canSetReview, type VisitReview } from './visit-review';

export async function saveVisitReview({ visitId, status, note }: VisitReview, user: { id: string; email: string }) {
  const supervisor = await isSupervisor(user.email);
  // Read the status saved now, just before writing: the page asking may have been loaded before the report was flagged.
  const visit = await zite.pestecTreatmentVisits.findOne({ id: visitId });
  if (!visit) throw new ZiteError('NOT_FOUND', 'No such treatment visit');
  if (!canSetReview(visit.reviewStatus || 'New', status, supervisor)) throw new ZiteError('FORBIDDEN', 'Only a supervisor can clear a follow-up.');
  await zite.pestecTreatmentVisits.update({
    id: visit.id,
    record: status === 'New'
      ? { reviewStatus: 'New', reviewedBy: null, reviewedAt: null, reviewNote: null }
      : { reviewStatus: status, reviewedBy: [user.id], reviewedAt: new Date().toISOString(), ...(status === 'Needs follow-up' ? { reviewNote: note } : {}) },
  });
}
