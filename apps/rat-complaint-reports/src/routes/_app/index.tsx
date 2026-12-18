import { useEffect, useMemo, useState } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { queryOptions, useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { Button } from '@project/components/ui/button';
import { Badge } from '@project/components/ui/badge';
import { Input } from '@project/components/ui/input';
import { Skeleton } from '@project/components/ui/skeleton';
import { toast } from 'sonner';
import { ChevronDown, ClipboardList, FilePlus2, Mail, Search } from 'lucide-react';
import { listComplaints, listPestecRecipients, listTechnicians } from '../../lib/reports.functions';
import { complaintStatusClass } from '../../lib/status';
import { formatDay } from '../../lib/dates';
import type { ComplaintSummary } from '../../lib/reports.types';

const reportsQuery = queryOptions({ queryKey: ['complaints', 'list', 0], queryFn: () => listComplaints({ data: { offset: 0 } }) });

// Filters live in the address (e.g. /?status=Open&q=mission), so Back and shared links keep them.
const searchSchema = z.object({
  q: z.string().optional().catch(undefined),
  status: z.string().optional().catch(undefined),
  sort: z.enum(['newest', 'oldest']).optional().catch(undefined),
});

export const Route = createFileRoute('/_app/')({
  validateSearch: search => searchSchema.parse(search),
  head: () => ({ meta: [{ title: 'Complaints · Rat Complaint Reports' }, { name: 'description', content: 'Staff complaint intake and technician activity reports' }] }),
  loader: ({ context }) => context.queryClient.query(reportsQuery),
  pendingComponent: LoadingPage,
  component: ComplaintsPage,
});

function LoadingPage() {
  return <div className="space-y-6"><Skeleton className="h-12 w-64" /><Skeleton className="h-28 w-full" /><Skeleton className="h-80 w-full rounded-2xl" /></div>;
}

function ComplaintsPage() {
  const navigate = useNavigate({ from: Route.fullPath });
  const { q = '', status = 'Active', sort = 'newest' } = Route.useSearch();
  const initial = useSuspenseQuery(reportsQuery).data;
  const [reports, setReports] = useState<ComplaintSummary[]>(initial.records);
  const [hasMore, setHasMore] = useState(initial.hasMore);
  const [loadingMore, setLoadingMore] = useState(false);
  useEffect(() => { setReports(initial.records); setHasMore(initial.hasMore); }, [initial]);
  const technicians = useQuery({ queryKey: ['staff', 'technicians'], queryFn: () => listTechnicians() });
  const recipients = useQuery({ queryKey: ['pestec', 'recipients'], queryFn: () => listPestecRecipients() });
  const inspectorNames = useMemo(() => new Map((technicians.data ?? []).map(member => [member.id, member.name || member.email])), [technicians.data]);
  const deliveryOff = recipients.isSuccess && recipients.data.length === 0;

  const visibleReports = useMemo(() => {
    const term = q.trim().toLowerCase();
    return reports.filter(report => {
      const archivedMatches = status === 'Archived' ? report.archived : status === 'Active' ? !report.archived : !report.archived && (status === 'All active' || report.status === status);
      const textMatches = !term || [report.complaintId, report.caseNumber, report.address, report.crossStreet, report.zipCode, report.facilityName].join(' ').toLowerCase().includes(term);
      return archivedMatches && textMatches;
    }).sort((a, b) => {
      const left = a.dateReceived || a.createdAt;
      const right = b.dateReceived || b.createdAt;
      return sort === 'newest' ? right.localeCompare(left) : left.localeCompare(right);
    });
  }, [reports, q, status, sort]);
  // Defaults are left out of the address to keep links short; filter changes replace the history entry.
  const setFilters = (patch: z.infer<typeof searchSchema>) => navigate({ search: prev => ({ ...prev, ...patch }), replace: true });
  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const next = await listComplaints({ data: { offset: reports.length } });
      setReports(current => [...current, ...next.records]);
      setHasMore(next.hasMore);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not load more reports.'); }
    finally { setLoadingMore(false); }
  };

  return <ReportsPage reports={visibleReports} search={q} status={status} sort={sort} hasMore={hasMore} loadingMore={loadingMore} inspectorNames={inspectorNames} deliveryOff={deliveryOff}
    onSettings={() => navigate({ to: '/settings' })}
    setSearch={value => setFilters({ q: value || undefined })}
    setStatus={value => setFilters({ status: value === 'Active' ? undefined : value })}
    setSort={value => setFilters({ sort: value === 'newest' ? undefined : value })}
    onOpen={id => navigate({ to: '/complaints/$id', params: { id } })}
    onNew={() => navigate({ to: '/complaints/new' })}
    onLoadMore={loadMore} />;
}

