import { useEffect, useMemo, useState } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import { queryOptions, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { Button } from '@project/components/ui/button';
import { Badge } from '@project/components/ui/badge';
import { Input } from '@project/components/ui/input';
import { Skeleton } from '@project/components/ui/skeleton';
import { toast } from 'sonner';
import { Activity, ChevronDown, ClipboardList, FilePlus2, Mail, Search, Settings2, ShieldCheck } from 'lucide-react';
import { ComplaintIntake } from '../components/ComplaintIntake';
import { ComplaintDetail } from '../components/ComplaintDetail';
import { InspectionForm } from '../components/InspectionForm';
import { SettingsPanel } from '../components/SettingsPanel';
import { listComplaints, listPestecRecipients, listTechnicians } from '../lib/reports.functions';
import { complaintStatusClass } from '../lib/status';
import type { ComplaintSummary } from '../lib/reports.types';

const reportsQuery = queryOptions({ queryKey: ['complaints', 'list', 0], queryFn: () => listComplaints({ data: { offset: 0 } }) });

export const Route = createFileRoute('/')({
  ssr: 'data-only',
  head: () => ({ meta: [{ title: 'Rat Complaint Reports' }, { name: 'description', content: 'Staff complaint intake and technician activity reports' }] }),
  loader: ({ context }) => context.queryClient.query(reportsQuery),
  pendingComponent: LoadingPage,
  component: App,
});

function LoadingPage() {
  return <div className="min-h-screen bg-background"><div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-8"><Skeleton className="h-12 w-64" /><Skeleton className="h-28 w-full" /><Skeleton className="h-80 w-full rounded-2xl" /></div></div>;
}

function App() {
  const queryClient = useQueryClient();
  const initial = useSuspenseQuery(reportsQuery).data;
  const [reports, setReports] = useState<ComplaintSummary[]>(initial.records);
  const [hasMore, setHasMore] = useState(initial.hasMore);
  const [view, setView] = useState<'reports' | 'intake' | 'detail' | 'inspection' | 'settings'>('reports');
  const [selectedId, setSelectedId] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('Active');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  useEffect(() => { setReports(initial.records); setHasMore(initial.hasMore); }, [initial]);
  const technicians = useQuery({ queryKey: ['staff', 'technicians'], queryFn: () => listTechnicians() });
  const recipients = useQuery({ queryKey: ['pestec', 'recipients'], queryFn: () => listPestecRecipients() });
  const inspectorNames = useMemo(() => new Map((technicians.data ?? []).map(member => [member.id, member.name || member.email])), [technicians.data]);
  const deliveryOff = recipients.isSuccess && recipients.data.length === 0;

  const selectedComplaint = reports.find(report => report.id === selectedId);
  const visibleReports = useMemo(() => {
    const term = search.trim().toLowerCase();
    return reports.filter(report => {
      const archivedMatches = statusFilter === 'Archived' ? report.archived : statusFilter === 'Active' ? !report.archived : !report.archived && (statusFilter === 'All active' || report.status === statusFilter);
      const textMatches = !term || [report.complaintId, report.caseNumber, report.address, report.crossStreet, report.zipCode, report.facilityName].join(' ').toLowerCase().includes(term);
      return archivedMatches && textMatches;
    }).sort((a, b) => {
      const left = a.dateReceived || a.createdAt;
      const right = b.dateReceived || b.createdAt;
      return sortOrder === 'newest' ? right.localeCompare(left) : left.localeCompare(right);
    });
  }, [reports, search, statusFilter, sortOrder]);
  const openDetails = (id: string) => { setSelectedId(id); setView('detail'); };
  const afterIntake = async (complaint: ComplaintSummary) => {
    setSelectedId(complaint.id);
    await queryClient.invalidateQueries({ queryKey: ['complaints'] });
    setView('detail');
  };
  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const next = await listComplaints({ data: { offset: reports.length } });
      setReports(current => [...current, ...next.records]);
      setHasMore(next.hasMore);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not load more reports.'); }
    finally { setLoadingMore(false); }
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-20 border-b bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/85">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-8">
          <button className="flex min-w-0 items-center gap-3 text-left" onClick={() => setView('reports')}>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground shadow-sm"><ShieldCheck className="h-5 w-5" /></span>
            <span className="min-w-0"><span className="block truncate text-sm font-bold tracking-tight sm:text-base">Rat Complaint Reports</span><span className="block truncate text-xs text-muted-foreground">Healthy Housing · Field Operations</span></span>
          </button>
          <nav className="flex flex-wrap items-center gap-1 rounded-xl bg-muted/70 p-1" aria-label="Main navigation">
            <NavButton active={view === 'reports' || view === 'detail' || view === 'inspection'} onClick={() => setView('reports')} icon={<ClipboardList className="h-4 w-4" />}>Reports</NavButton>
            <NavButton active={view === 'intake'} onClick={() => setView('intake')} icon={<FilePlus2 className="h-4 w-4" />}>New complaint</NavButton>
            <NavButton active={view === 'settings'} onClick={() => setView('settings')} icon={<Settings2 className="h-4 w-4" />}>Settings</NavButton>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-[1440px] px-4 py-7 sm:px-8 sm:py-9">
        {view === 'reports' && <ReportsPage reports={visibleReports} search={search} status={statusFilter} sort={sortOrder} hasMore={hasMore} loadingMore={loadingMore} inspectorNames={inspectorNames} deliveryOff={deliveryOff} onSettings={() => setView('settings')} setSearch={setSearch} setStatus={setStatusFilter} setSort={setSortOrder} onOpen={openDetails} onNew={() => setView('intake')} onLoadMore={loadMore} />}
        {view === 'intake' && <ComplaintIntake onBack={() => setView('reports')} onCreated={afterIntake} />}
        {view === 'detail' && selectedId && <ComplaintDetail id={selectedId} onBack={() => setView('reports')} onInspect={() => setView('inspection')} onArchived={() => setView('reports')} />}
        {view === 'inspection' && selectedComplaint && <InspectionForm complaint={selectedComplaint} onCancel={() => setView('detail')} onCreated={async () => { await queryClient.invalidateQueries({ queryKey: ['complaints'] }); await queryClient.invalidateQueries({ queryKey: ['complaints', 'detail', selectedId] }); setView('detail'); }} />}
        {view === 'settings' && <SettingsPanel />}
      </main>
      <footer className="border-t bg-card/70"><div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-muted-foreground sm:px-8"><span>Internal HHVC workspace · Complainant identity fields are excluded</span><span className="inline-flex items-center gap-1.5"><Activity className="h-3.5 w-3.5" />Field activity is linked to its complaint</span></div></footer>
    </div>
  );
}

