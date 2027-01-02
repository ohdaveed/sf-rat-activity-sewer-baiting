import { createFileRoute, Link, useRouteContext } from '@tanstack/react-router';
import { queryOptions } from '@tanstack/react-query';
import { LinkIcon, Upload } from 'lucide-react';
import { Card } from '@project/components/ui/card';
import { Button } from '@project/components/ui/button';
import { PageShell } from '../components/PageShell';
import { InvoiceUploadPortal } from '../components/InvoiceUploadPortal';
import { listMyInvoiceUploads } from '../lib/invoice-uploads.functions';

const uploadsQuery = queryOptions({ queryKey: ['invoiceUploads', 'mine'], queryFn: () => listMyInvoiceUploads() });

export const Route = createFileRoute('/')({
  head: () => ({ meta: [{ title: 'Pestec Portal · SF DPH' }, { name: 'robots', content: 'noindex, nofollow' }] }),
  loader: ({ context }) => context.user ? context.queryClient.query(uploadsQuery) : undefined,
  component: Home,
});

function Home() {
  const { user } = useRouteContext({ from: '__root__' });
  if (user) return <main className="min-h-screen bg-background px-4 py-8 sm:px-6"><InvoiceUploadPortal /></main>;

  return (
    <PageShell>
      <div className="space-y-4">
        <Card asChild className="p-6 text-center">
          <section>
            <LinkIcon className="mx-auto h-10 w-10 text-muted-foreground" />
            <h1 className="mt-3 text-xl font-bold">Open this form from a DPH email</h1>
            <p className="mt-2 text-sm text-muted-foreground">Each baiting request from DPH has its own “Report treatment results” button. Tap it to report bait, obstructions and mosquito activity for that request.</p>
          </section>
        </Card>
        <Card className="p-5 sm:flex sm:items-center sm:justify-between sm:gap-4">
          <div><h2 className="font-semibold">Pestec employees</h2><p className="mt-1 text-sm text-muted-foreground">Sign in to send an invoice to SFDPH for review.</p></div>
          <Button asChild className="mt-4 min-h-11 sm:mt-0"><Link to="/invoice-upload"><Upload aria-hidden="true" />Employee sign-in</Link></Button>
        </Card>
      </div>
    </PageShell>
  );
}
