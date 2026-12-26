import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { ActivityReview } from '../../components/ActivityReview';
import { REVIEW_TABS } from '../../lib/review-board';
import { listActivityToReview } from '../../lib/activity-review.functions';
import { listRepeatBasins, listTreatmentFailures } from '../../lib/treatment-failures.functions';
import { getMyAccess } from '../../lib/reports.functions';
import { listLocationChoices } from '../../lib/locations.functions';
import { getActivityMapData } from '../../lib/activity-map.functions';

const searchSchema = z.object({
  area: z.string().min(1).optional().catch(undefined),
  tab: z.enum(REVIEW_TABS).optional().catch(undefined),
});

export const Route = createFileRoute('/_app/review')({
  validateSearch: search => searchSchema.parse(search),
  head: () => ({ meta: [{ title: 'Review activity · SF Vector Activity and Treatment Tracker' }] }),
  loaderDeps: ({ search }) => ({ area: search.area }),
  loader: async ({ context, deps }) => {
    const access = await context.queryClient.query({ queryKey: ['supervisors', 'me'], queryFn: () => getMyAccess(), staleTime: 60_000 }).catch(() => null);
    if (!access?.isSupervisor) return;
    const review = context.queryClient.query({ queryKey: ['review', 'activity'], queryFn: () => listActivityToReview() }).catch(() => null);
    await Promise.all([
      review,
      context.queryClient.query({ queryKey: ['review', 'failures'], queryFn: () => listTreatmentFailures() }).catch(() => undefined),
      context.queryClient.query({ queryKey: ['review', 'repeat-basins'], queryFn: () => listRepeatBasins() }).catch(() => undefined),
      context.queryClient.query({ queryKey: ['locations', 'choices'], queryFn: () => listLocationChoices(), staleTime: 60_000 }).catch(() => undefined),
    ]);
    const board = await review;
    const opensBatch = Boolean(deps.area && board?.locations.some(location =>
      !location.unsentRequest && location.newSpots.some(spot => spot.id === deps.area),
    ));
    if (opensBatch) {
      // The draft can still be sent if nearby activity doesn't load, so don't hold the whole page for this optional read.
      void context.queryClient.query({
        queryKey: ['activityMap', 'data'],
        queryFn: () => getActivityMapData(),
        staleTime: 60_000,
      }).catch(() => undefined);
    }
  },
  component: ReviewPage,
});

function ReviewPage() {
  const { area, tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  // The tab is in the address, so a link or the Back button from another page returns to it. Switching tabs doesn't add history.
  return <ActivityReview areaId={area} tab={tab} onTab={next => void navigate({ search: previous => ({ ...previous, tab: next }), replace: true })} />;
}
