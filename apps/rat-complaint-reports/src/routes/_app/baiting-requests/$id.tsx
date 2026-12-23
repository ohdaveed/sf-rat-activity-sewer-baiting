import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { queryOptions, useSuspenseQuery } from '@tanstack/react-query';
import { getBaitingRequestDetail } from '../../../lib/baiting.functions';
import { BaitingRequestDetailLoading, BaitingRequestDetailView } from '../../../components/BaitingRequestDetail';

const baitingDetailQuery = (id: string) =>
  queryOptions({
    queryKey: ['baiting', 'detail', id],
    queryFn: () => getBaitingRequestDetail({ data: { id } }),
    retry: (count, error) => !error.message.includes('No such baiting request') && count < 2,
  });

export const Route = createFileRoute('/_app/baiting-requests/$id')({
  head: () => ({ meta: [{ title: 'Baiting request · SF Vector Activity and Treatment Tracker' }] }),
  loader: ({ context, params }) => context.queryClient.query(baitingDetailQuery(params.id)),
  pendingComponent: BaitingRequestDetailLoading,
  component: BaitingRequestDetailPage,
});

function BaitingRequestDetailPage() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const { data } = useSuspenseQuery(baitingDetailQuery(id));
  return <BaitingRequestDetailView detail={data} onDeleted={() => navigate({ to: '/baiting-requests' })} />;
}
