import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@project/components/ui/button';
import { Card } from '@project/components/ui/card';
import { RecordProblem } from '../../../../components/RecordProblem';
import { ComplaintEditForm } from '../../../../components/ComplaintEditForm';
import { complaintDetailQuery } from '../../../../lib/queries';

export const Route = createFileRoute('/_app/complaints/$id/edit')({
  head: () => ({ meta: [{ title: 'Edit complaint · SF Vector Activity and Treatment Tracker' }] }),
  loader: ({ context, params }) => context.queryClient.query(complaintDetailQuery(params.id)).catch(() => null),
  component: EditComplaintPage,
});

function EditComplaintPage() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const details = useQuery(complaintDetailQuery(id));
  const backToComplaint = () => navigate({ to: '/complaints/$id', params: { id } });

  if (details.isPending) {
    return (
      <div className="mx-auto max-w-6xl animate-pulse space-y-4">
        <div className="h-9 w-48 rounded bg-muted" />
        <div className="h-80 rounded-2xl bg-muted" />
      </div>
    );
  }
  if (details.isError || !details.data) return <RecordProblem kind="complaint" error={details.error} onRetry={() => void details.refetch()} />;
  if (!details.data.access.canEdit) {
    return (
      <Card className="mx-auto max-w-3xl p-8 text-center">
        <p className="font-semibold">You cannot edit this complaint.</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Only the assigned inspector or a supervisor can edit an active complaint.
        </p>
        <Button className="mt-4 min-h-11" variant="outline" onClick={backToComplaint}>
          Back to complaint
        </Button>
      </Card>
    );
  }

  return (
    <ComplaintEditForm
      complaint={details.data.complaint}
      onCancel={backToComplaint}
      onSaved={async () => {
        await queryClient.invalidateQueries({ queryKey: ['complaints'] });
        await backToComplaint();
      }}
    />
  );
}
