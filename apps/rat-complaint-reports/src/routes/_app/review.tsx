import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { ActivityReview } from '../../components/ActivityReview';

const searchSchema = z.object({ area: z.string().min(1).optional().catch(undefined) });

export const Route = createFileRoute('/_app/review')({
  validateSearch: search => searchSchema.parse(search),
  head: () => ({ meta: [{ title: 'Review activity · Rat Complaint Reports' }] }),
  component: ReviewPage,
});

function ReviewPage() {
  const { area } = Route.useSearch();
  return <ActivityReview areaId={area} />;
}