function ReportsPage({ reports, search, status, sort, hasMore, loadingMore, inspectorNames, deliveryOff, onSettings, setSearch, setStatus, setSort, onOpen, onNew, onLoadMore }: {
  reports: ComplaintSummary[]; search: string; status: string; sort: 'newest' | 'oldest'; hasMore: boolean; loadingMore: boolean;
  inspectorNames: Map<string, string>; deliveryOff: boolean; onSettings: () => void;
  setSearch: (value: string) => void; setStatus: (value: string) => void; setSort: (value: 'newest' | 'oldest') => void;
  onOpen: (id: string) => void; onNew: () => void; onLoadMore: () => void;
}) {
  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Complaint queue</h1><p className="mt-2 max-w-xl text-sm text-muted-foreground">Capture incoming HHP complaints, assign an investigation, and keep Pestec activity reports connected.</p></div>
        <Button onClick={onNew} className="h-11"><FilePlus2 className="mr-2 h-4 w-4" />New complaint</Button>
      </div>
      <section className="grid gap-3 rounded-2xl border bg-card p-4 shadow-sm sm:grid-cols-[minmax(220px,1fr)_180px_180px] sm:p-5">
        <label className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search ID, address, ZIP, facility…" aria-label="Search complaint reports" /></label>
        <label className="relative"><select value={status} onChange={event => setStatus(event.target.value)} className="h-10 w-full appearance-none rounded-md border border-input bg-background px-3 pr-8 text-sm"><option>Active</option><option>All active</option><option>Open</option><option>Inspected</option><option>No Activity</option><option>Request Sent</option><option>Closed</option><option>Archived</option></select><ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /></label>
        <label className="relative"><select value={sort} onChange={event => setSort(event.target.value as 'newest' | 'oldest')} className="h-10 w-full appearance-none rounded-md border border-input bg-background px-3 pr-8 text-sm"><option value="newest">Newest received</option><option value="oldest">Oldest received</option></select><ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /></label>
      </section>
      <section className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-4"><div><h2 className="font-semibold">Complaint reports</h2><p className="mt-0.5 text-xs text-muted-foreground">{reports.length} complaint{reports.length === 1 ? '' : 's'}{hasMore ? ' shown · more to load' : ''}</p></div><Badge variant="secondary">{status === 'Archived' ? 'Archived' : 'Active queue'}</Badge></div>
        {reports.length === 0 ? <EmptyReports onNew={onNew} hasFilters={Boolean(search.trim()) || status !== 'Active'} onClear={() => { setSearch(''); setStatus('Active'); }} /> : <div className="overflow-x-auto"><table className="hidden w-full min-w-[760px] text-left text-sm sm:table"><thead><tr className="bg-muted/40 text-xs text-muted-foreground"><th className="px-5 py-3 font-semibold">Complaint</th><th className="px-5 py-3 font-semibold">Location</th><th className="px-5 py-3 font-semibold">Received</th><th className="px-5 py-3 font-semibold">Type</th><th className="px-5 py-3 font-semibold">Status</th><th className="px-5 py-3 font-semibold">Inspector</th></tr></thead><tbody className="divide-y">{reports.map(report => <tr key={report.id} className="group cursor-pointer transition-colors hover:bg-muted/35" onClick={() => onOpen(report.id)}><td className="px-5 py-4"><Link to="/complaints/$id" params={{ id: report.id }} className="block text-left" onClick={event => event.stopPropagation()}><span className="block font-mono text-xs font-semibold text-primary">{report.complaintId}</span><span className="mt-1 block text-xs text-muted-foreground">311 {report.caseNumber || '—'}</span></Link></td><td className="px-5 py-4"><span className="block max-w-[260px] truncate font-medium">{report.address || 'Location pending'}</span><span className="mt-1 block text-xs text-muted-foreground">{[report.crossStreet, report.zipCode].filter(Boolean).join(' · ') || report.locationType}</span></td><td className="px-5 py-4 whitespace-nowrap">{formatDay(report.dateReceived) || '—'}</td><td className="px-5 py-4">{report.complaintType.split('/').at(-1)?.trim() || '—'}</td><td className="px-5 py-4"><StatusBadge report={report} /></td><td className="px-5 py-4"><InspectorName report={report} names={inspectorNames} /></td></tr>)}</tbody></table><ul className="divide-y sm:hidden">{reports.map(report => <li key={report.id}><Link to="/complaints/$id" params={{ id: report.id }} className="block w-full px-4 py-4 text-left transition-colors hover:bg-muted/35 active:bg-muted/50"><span className="flex items-center justify-between gap-3"><span className="font-mono text-xs font-semibold text-primary">{report.complaintId}</span><StatusBadge report={report} /></span><span className="mt-1.5 block font-medium leading-snug">{report.address || 'Location pending'}</span><span className="mt-1 flex flex-wrap gap-x-2 text-xs text-muted-foreground"><span>{formatDay(report.dateReceived) || 'No date'}</span><span aria-hidden>·</span><InspectorName report={report} names={inspectorNames} /></span></Link></li>)}</ul></div>}
        {hasMore && <div className="border-t px-5 py-4 text-center"><Button variant="outline" onClick={onLoadMore} disabled={loadingMore}>{loadingMore ? 'Loading…' : 'Load more reports'}</Button></div>}
      </section>
      {deliveryOff && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/80 bg-accent/35 p-4 text-sm text-accent-foreground"><p className="flex items-start gap-3"><Mail className="mt-0.5 h-4 w-4 shrink-0" />Inspection reports aren't being emailed to Pestec yet. Add a Pestec address in Settings to turn delivery on.</p><Button variant="outline" size="sm" onClick={onSettings}>Open Settings</Button></div>}
    </div>
  );
}

