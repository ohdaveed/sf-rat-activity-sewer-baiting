import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { ActivityReview } from '../../components/ActivityReview';
import { REVIEW_TABS } from '../../lib/review-board';

const searchSchema = z.object({
  area: z.string().min(1).optional().catch(undefined),
  tab: z.enum(REVIEW_TABS).optional().catch(undefined),
});

export const Route = createFileRoute('/_app/review')({
  validateSearch: search => searchSchema.parse(search),
  head: () => ({ meta: [{ title: 'Review activity · SF Vector Activity and Treatment Tracker' }] }),
  component: ReviewPage,
});

function ReviewPage() {
  const { area, tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  // The tab is in the address, so a link or the Back button from another page returns to it. Switching tabs doesn't add history.
  return <ActivityReview areaId={area} tab={tab} onTab={next => void navigate({ search: previous => ({ ...previous, tab: next }), replace: true })} />;
}
