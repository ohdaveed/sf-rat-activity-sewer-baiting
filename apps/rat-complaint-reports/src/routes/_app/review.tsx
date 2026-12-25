import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { ActivityReview } from '../../components/ActivityReview';
import { REVIEW_TABS } from '../../lib/review-board';
import { listActivityToReview } from '../../lib/activity-review.functions';
import { listRepeatBasins, listTreatmentFailures } from '../../lib/treatment-failures.functions';
import { getMyAccess } from '../../lib/reports.functions';
import { listLocationChoices } from '../../lib/locations.functions';

const searchSchema = z.object({
  area: z.string().min(1).optional().catch(undefined),
  tab: z.enum(REVIEW_TABS).optional().catch(undefined),
});

export const Route = createFileRoute('/_app/review')({
  validateSearch: search => searchSchema.parse(search),
  head: () => ({ meta: [{ title: 'Review activity · SF Vector Activity and Treatment Tracker' }] }),
  loader: async ({ context }) => {
    const access = await context.queryClient.query({ queryKey: ['supervisors', 'me'], queryFn: () => getMyAccess(), staleTime: 60_000 }).catch(() => null);
    if (!access?.isSupervisor) return;
    await Promise.all([
      context.queryClient.query({ queryKey: ['review', 'activity'], queryFn: () => listActivityToReview() }).catch(() => undefined),
      context.queryClient.query({ queryKey: ['review', 'failures'], queryFn: () => listTreatmentFailures() }).catch(() => undefined),
      context.queryClient.query({ queryKey: ['review', 'repeat-basins'], queryFn: () => listRepeatBasins() }).catch(() => undefined),
      context.queryClient.query({ queryKey: ['locations', 'choices'], queryFn: () => listLocationChoices(), staleTime: 60_000 }).catch(() => undefined),
    ]);
  },
  component: ReviewPage,
});

function ReviewPage() {
  const { area, tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  // The tab is in the address, so a link or the Back button from another page returns to it. Switching tabs doesn't add history.
  return <ActivityReview areaId={area} tab={tab} onTab={next => void navigate({ search: previous => ({ ...previous, tab: next }), replace: true })} />;
}
