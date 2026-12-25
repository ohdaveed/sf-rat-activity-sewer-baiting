import { createFileRoute } from '@tanstack/react-router';
import { LocationDetail } from '../../../components/LocationDetail';
import { getLocation } from '../../../lib/locations.functions';
import { isMissingRecord } from '../../../lib/missing-record';

export const Route = createFileRoute('/_app/locations/$id')({
  head: () => ({ meta: [{ title: 'Location · SF Vector Activity and Treatment Tracker' }] }),
  loader: ({ context, params }) => context.queryClient.query({
    queryKey: ['locations', 'detail', params.id],
    queryFn: () => getLocation({ data: { id: params.id } }),
    retry: (count, error) => !isMissingRecord(error) && count < 2,
  }).catch(() => undefined),
  component: LocationPage,
});

function LocationPage() {
  const { id } = Route.useParams();
  return <LocationDetail key={id} id={id} />;
}
