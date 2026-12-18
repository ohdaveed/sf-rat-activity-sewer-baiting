import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { ComplaintIntake } from '../../../components/ComplaintIntake';

export const Route = createFileRoute('/_app/complaints/new')({
  head: () => ({ meta: [{ title: 'New complaint · Rat Complaint Reports' }] }),
  component: NewComplaintPage,
});

function NewComplaintPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  return (
    <ComplaintIntake
      onBack={() => navigate({ to: '/' })}
      onCreated={async complaint => {
        await queryClient.invalidateQueries({ queryKey: ['complaints'] });
        await navigate({ to: '/complaints/$id', params: { id: complaint.id } });
      }}
    />
  );
}
