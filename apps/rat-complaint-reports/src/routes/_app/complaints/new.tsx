import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { COMPLAINTS, useGoBack } from '../../../components/BackLink';
import { ComplaintIntake } from '../../../components/ComplaintIntake';
import { listTechnicians } from '../../../lib/reports.functions';

export const Route = createFileRoute('/_app/complaints/new')({
  head: () => ({ meta: [{ title: 'New complaint · SF Vector Activity and Treatment Tracker' }] }),
  loader: async ({ context }) => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());
    await context.queryClient.query({ queryKey: ['staff', 'technicians'], queryFn: () => listTechnicians() }).catch(() => undefined);
    return { today };
  },
  component: NewComplaintPage,
});

function NewComplaintPage() {
  const { today } = Route.useLoaderData();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { goBack } = useGoBack('/complaints/new', COMPLAINTS);
  return (
    <ComplaintIntake
      initialDate={today}
      onBack={goBack}
      onCreated={async complaint => {
        await queryClient.invalidateQueries({ queryKey: ['complaints'] });
        await navigate({ to: '/complaints/$id', params: { id: complaint.id } });
      }}
      onComplaintsCreated={async count => {
        await queryClient.invalidateQueries({ queryKey: ['complaints'] });
        if (count > 0) {
          toast.success(`${count} complaint${count === 1 ? '' : 's'} imported and available in your queue.`);
        }
      }}
    />
  );
}
