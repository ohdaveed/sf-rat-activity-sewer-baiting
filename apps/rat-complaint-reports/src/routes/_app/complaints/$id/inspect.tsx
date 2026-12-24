import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { RecordProblem } from '../../../../components/RecordProblem';
import { LogActivityForm } from '../../../../components/LogActivityForm';
import { complaintDetailQuery } from '../../../../lib/queries';

export const Route = createFileRoute('/_app/complaints/$id/inspect')({
  head: () => ({ meta: [{ title: 'Log activity · SF Vector Activity and Treatment Tracker' }] }),
  loader: ({ context, params }) => context.queryClient.query(complaintDetailQuery(params.id)).catch(() => null),
  component: InspectPage,
});

function InspectPage() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const details = useQuery(complaintDetailQuery(id));
  const backToComplaint = () => navigate({ to: '/complaints/$id', params: { id } });

  if (details.isPending) return <div className="mx-auto max-w-4xl animate-pulse space-y-4"><div className="h-8 w-56 rounded bg-muted" /><div className="h-96 rounded-2xl bg-muted" /></div>;
  if (details.isError || !details.data) return <RecordProblem kind="complaint" error={details.error} onRetry={() => void details.refetch()} />;

  return <LogActivityForm key={id} complaint={details.data.complaint} backLabel="Back to complaint" onCancel={backToComplaint} onDone={waiting => { if (!waiting) void backToComplaint(); }} />;
}
