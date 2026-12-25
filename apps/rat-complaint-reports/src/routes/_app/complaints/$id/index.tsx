import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { ComplaintDetail } from '../../../../components/ComplaintDetail';
import { COMPLAINTS, useGoBack } from '../../../../components/BackLink';
import { complaintDetailQuery } from '../../../../lib/queries';
import { listTechnicians } from '../../../../lib/reports.functions';

export const Route = createFileRoute('/_app/complaints/$id/')({
  head: () => ({ meta: [{ title: 'Complaint · SF Vector Activity and Treatment Tracker' }] }),
  // A missing complaint is shown by the page itself, with a way back.
  loader: async ({ context, params }) => {
    await Promise.all([
      context.queryClient.query(complaintDetailQuery(params.id)).catch(() => null),
      context.queryClient.query({ queryKey: ['staff', 'technicians'], queryFn: () => listTechnicians() }).catch(() => undefined),
    ]);
  },
  component: ComplaintPage,
});

function ComplaintPage() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const { goBack } = useGoBack(`/complaints/${id}`, COMPLAINTS);
  return (
    <ComplaintDetail
      id={id}
      onEdit={() => navigate({ to: '/complaints/$id/edit', params: { id } })}
      onInspect={() => navigate({ to: '/complaints/$id/inspect', params: { id } })}
      onArchived={goBack}
    />
  );
}