function NavButton({ active, onClick, icon, children }: { active: boolean; onClick: () => void; icon: React.ReactNode; children: React.ReactNode }) {
  return <button onClick={onClick} className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition sm:text-sm ${active ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>{icon}<span>{children}</span></button>;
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
        <div><p className="text-xs font-semibold uppercase tracking-[0.17em] text-primary">San Francisco · HHVC</p><h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">Complaint queue</h1><p className="mt-2 max-w-xl text-sm text-muted-foreground">Capture incoming HHP complaints, assign an investigation, and keep Pestec activity reports connected.</p></div>
        <Button onClick={onNew} className="h-11"><FilePlus2 className="mr-2 h-4 w-4" />New complaint</Button>
      </div>
      <section className="grid gap-3 rounded-2xl border bg-card p-4 shadow-sm sm:grid-cols-[minmax(220px,1fr)_180px_180px] sm:p-5">
        <label className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search ID, address, ZIP, facility…" aria-label="Search complaint reports" /></label>
        <label className="relative"><select value={status} onChange={event => setStatus(event.target.value)} className="h-10 w-full appearance-none rounded-md border border-input bg-background px-3 pr-8 text-sm"><option>Active</option><option>All active</option><option>Open</option><option>Inspected</option><option>No Activity</option><option>Request Sent</option><option>Closed</option><option>Archived</option></select><ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /></label>
        <label className="relative"><select value={sort} onChange={event => setSort(event.target.value as 'newest' | 'oldest')} className="h-10 w-full appearance-none rounded-md border border-input bg-background px-3 pr-8 text-sm"><option value="newest">Newest received</option><option value="oldest">Oldest received</option></select><ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /></label>
      </section>
      <section className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-4"><div><h2 className="font-semibold">Complaint reports</h2><p className="mt-0.5 text-xs text-muted-foreground">{reports.length} shown in this loaded set</p></div><Badge variant="secondary">{status === 'Archived' ? 'Archived' : 'Active queue'}</Badge></div>
        {reports.length === 0 ? <EmptyReports onNew={onNew} hasFilters={Boolean(search.trim()) || status !== 'Active'} onClear={() => { setSearch(''); setStatus('Active'); }} /> : <div className="overflow-x-auto"><table className="hidden w-full min-w-[760px] text-left text-sm sm:table"><thead><tr className="bg-muted/40 text-xs text-muted-foreground"><th className="px-5 py-3 font-semibold">Complaint</th><th className="px-5 py-3 font-semibold">Location</th><th className="px-5 py-3 font-semibold">Received</th><th className="px-5 py-3 font-semibold">Type</th><th className="px-5 py-3 font-semibold">Status</th><th className="px-5 py-3 font-semibold">Inspector</th></tr></thead><tbody className="divide-y">{reports.map(report => <tr key={report.id} className="group cursor-pointer transition-colors hover:bg-muted/35" onClick={() => onOpen(report.id)}><td className="px-5 py-4"><button className="text-left" onClick={event => { event.stopPropagation(); onOpen(report.id); }}><span className="block font-mono text-xs font-semibold text-primary">{report.complaintId}</span><span className="mt-1 block text-xs text-muted-foreground">311 {report.caseNumber || '—'}</span></button></td><td className="px-5 py-4"><span className="block max-w-[260px] truncate font-medium">{report.address || 'Location pending'}</span><span className="mt-1 block text-xs text-muted-foreground">{[report.crossStreet, report.zipCode].filter(Boolean).join(' · ') || report.locationType}</span></td><td className="px-5 py-4 whitespace-nowrap">{report.dateReceived || '—'}</td><td className="px-5 py-4">{report.complaintType.split('/').at(-1)?.trim() || '—'}</td><td className="px-5 py-4"><StatusBadge report={report} /></td><td className="px-5 py-4"><InspectorName report={report} names={inspectorNames} /></td></tr>)}</tbody></table><ul className="divide-y sm:hidden">{reports.map(report => <li key={report.id}><button className="block w-full px-4 py-4 text-left transition-colors hover:bg-muted/35 active:bg-muted/50" onClick={() => onOpen(report.id)}><span className="flex items-center justify-between gap-3"><span className="font-mono text-xs font-semibold text-primary">{report.complaintId}</span><StatusBadge report={report} /></span><span className="mt-1.5 block font-medium leading-snug">{report.address || 'Location pending'}</span><span className="mt-1 flex flex-wrap gap-x-2 text-xs text-muted-foreground"><span>{report.dateReceived || 'No date'}</span><span aria-hidden>·</span><InspectorName report={report} names={inspectorNames} /></span></button></li>)}</ul></div>}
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
