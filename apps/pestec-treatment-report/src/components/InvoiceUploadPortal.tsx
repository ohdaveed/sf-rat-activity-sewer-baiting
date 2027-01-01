import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useUpload } from 'zitejs/upload';
import { Button } from '@project/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@project/components/ui/card';
import { Input } from '@project/components/ui/input';
import { Banner } from '@project/components/ui/banner';
import { Spinner } from '@project/components/ui/spinner';
import { Progress } from '@project/components/ui/progress';
import { Link } from '@tanstack/react-router';
import { FileUp, FileText } from 'lucide-react';
import { createInvoiceReadProgress, readPestecInvoice, dropPictures, type InvoiceStep } from '../../../rat-complaint-reports/src/lib/read-pestec-invoice';
import { submitInvoiceUpload, listMyInvoiceUploads } from '../lib/invoice-uploads.functions';

const uploadsQuery = { queryKey: ['invoiceUploads', 'mine'], queryFn: () => listMyInvoiceUploads() };

type UploadState = { step: string; percent: number } | null;

function UploadHistory() {
  const { data = [] } = useQuery(uploadsQuery);
  return (
    <Card>
      <CardHeader><CardTitle>Your uploads</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {!data.length && <p className="text-sm text-muted-foreground">Your submitted invoices will show here.</p>}
        {data.map(item => <div key={item.id} className="flex flex-wrap items-start justify-between gap-3 border-t border-border pt-3">
          <div className="min-w-0"><p className="font-medium [overflow-wrap:anywhere]">Invoice #{item.displayId} · {item.fileName}</p><p className="text-sm text-muted-foreground">{item.status}</p>{item.reviewNotes && <p className="mt-1 text-sm">Supervisor note: {item.reviewNotes}</p>}{item.importResult && <p className="mt-1 text-sm text-muted-foreground">{item.importResult}</p>}</div>
          <Link className="min-h-11 inline-flex items-center text-sm font-medium text-link underline underline-offset-4" to="/">Pestec Portal home</Link>
        </div>)}
      </CardContent>
    </Card>
  );
}

export function InvoiceUploadPortal() {
  const queryClient = useQueryClient();
  const { upload, isUploading } = useUpload();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<UploadState>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const disabled = busy || isUploading;

  const submit = async () => {
    if (!file) return;
    setBusy(true); setError(''); setSuccess('');
    let orders: Awaited<ReturnType<typeof readPestecInvoice>>['orders'] = [];
    let extractionError = '';
    try {
      setProgress({ step: 'Uploading the invoice PDF', percent: 4 });
      const stored = await upload(file);
      const reading = createInvoiceReadProgress();
      try {
        const invoice = await readPestecInvoice(file, (next: InvoiceStep) => { setProgress({ step: next.doing, percent: Math.min(86, Math.round((next.done / next.total) * 82) + 4) }); }, reading);
        orders = invoice.orders;
      } catch (cause) {
        extractionError = cause instanceof Error ? cause.message : 'The invoice could not be read.';
      } finally {
        dropPictures(reading.pictures);
      }
      setProgress({ step: 'Preparing the supervisor review', percent: 90 });
      const saved = await submitInvoiceUpload({ data: { fileUrl: stored.url, fileName: file.name, orders, extractionError } });
      setProgress({ step: 'Complete', percent: 100 });
      setSuccess(`Invoice #${saved.displayId ?? ''} sent for supervisor review. ${saved.orderCount ? `${saved.orderCount} orders were read.` : 'A supervisor can still open the original PDF.'}`);
      setFile(null);
      await queryClient.invalidateQueries({ queryKey: ['invoiceUploads', 'mine'] });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The invoice could not be submitted. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="space-y-2"><p className="font-label text-label-md font-semibold text-primary">Pestec employee portal</p><h1 className="font-headline text-headline-lg">Upload an invoice</h1><p className="text-body-md text-muted-foreground">Send a Pestec invoice PDF to SFDPH for review. Tesseract reads the invoice on this device; no AI service reviews it. An SFDPH supervisor checks the extracted rows against the original PDF and approves the order before treatment visits are saved.</p></header>
      {error && <Banner tone="error">{error}</Banner>}
      {success && <Banner tone="success">{success}</Banner>}
      <Card>
        <CardHeader><CardTitle>Invoice PDF</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <label htmlFor="invoice-pdf" className="block text-sm font-medium">Choose the invoice to send</label>
          <Input id="invoice-pdf" type="file" accept="application/pdf,.pdf" disabled={disabled} onChange={event => { setFile(event.target.files?.[0] ?? null); setError(''); setSuccess(''); }} />
          {file && <p className="flex items-center gap-2 text-sm text-muted-foreground"><FileText className="h-4 w-4 shrink-0" aria-hidden="true" /><span className="min-w-0 [overflow-wrap:anywhere]">{file.name}</span></p>}
          {progress && <div className="space-y-2"><p role="status" className="flex items-center gap-2 text-sm">{busy && <Spinner />}{progress.step}</p><Progress value={progress.percent} aria-label="Invoice submission progress" /></div>}
          <Button type="button" className="min-h-11 w-full sm:w-auto" disabled={!file || disabled} onClick={() => void submit()}><FileUp aria-hidden="true" />{disabled ? 'Sending invoice…' : 'Send for review'}</Button>
        </CardContent>
      </Card>
      <UploadHistory />
    </div>
  );
}
