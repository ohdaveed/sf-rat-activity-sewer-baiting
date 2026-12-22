import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { ComplaintDetail } from '../../../../components/ComplaintDetail';
import { complaintDetailQuery } from '../../../../lib/queries';

export const Route = createFileRoute('/_app/complaints/$id/')({
  head: () => ({ meta: [{ title: 'Complaint · Rat Complaint Reports' }] }),
  // A missing complaint is shown by the page itself, with a way back.
  loader: ({ context, params }) => context.queryClient.query(complaintDetailQuery(params.id)).catch(() => null),
  component: ComplaintPage,
});

function ComplaintPage() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  return (
    <ComplaintDetail
      id={id}
      onBack={() => navigate({ to: '/' })}
      onEdit={() => navigate({ to: '/complaints/$id/edit', params: { id } })}
      onInspect={() => navigate({ to: '/complaints/$id/inspect', params: { id } })}
      onRequestBaitingForArea={areaId => navigate({ to: '/complaints/$id/inspect', params: { id }, search: { areaId } })}
      onArchived={() => navigate({ to: '/' })}
    />
  );
}
