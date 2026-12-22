import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Button } from '@project/components/ui/button';
import { InspectionForm } from '../../../../components/InspectionForm';
import { complaintDetailQuery } from '../../../../lib/queries';

const inspectSearchSchema = z.object({
  areaId: z.string().min(1).optional().catch(undefined),
});

export const Route = createFileRoute('/_app/complaints/$id/inspect')({
  validateSearch: search => inspectSearchSchema.parse(search),
  head: () => ({ meta: [{ title: 'Record inspection · Rat Complaint Reports' }] }),
  loader: ({ context, params }) => context.queryClient.query(complaintDetailQuery(params.id)).catch(() => null),
  component: InspectPage,
});

function InspectPage() {
  const { id } = Route.useParams();
  const { areaId } = Route.useSearch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const details = useQuery(complaintDetailQuery(id));
  const backToComplaint = () => navigate({ to: '/complaints/$id', params: { id } });

  if (details.isPending) return <div className="mx-auto max-w-4xl animate-pulse space-y-4"><div className="h-8 w-56 rounded bg-muted" /><div className="h-96 rounded-2xl bg-muted" /></div>;
  if (details.isError || !details.data) return <div className="mx-auto max-w-3xl rounded-2xl border bg-card p-8 text-center"><p className="font-semibold">Could not load this complaint.</p><Button className="mt-4" variant="outline" onClick={() => navigate({ to: '/' })}>Back to reports</Button></div>;

  const prefillArea = areaId
    ? details.data.activityAreas.find(area => area.id === areaId)
    : undefined;

  return (
    <InspectionForm
      key={prefillArea ? `area:${prefillArea.id}` : `complaint:${id}`}
      complaint={details.data.complaint}
      prefillArea={prefillArea}
      onCancel={backToComplaint}
      onCreated={async () => {
        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
          await queryClient.invalidateQueries({ queryKey: ['complaints'] });
        }
        await backToComplaint();
      }}
    />
  );
}
