import { Skeleton } from '@project/components/ui/skeleton';
import { Loading } from '@project/components/ui/loading';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { RecordProblem } from '../../../../components/RecordProblem';
import { LogActivityForm } from '../../../../components/LogActivityForm';
import { complaintDetailQuery } from '../../../../lib/queries';
import { locationChoicesQuery } from '../../../../components/LocationChoice';

export const Route = createFileRoute('/_app/complaints/$id/inspect')({
  head: () => ({ meta: [{ title: 'Log activity · SF Vector Activity and Treatment Tracker' }] }),
  loader: async ({ context, params }) => {
    await Promise.all([
      context.queryClient.query(complaintDetailQuery(params.id)).catch(() => null),
      context.queryClient.query(locationChoicesQuery).catch(() => undefined),
    ]);
  },
  component: InspectPage,
});

function InspectPage() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const details = useQuery(complaintDetailQuery(id));
  const backToComplaint = () => navigate({ to: '/complaints/$id', params: { id } });

  if (details.isPending) return <Loading label="Loading the complaint" className="mx-auto max-w-4xl"><Skeleton className="h-8 w-56" /><Skeleton className="h-96" /></Loading>;
  if (details.isError || !details.data) return <RecordProblem kind="complaint" error={details.error} onRetry={() => void details.refetch()} />;

  return <LogActivityForm key={id} complaint={details.data.complaint} backLabel="Back to complaint" onCancel={backToComplaint} onDone={waiting => { if (!waiting) void backToComplaint(); }} />;
}
