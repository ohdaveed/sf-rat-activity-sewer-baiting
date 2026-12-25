import { createFileRoute } from '@tanstack/react-router';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { Skeleton } from '@project/components/ui/skeleton';
import { getCsvImportContext } from '../../../lib/complaints-csv.functions';
import { ComplaintsCsvImportView } from '../../../components/ComplaintsCsvImport';

const csvImportContextQuery = queryOptions({
  queryKey: ['complaints', 'csv-import-context'],
  queryFn: () => getCsvImportContext(),
  staleTime: 30_000,
});

export const Route = createFileRoute('/_app/complaints/import')({
  head: () => ({
    meta: [
      { title: 'Import Complaints (CSV / Excel) · SF Vector Activity and Treatment Tracker' },
      { name: 'description', content: 'Batch-import existing complaints from CSV or Excel without complainant PII' },
    ],
  }),
  loader: ({ context }) => context.queryClient.query(csvImportContextQuery),
  pendingComponent: () => (
    <div className="space-y-4">
      <Skeleton className="h-10 w-64" />
      <Skeleton className="h-24 w-full rounded-xl" />
      <Skeleton className="h-72 w-full rounded-2xl" />
    </div>
  ),
  component: ComplaintsImportPage,
});

function ComplaintsImportPage() {
  const { data } = useQuery(csvImportContextQuery);
  if (!data) return null;
  return <ComplaintsCsvImportView context={data} />;
}
