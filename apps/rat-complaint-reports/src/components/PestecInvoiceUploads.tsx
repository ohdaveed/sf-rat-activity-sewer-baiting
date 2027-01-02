import { useMemo, useState } from 'react';
import { queryOptions, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowLeft, FileText, RefreshCw } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { Button } from '@project/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@project/components/ui/card';
import { Input } from '@project/components/ui/input';
import { Textarea } from '@project/components/ui/textarea';
import { Badge } from '@project/components/ui/badge';
import { Banner } from '@project/components/ui/banner';
import { Skeleton } from '@project/components/ui/skeleton';
import { PestecInvoiceReview } from './PestecInvoiceImport';
import { getPestecCsvImportContext } from '../lib/pestec-csv.functions';
import { finishPestecInvoiceUploadReview, getPestecInvoiceUploads, rejectPestecInvoiceUpload } from '../lib/pestec-invoice-uploads.functions';
import type { InvoiceOrder } from '../lib/pestec-invoice';

const firstPage = queryOptions({ queryKey: ['pestecInvoiceUploads', 0], queryFn: () => getPestecInvoiceUploads({ data: { offset: 0 } }) });
const importContext = queryOptions({ queryKey: ['pestecCsvImport', 'context'], queryFn: () => getPestecCsvImportContext(), staleTime: 30_000 });

type Upload = { id: string; displayId: number; fileName: string; fileUrl: string; submitter: string; status: string; extractedVisits: string; reviewNotes: string; reviewedAt: string; importResult: string };
type Draft = { orders: InvoiceOrder[] };
const draftOf = (value: string): Draft => {
  try {
    const parsed = JSON.parse(value) as Partial<Draft>;
    return { orders: Array.isArray(parsed.orders) ? parsed.orders : [] };
  } catch { return { orders: [] }; }
};

function Status({ value }: { value: string }) {
  return <Badge tone={value === 'Approved' ? 'quiet' : value === 'Rejected' ? 'danger' : 'caution'}>{value}</Badge>;
}

function UploadRow({ item, selected, onSelect }: { item: Upload; selected: boolean; onSelect: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-4">
      <div className="min-w-0"><p className="flex flex-wrap items-center gap-2 font-medium"><FileText className="h-4 w-4 shrink-0" aria-hidden="true" />Invoice #{item.displayId} · {item.fileName}</p><p className="mt-1 text-sm text-muted-foreground">From {item.submitter}</p></div>
      <div className="flex items-center gap-3"><Status value={item.status} /><Button type="button" variant={selected ? 'secondary' : 'outline'} className="min-h-11" onClick={onSelect}>{selected ? 'Reviewing' : 'Review'}</Button></div>
    </div>
  );
}

