import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { LocationsList } from '../../../components/LocationsList';

const searchSchema = z.object({ q: z.string().max(100).optional().catch(undefined) });

export const Route = createFileRoute('/_app/locations/')({
  validateSearch: search => searchSchema.parse(search),
  head: () => ({ meta: [{ title: 'Locations · SF Vector Activity and Treatment Tracker' }] }),
  component: LocationsPage,
});

function LocationsPage() {
  const { q } = Route.useSearch();
  const navigate = Route.useNavigate();
  return <LocationsList query={q ?? ''} onQueryChange={next => void navigate({ search: { q: next }, replace: true, resetScroll: false })} />;
}
