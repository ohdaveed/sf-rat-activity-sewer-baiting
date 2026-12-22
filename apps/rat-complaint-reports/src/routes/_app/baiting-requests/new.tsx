import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { z } from 'zod';
import { BaitingRequestForm } from '../../../components/BaitingRequestForm';

const searchSchema = z.object({
  complaintId: z.string().optional().catch(undefined),
  location: z.string().optional().catch(undefined),
  crossStreet: z.string().optional().catch(undefined),
  zipCode: z.string().optional().catch(undefined),
});

export const Route = createFileRoute('/_app/baiting-requests/new')({
  validateSearch: search => searchSchema.parse(search),
  head: () => ({ meta: [{ title: 'New baiting request · Rat Complaint Reports' }] }),
  component: NewBaitingRequestPage,
});

function NewBaitingRequestPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  return (
    <BaitingRequestForm
      prefill={{
        complaintId: search.complaintId,
        location: search.location,
        crossStreet: search.crossStreet,
        zipCode: search.zipCode,
      }}
      onCancel={() => navigate({ to: '/baiting-requests' })}
      onSaved={id => navigate({ to: '/baiting-requests/$id', params: { id } })}
    />
  );
}
