import { createFileRoute } from '@tanstack/react-router';
import { LocationsList } from '../../../components/LocationsList';

export const Route = createFileRoute('/_app/locations/')({
  head: () => ({ meta: [{ title: 'Locations · SF Vector Activity and Treatment Tracker' }] }),
  component: LocationsList,
});
