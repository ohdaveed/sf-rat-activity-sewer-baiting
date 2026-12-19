import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { queryOptions, useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { Button } from '@project/components/ui/button';
import { Badge } from '@project/components/ui/badge';
import { Input } from '@project/components/ui/input';
import { Skeleton } from '@project/components/ui/skeleton';
import { toast } from 'sonner';
import { ChevronDown, ClipboardList, FilePlus2, FlaskConical, Mail, Search, UserRound } from 'lucide-react';
import { listComplaints, listTechnicians } from '../../lib/reports.functions';
import { complaintStatusClass } from '../../lib/status';
import { formatDay } from '../../lib/dates';
import { QueuePestecBadges, useDemoMode } from '../../components/queue-pestec';
import type { ComplaintSummary } from '../../lib/reports.types';

type Who = 'mine' | 'all';
const reportsQuery = (who: Who) => queryOptions({ queryKey: ['complaints', 'list', who, 0], queryFn: () => listComplaints({ data: { offset: 0, who } }) });

// Filters live in the address (e.g. /?who=all&status=Open&q=mission), so Back and shared links keep them.
const searchSchema = z.object({
  q: z.string().optional().catch(undefined),
  status: z.string().optional().catch(undefined),
  sort: z.enum(['newest', 'oldest']).optional().catch(undefined),
  who: z.enum(['mine', 'all']).optional().catch(undefined),
});

const STATUS_OPTIONS = ['Active', 'Needs attention', 'All active', 'Open', 'Inspected', 'No Activity', 'Request Sent', 'Closed', 'Archived'];

export const Route = createFileRoute('/_app/')({
  validateSearch: search => searchSchema.parse(search),
  head: () => ({ meta: [{ title: 'Complaints · Rat Complaint Reports' }, { name: 'description', content: 'Staff complaint intake and technician activity reports' }] }),
  loaderDeps: ({ search }) => ({ who: search.who ?? 'mine' }),
  loader: ({ context, deps }) => context.queryClient.query(reportsQuery(deps.who)),
  pendingComponent: LoadingPage,
  component: ComplaintsPage,
});

function LoadingPage() {
  return <div className="space-y-4 sm:space-y-6"><Skeleton className="h-11 w-56 sm:h-12 sm:w-64" /><Skeleton className="h-28 w-full rounded-2xl" /><Skeleton className="h-80 w-full rounded-2xl" /></div>;
}

function ComplaintsPage() {
  const navigate = useNavigate({ from: Route.fullPath });
  const { user } = Route.useRouteContext();
  const { q = '', status = 'Active', sort = 'newest', who = 'mine' } = Route.useSearch();
  const initial = useSuspenseQuery(reportsQuery(who)).data;
  const [reports, setReports] = useState<ComplaintSummary[]>(initial.records);
  const [hasMore, setHasMore] = useState(initial.hasMore);
  const [loadingMore, setLoadingMore] = useState(false);
  useEffect(() => { setReports(initial.records); setHasMore(initial.hasMore); }, [initial]);
  const technicians = useQuery({ queryKey: ['staff', 'technicians'], queryFn: () => listTechnicians() });
  const { recipients, demoMode } = useDemoMode();
  const inspectorNames = useMemo(() => new Map((technicians.data ?? []).map(member => [member.id, member.name || member.email])), [technicians.data]);
  const deliveryOff = recipients.isSuccess && recipients.data.length === 0;

  const visibleReports = useMemo(() => {
    const term = q.trim().toLowerCase();
    const isMine = (report: ComplaintSummary) => report.assignedInspector.includes(user.id);
    return reports.filter(report => {
      const statusMatches = status === 'Archived' ? report.archived
        : status === 'Active' || status === 'All active' ? !report.archived
          : status === 'Needs attention' ? !report.archived && Boolean(report.pestec?.needsAttention)
            : !report.archived && report.status === status;
      const textMatches = !term || [report.complaintId, report.caseNumber, report.address, report.crossStreet, report.zipCode, report.facilityName].join(' ').toLowerCase().includes(term);
      return statusMatches && textMatches;
    }).sort((a, b) => {
      // In "All", the signed-in technician's own complaints come first.
      if (who === 'all' && isMine(a) !== isMine(b)) return isMine(a) ? -1 : 1;
      const left = a.dateReceived || a.createdAt;
      const right = b.dateReceived || b.createdAt;
      return sort === 'newest' ? right.localeCompare(left) : left.localeCompare(right);
    });
  }, [reports, q, status, sort, who, user.id]);
  // Defaults are left out of the address to keep links short; filter changes replace the history entry.
  const setFilters = (patch: z.infer<typeof searchSchema>) => navigate({ search: prev => ({ ...prev, ...patch }), replace: true });
  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const next = await listComplaints({ data: { offset: reports.length, who } });
      setReports(current => [...current, ...next.records]);
      setHasMore(next.hasMore);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not load more complaints.'); }
    finally { setLoadingMore(false); }
  };

  return <ReportsPage reports={visibleReports} loadedCount={reports.length} search={q} status={status} sort={sort} who={who} userId={user.id} hasMore={hasMore} loadingMore={loadingMore} inspectorNames={inspectorNames} deliveryOff={deliveryOff} demoMode={demoMode}
    onSettings={() => navigate({ to: '/settings' })}
    setSearch={value => setFilters({ q: value || undefined })}
    setStatus={value => setFilters({ status: value === 'Active' ? undefined : value })}
    setSort={value => setFilters({ sort: value === 'newest' ? undefined : value })}
    setWho={value => setFilters({ who: value === 'mine' ? undefined : value })}
    onOpen={id => navigate({ to: '/complaints/$id', params: { id } })}
    onNew={() => navigate({ to: '/complaints/new' })}
    onLoadMore={loadMore} />;
}

