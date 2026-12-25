import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { LocationsList } from '../../../components/LocationsList';
import { KIND_FILTERS } from '../../../lib/locations-list';
import { listLocations } from '../../../lib/locations.functions';
import { getMyAccess } from '../../../lib/reports.functions';

// Filters live in the page address, so Back from a location and a reload bring them back.
const searchSchema = z.object({
  q: z.string().max(100).optional().catch(undefined),
  kind: z.enum(KIND_FILTERS).optional().catch(undefined),
  review: z.literal(true).optional().catch(undefined),
  open: z.literal(true).optional().catch(undefined),
});

export const Route = createFileRoute('/_app/locations/')({
  validateSearch: search => searchSchema.parse(search),
  head: () => ({ meta: [{ title: 'Locations · SF Vector Activity and Treatment Tracker' }] }),
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.query({ queryKey: ['locations', 'list'], queryFn: () => listLocations() }).catch(() => undefined),
      context.queryClient.query({ queryKey: ['supervisors', 'me'], queryFn: () => getMyAccess(), staleTime: 60_000 }).catch(() => undefined),
    ]);
  },
  component: LocationsPage,
});

function LocationsPage() {
  const { q, kind, review, open } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <LocationsList
      query={q ?? ''}
      onQueryChange={next => void navigate({ search: previous => ({ ...previous, q: next }), replace: true, resetScroll: false })}
      filters={{ kind, toReview: review, openComplaints: open }}
      onFiltersChange={next => void navigate({
        search: previous => ({ ...previous, kind: next.kind, review: next.toReview || undefined, open: next.openComplaints || undefined }),
        replace: true, resetScroll: false,
      })}
    />
  );
}
