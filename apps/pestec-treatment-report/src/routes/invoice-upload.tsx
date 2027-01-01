import { createFileRoute, redirect } from '@tanstack/react-router';
import { queryOptions } from '@tanstack/react-query';
import { loginHref } from 'zitejs/start';
import { InvoiceUploadPortal } from '../components/InvoiceUploadPortal';
import { listMyInvoiceUploads } from '../lib/invoice-uploads.functions';

const uploadsQuery = queryOptions({ queryKey: ['invoiceUploads', 'mine'], queryFn: () => listMyInvoiceUploads() });

export const Route = createFileRoute('/invoice-upload')({
  ssr: 'data-only',
  beforeLoad: ({ context, location }) => {
    if (!context.user) throw redirect({ href: loginHref(location.href), reloadDocument: true });
    return { user: context.user };
  },
  head: () => ({ meta: [{ title: 'Upload an invoice · Pestec' }, { name: 'robots', content: 'noindex, nofollow' }] }),
  loader: ({ context }) => context.queryClient.query(uploadsQuery),
  component: InvoiceUploadPage,
});

function InvoiceUploadPage() {
  return <main className="min-h-screen bg-background px-4 py-8 sm:px-6"><InvoiceUploadPortal /></main>;
}