function EmptyReports({ onNew, onClear, hasFilters }: { onNew: () => void; onClear: () => void; hasFilters: boolean }) {
  return <div className="px-6 py-16 text-center"><span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-primary/10 text-primary"><ClipboardList className="h-7 w-7" /></span><h3 className="mt-4 text-lg font-semibold">{hasFilters ? 'No matching reports' : 'No active reports yet'}</h3><p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{hasFilters ? 'Try changing the search or status filter.' : 'Enter an HHP complaint to start the queue. A technician can then add field observations and send activity to Pestec.'}</p>{hasFilters ? <Button className="mt-5" variant="outline" onClick={onClear}>Clear filters</Button> : <Button className="mt-5" onClick={onNew}><FilePlus2 className="mr-2 h-4 w-4" />Create first report</Button>}</div>;
}

function StatusBadge({ report }: { report: ComplaintSummary }) {
  return <Badge className={`shrink-0 ${complaintStatusClass(report.status, report.archived)}`}>{report.archived ? 'Archived' : report.status}</Badge>;
}

function InspectorName({ report, names }: { report: ComplaintSummary; names: Map<string, string> }) {
  const id = report.assignedInspector[0];
  if (!id) return <span className="text-muted-foreground">Unassigned</span>;
  return <span>{names.get(id) ?? 'Assigned'}</span>;
}
