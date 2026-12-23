import { createFileRoute } from '@tanstack/react-router';
import { LocationDetail } from '../../../components/LocationDetail';

export const Route = createFileRoute('/_app/locations/$id')({
  head: () => ({ meta: [{ title: 'Location · SF Vector Activity and Treatment Tracker' }] }),
  component: LocationPage,
});

function LocationPage() {
  const { id } = Route.useParams();
  return <LocationDetail key={id} id={id} />;
}
