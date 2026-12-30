import { createFileRoute, useRouter, type ErrorComponentProps } from '@tanstack/react-router';
import { queryOptions, useSuspenseQuery } from '@tanstack/react-query';
import { REQUESTS, useGoBack } from '../../../components/BackLink';
import { NeedsSignal } from '../../../components/NeedsSignal';
import { RecordProblem } from '../../../components/RecordProblem';
import { isMissingRecord } from '../../../lib/missing-record';
import { isOfflineOrNetworkError } from '../../../lib/offline-queue';
import { getBaitingRequestDetail } from '../../../lib/baiting.functions';
import { BaitingRequestDetailLoading, BaitingRequestDetailView } from '../../../components/BaitingRequestDetail';

const baitingDetailQuery = (id: string) =>
  queryOptions({
    queryKey: ['baiting', 'detail', id],
    queryFn: () => getBaitingRequestDetail({ data: { id } }),
    staleTime: 30_000,
    retry: (count, error) => !isMissingRecord(error) && count < 2,
  });

export const Route = createFileRoute('/_app/baiting-requests/$id')({
  head: () => ({ meta: [{ title: 'Baiting request · SF Vector Activity and Treatment Tracker' }] }),
  loader: ({ context, params }) => context.queryClient.query(baitingDetailQuery(params.id)),
  pendingComponent: BaitingRequestDetailLoading,
  errorComponent: BaitingRequestProblem,
  component: BaitingRequestDetailPage,
});

function BaitingRequestDetailPage() {
  const { id } = Route.useParams();
  const { goBack } = useGoBack(`/baiting-requests/${id}`, REQUESTS);
  const { data } = useSuspenseQuery(baitingDetailQuery(id));
  // A new request gets a new view. Otherwise the Edit form of one request stays open, with its answers, on the next one.
  return <BaitingRequestDetailView key={id} detail={data} onDeleted={goBack} />;
}

function BaitingRequestProblem({ error }: ErrorComponentProps) {
  const router = useRouter();
  if (isOfflineOrNetworkError(error)) return <NeedsSignal />;
  return <RecordProblem kind="request" error={error} onRetry={() => void router.invalidate()} />;
}