function InvoiceQueue({ selected, onSelect }: { selected: string; onSelect: (id: string) => void }) {
  const queryClient = useQueryClient();
  const { data } = useSuspenseQuery(firstPage);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('All');
  const [offset, setOffset] = useState(data.hasMore ? 40 : -1);
  const [extra, setExtra] = useState<Upload[]>([]);
  const [loading, setLoading] = useState(false);
  const items = [...data.records, ...extra];
  const shown = useMemo(() => items.filter(item => (status === 'All' || item.status === status) && `${item.fileName} ${item.submitter} ${item.displayId}`.toLowerCase().includes(search.trim().toLowerCase())), [items, search, status]);
  const loadMore = async () => {
    setLoading(true);
    try {
      const next = await getPestecInvoiceUploads({ data: { offset } });
      setExtra(current => [...current, ...next.records]); setOffset(offset + next.records.length);
      if (!next.hasMore) setOffset(-1);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not load more invoices.'); }
    finally { setLoading(false); }
  };
  return (
    <Card><CardHeader><CardTitle>Submitted invoices</CardTitle></CardHeader><CardContent>
      <div className="grid gap-3 sm:grid-cols-[1fr_13rem]">
        <Input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search invoice or employee" aria-label="Search invoice uploads" />
        <select value={status} onChange={event => setStatus(event.target.value)} aria-label="Filter invoice status" className="min-h-11 rounded-md border border-input bg-background px-3 text-sm"><option>All</option><option>Needs review</option><option>Approved</option><option>Rejected</option></select>
      </div>
      {!shown.length && <p className="py-6 text-sm text-muted-foreground">No invoice uploads match.</p>}
      {shown.map(item => <UploadRow key={item.id} item={item} selected={selected === item.id} onSelect={() => onSelect(item.id)} />)}
      {offset >= 0 && <Button type="button" variant="outline" className="mt-3 min-h-11" disabled={loading} onClick={() => void loadMore()}>{loading && <RefreshCw className="animate-spin" aria-hidden="true" />}Load more</Button>}
      <Button type="button" variant="ghost" className="mt-3 min-h-11" onClick={() => void queryClient.invalidateQueries({ queryKey: ['pestecInvoiceUploads'] })}>Refresh list</Button>
    </CardContent></Card>
  );
}

function ReviewPanel({ item, onUpdated }: { item: Upload; onUpdated: () => Promise<void> }) {
  const queryClient = useQueryClient();
  const contextQuery = useQuery({ ...importContext, enabled: item.status === 'Needs review' });
  const [notes, setNotes] = useState(item.reviewNotes);
  const [rejecting, setRejecting] = useState(false);
  const [working, setWorking] = useState(false);
  const draft = draftOf(item.extractedVisits);
  const approve = async (orders: InvoiceOrder[]) => {
    setWorking(true);
    try {
      await finishPestecInvoiceUploadReview({ data: { id: item.id, notes, importResult: `Approved and imported ${orders.length} invoice order(s).`, orders: orders.map(order => ({ orderNumber: order.orderNumber, locationCount: order.rows.length })) } });
      toast.success('Invoice approved. Its visits are saved.');
      await onUpdated();
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not approve this invoice.'); }
    finally { setWorking(false); }
  };
  const reject = async () => {
    if (!notes.trim()) { toast.error('Add a short reason before rejecting.'); return; }
    setWorking(true);
    try {
      await rejectPestecInvoiceUpload({ data: { id: item.id, notes } });
      toast.success('Invoice rejected.'); setRejecting(false); await onUpdated();
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not reject this invoice.'); }
    finally { setWorking(false); }
  };
  return (
    <Card><CardHeader><CardTitle>Invoice #{item.displayId}</CardTitle></CardHeader><CardContent className="space-y-4">
      <p className="text-sm text-muted-foreground">Submitted by {item.submitter}. <Status value={item.status} /></p>
      {item.fileUrl && <a href={item.fileUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 font-medium text-link underline underline-offset-4"><FileText className="h-4 w-4" aria-hidden="true" />Open original PDF: {item.fileName}</a>}
      {item.importResult && <Banner>{item.importResult}</Banner>}
      {!draft.orders.length && <Banner tone="warning">Tesseract did not produce visit rows. This upload cannot be approved until the extracted orders are available. Ask Pestec for a clearer PDF, or reject this upload with a note.</Banner>}
      {item.status === 'Needs review' && contextQuery.isLoading && <Skeleton className="h-24" />}
      {item.status === 'Needs review' && contextQuery.isError && <Banner tone="error">{contextQuery.error instanceof Error ? contextQuery.error.message : 'Could not load treatment records for review.'}</Banner>}
      {item.status === 'Needs review' && contextQuery.data && draft.orders.length > 0 && <PestecInvoiceReview invoice={{ orders: draft.orders, pictures: [] }} context={contextQuery.data} onBusy={setWorking} onApproved={approve} />}
      <Textarea value={notes} onChange={event => setNotes(event.target.value)} maxLength={2000} rows={3} placeholder="Note to Pestec (optional unless rejecting). They can read this." aria-label="Note to Pestec. They can read this." disabled={item.status !== 'Needs review' || working} />
      {item.status === 'Needs review' && <div className="flex flex-wrap gap-2"><Button type="button" variant="destructive" className="min-h-11" disabled={working || rejecting} onClick={() => setRejecting(true)}>Reject upload</Button>{rejecting && <><Button type="button" variant="outline" className="min-h-11" disabled={working} onClick={() => setRejecting(false)}>Keep in review</Button><Button type="button" variant="destructive" className="min-h-11" disabled={working || !notes.trim()} onClick={() => void reject()}>{working ? 'Rejecting…' : 'Confirm rejection'}</Button></>}</div>}
      {item.status !== 'Needs review' && <p className="text-sm text-muted-foreground">Reviewed {item.reviewedAt ? new Date(item.reviewedAt).toLocaleString('en-US', { timeZone: 'America/Los_Angeles' }) : ''}</p>}
    </CardContent></Card>
  );
}

export function PestecInvoiceUploads() {
  const queryClient = useQueryClient();
  const { data } = useSuspenseQuery(firstPage);
  const [selected, setSelected] = useState(data.records[0]?.id ?? '');
  const item = [...data.records].find(row => row.id === selected);
  const refresh = async () => { await queryClient.invalidateQueries({ queryKey: ['pestecInvoiceUploads'] }); };
  return (
    <div className="space-y-5">
      <header><Button asChild variant="ghost" className="-ml-3 min-h-11"><Link to="/pestec"><ArrowLeft aria-hidden="true" />Pestec results</Link></Button><p className="mt-2 font-label text-label-md font-semibold text-primary">Supervisor review</p><h1 className="font-headline text-headline-lg">Pestec invoice uploads</h1><p className="mt-1 text-sm text-muted-foreground">Check Tesseract’s extracted rows against the invoice. Visits are saved only after all orders are ready and approved.</p></header>
      <div className="grid gap-5 xl:grid-cols-[minmax(18rem,0.8fr)_minmax(0,1.5fr)]"><InvoiceQueue selected={selected} onSelect={setSelected} />{item ? <ReviewPanel key={item.id} item={item} onUpdated={refresh} /> : <Card><CardContent className="py-8 text-sm text-muted-foreground">Select an invoice to review.</CardContent></Card>}</div>
    </div>
  );
}
