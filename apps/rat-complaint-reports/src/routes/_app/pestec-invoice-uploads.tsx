import { createFileRoute } from '@tanstack/react-router';
import { queryOptions, useSuspenseQuery } from '@tanstack/react-query';
import { getPestecInvoiceUploads } from '../../lib/pestec-invoice-uploads.functions';
import { PestecInvoiceUploads } from '../../components/PestecInvoiceUploads';

const uploadsQuery = queryOptions({ queryKey: ['pestecInvoiceUploads', 0], queryFn: () => getPestecInvoiceUploads({ data: { offset: 0 } }) });

export const Route = createFileRoute('/_app/pestec-invoice-uploads')({
  head: () => ({ meta: [{ title: 'Pestec invoice uploads · SF Vector Activity and Treatment Tracker' }] }),
  loader: ({ context }) => context.queryClient.query(uploadsQuery),
  pendingComponent: () => <div className="space-y-4 p-4"><div className="h-12 animate-pulse rounded bg-muted" /><div className="h-72 animate-pulse rounded bg-muted" /></div>,
  component: () => { useSuspenseQuery(uploadsQuery); return <PestecInvoiceUploads />; },
});