function ReportsPage({ reports, loadedCount, search, status, sort, who, userId, hasMore, loadingMore, inspectorNames, deliveryOff, demoMode, onSettings, setSearch, setStatus, setSort, setWho, onOpen, onNew, onLoadMore }: {
  reports: ComplaintSummary[]; loadedCount: number; search: string; status: string; sort: 'newest' | 'oldest'; who: Who; userId: string; hasMore: boolean; loadingMore: boolean;
  inspectorNames: Map<string, string>; deliveryOff: boolean; demoMode: boolean; onSettings: () => void;
  setSearch: (value: string) => void; setStatus: (value: string) => void; setSort: (value: 'newest' | 'oldest') => void; setWho: (value: Who) => void;
  onOpen: (id: string) => void; onNew: () => void; onLoadMore: () => void;
}) {
  const hasFilters = Boolean(search.trim()) || status !== 'Active';
  const clearFilters = () => { setSearch(''); setStatus('Active'); };
  const selectClass = 'h-11 w-full appearance-none rounded-md border border-input bg-background px-3 pr-8 text-sm sm:h-10';
  return (
    <div className="space-y-4 sm:space-y-7">
      {demoMode && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent bg-accent/60 p-3 text-sm text-accent-foreground sm:p-4">
          <p className="flex items-start gap-2.5 font-medium"><FlaskConical className="mt-0.5 h-4 w-4 shrink-0" />Test mode: referral emails go to a Mailtrap test inbox, not to Pestec.</p>
          <Button asChild variant="outline" size="sm" className="h-11 bg-card sm:h-9"><Link to="/settings">Open Settings</Link></Button>
        </div>
      )}
      <div className="flex items-center justify-between gap-3 sm:flex-wrap sm:items-end sm:gap-4">
        <div className="min-w-0"><h1 className="truncate text-2xl font-bold tracking-tight sm:text-4xl">Complaint queue</h1><p className="mt-2 hidden max-w-xl text-sm text-muted-foreground sm:block">Capture incoming HHP complaints, assign an investigation, and keep Pestec activity reports connected.</p></div>
        <div className="flex shrink-0 items-center gap-3">
          <WhoToggle who={who} setWho={setWho} />
          <Button onClick={onNew} className="hidden h-11 sm:inline-flex"><FilePlus2 className="mr-2 h-4 w-4" />New complaint</Button>
        </div>
      </div>
      <section className="grid grid-cols-2 gap-2 rounded-2xl border bg-card p-3 shadow-sm sm:grid-cols-[minmax(220px,1fr)_200px_180px] sm:gap-3 sm:p-5">
        <label className="relative col-span-2 sm:col-span-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input className="h-11 pl-9 sm:h-10" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search ID, address, ZIP, facility…" aria-label="Search complaints" /></label>
        <label className="relative"><span className="sr-only">Status</span><select value={status} onChange={event => setStatus(event.target.value)} className={selectClass}>{STATUS_OPTIONS.map(option => <option key={option}>{option}</option>)}</select><ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /></label>
        <label className="relative"><span className="sr-only">Sort</span><select value={sort} onChange={event => setSort(event.target.value as 'newest' | 'oldest')} className={selectClass}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select><ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /></label>
      </section>
      <section className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 sm:px-5 sm:py-4"><div><h2 className="hidden font-semibold sm:block">{who === 'mine' ? 'Assigned to you' : 'All complaints'}</h2><p className="text-xs text-muted-foreground sm:mt-0.5">{reports.length} complaint{reports.length === 1 ? '' : 's'}{who === 'mine' ? ' assigned to you' : ''}{hasMore ? ' · more to load' : ''}</p></div><Badge variant="secondary">{status === 'Active' ? 'Active' : status}</Badge></div>
        {reports.length === 0 ? (
          who === 'mine' && loadedCount === 0 && !hasFilters
            ? <EmptyState title="Nothing assigned to you" body="Complaints assigned to you show up here." action={<Button className="mt-5 h-11" onClick={() => setWho('all')}>Show all complaints</Button>} />
            : hasFilters
              ? <EmptyState title="No matching complaints" body="Try changing the search or status filter." action={<div className="mt-5 flex flex-wrap justify-center gap-2"><Button className="h-11" variant="outline" onClick={clearFilters}>Clear filters</Button>{who === 'mine' && <Button className="h-11" variant="outline" onClick={() => setWho('all')}>Show all complaints</Button>}</div>} />
              : who === 'mine'
                ? <EmptyState title="No active complaints assigned to you" body="Your assigned complaints are archived." action={<Button className="mt-5 h-11" onClick={() => setWho('all')}>Show all complaints</Button>} />
                : <EmptyState title="No active complaints yet" body="Enter an HHP complaint to start the queue. A technician can then add field observations and send activity to Pestec." action={<Button className="mt-5 h-11" onClick={onNew}><FilePlus2 className="mr-2 h-4 w-4" />Create first complaint</Button>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="hidden w-full min-w-[900px] text-left text-sm sm:table">
              <thead><tr className="bg-muted/40 text-xs text-muted-foreground"><th className="px-5 py-3 font-semibold">Complaint</th><th className="px-5 py-3 font-semibold">Location</th><th className="px-5 py-3 font-semibold">Received</th><th className="px-5 py-3 font-semibold">Type</th><th className="px-5 py-3 font-semibold">Status</th><th className="px-5 py-3 font-semibold">Pestec</th><th className="px-5 py-3 font-semibold">Inspector</th></tr></thead>
              <tbody className="divide-y">{reports.map(report => (
                <tr key={report.id} className="group cursor-pointer transition-colors hover:bg-muted/35" onClick={() => onOpen(report.id)}>
                  <td className="px-5 py-4"><Link to="/complaints/$id" params={{ id: report.id }} className="block text-left" onClick={event => event.stopPropagation()}><span className="block font-mono text-xs font-semibold text-primary">{report.complaintId}</span><span className="mt-1 block text-xs text-muted-foreground">311 {report.caseNumber || '—'}</span></Link></td>
                  <td className="px-5 py-4"><span className="block max-w-[260px] truncate font-medium">{report.address || 'Location pending'}</span><span className="mt-1 block text-xs text-muted-foreground">{[report.crossStreet, report.zipCode].filter(Boolean).join(' · ') || report.locationType}</span></td>
                  <td className="whitespace-nowrap px-5 py-4">{formatDay(report.dateReceived) || '—'}</td>
                  <td className="px-5 py-4">{report.complaintType.split('/').at(-1)?.trim() || '—'}</td>
                  <td className="px-5 py-4"><StatusBadge report={report} /></td>
                  <td className="px-5 py-4"><QueuePestecBadges pestec={report.pestec} empty={<span className="text-muted-foreground">—</span>} /></td>
                  <td className="px-5 py-4"><InspectorName report={report} names={inspectorNames} userId={userId} /></td>
                </tr>
              ))}</tbody>
            </table>
            <ul className="divide-y sm:hidden">{reports.map(report => (
              <li key={report.id}>
                <Link to="/complaints/$id" params={{ id: report.id }} className="block w-full px-4 py-3.5 text-left transition-colors hover:bg-muted/35 active:bg-muted/50">
                  <span className="flex items-center justify-between gap-3"><span className="font-mono text-xs font-semibold text-primary">{report.complaintId}</span><StatusBadge report={report} /></span>
                  <span className="mt-1 block font-medium leading-snug">{report.address || 'Location pending'}</span>
                  <span className="mt-1 flex flex-wrap gap-x-2 text-xs text-muted-foreground"><span>{formatDay(report.dateReceived) || 'No date'}</span><span aria-hidden>·</span><InspectorName report={report} names={inspectorNames} userId={userId} /></span>
                  {report.pestec && (report.pestec.state || report.pestec.unreviewed > 0) && <span className="mt-2 block"><QueuePestecBadges pestec={report.pestec} /></span>}
                </Link>
              </li>
            ))}</ul>
          </div>
        )}
        {hasMore && <div className="border-t px-5 py-4 text-center"><Button variant="outline" className="h-11 w-full sm:h-10 sm:w-auto" onClick={onLoadMore} disabled={loadingMore}>{loadingMore ? 'Loading…' : 'Load more complaints'}</Button></div>}
      </section>
      {deliveryOff && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/80 bg-accent/35 p-4 text-sm text-accent-foreground"><p className="flex items-start gap-3"><Mail className="mt-0.5 h-4 w-4 shrink-0" />Inspection reports aren't being emailed to Pestec yet. Add a Pestec address in Settings to turn delivery on.</p><Button variant="outline" size="sm" className="h-11 sm:h-9" onClick={onSettings}>Open Settings</Button></div>}
    </div>
  );
}

/** Mine / All: two options, so a segmented control rather than a menu. */
function WhoToggle({ who, setWho }: { who: Who; setWho: (value: Who) => void }) {
  const options: Array<{ value: Who; label: string }> = [{ value: 'mine', label: 'Mine' }, { value: 'all', label: 'All' }];
  return (
    <div role="group" aria-label="Whose complaints" className="inline-flex rounded-xl bg-muted/70 p-1">
      {options.map(option => (
        <button key={option.value} type="button" aria-pressed={who === option.value} onClick={() => setWho(option.value)}
          className={`h-11 min-w-[3.75rem] rounded-lg px-3 text-sm font-semibold transition sm:h-9 ${who === option.value ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

function EmptyState({ title, body, action }: { title: string; body: string; action: ReactNode }) {
  return <div className="px-6 py-12 text-center sm:py-16"><span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-primary/10 text-primary"><ClipboardList className="h-7 w-7" /></span><h3 className="mt-4 text-lg font-semibold">{title}</h3><p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{body}</p>{action}</div>;
}

function StatusBadge({ report }: { report: ComplaintSummary }) {
  return <Badge className={`shrink-0 ${complaintStatusClass(report.status, report.archived)}`}>{report.archived ? 'Archived' : report.status}</Badge>;
}

function InspectorName({ report, names, userId }: { report: ComplaintSummary; names: Map<string, string>; userId: string }) {
  const id = report.assignedInspector[0];
  if (!id) return <span className="text-muted-foreground">Unassigned</span>;
  if (id === userId) return <span className="inline-flex items-center gap-1 font-medium text-foreground"><UserRound className="h-3 w-3" />You</span>;
  return <span>{names.get(id) ?? 'Assigned'}</span>;
}
