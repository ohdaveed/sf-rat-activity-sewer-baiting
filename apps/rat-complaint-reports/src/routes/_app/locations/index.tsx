import { createFileRoute } from '@tanstack/react-router';
import { LocationsList } from '../../../components/LocationsList';

export const Route = createFileRoute('/_app/locations/')({
  head: () => ({ meta: [{ title: 'Locations · Rat Complaint Reports' }] }),
  component: LocationsList,
});
