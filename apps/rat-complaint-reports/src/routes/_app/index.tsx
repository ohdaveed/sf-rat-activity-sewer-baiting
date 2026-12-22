import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { keepPreviousData, queryOptions, useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { Button } from '@project/components/ui/button';
import { Badge } from '@project/components/ui/badge';
import { Input } from '@project/components/ui/input';
import { Skeleton } from '@project/components/ui/skeleton';
import { ChevronDown, ChevronLeft, ChevronRight, ClipboardList, Download, FilePlus2, FlaskConical, Loader2, Mail, Search, Upload, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { getMyAccess, listComplaints, listTechnicians } from '../../lib/reports.functions';
import { exportFilteredComplaintsCsv } from '../../lib/complaints-csv.functions';
import { complaintStatusClass } from '../../lib/status';
import { formatDay } from '../../lib/dates';
import { QueuePestecBadges, useDemoMode } from '../../components/queue-pestec';
import type { ComplaintSummary } from '../../lib/reports.types';

type Who = 'mine' | 'all';
type Sort = 'newest' | 'oldest';
const STATUS_OPTIONS = ['Active', 'Needs attention', 'Open', 'Inspected', 'No Activity', 'Request Sent', 'Closed', 'Archived'] as const;
type Status = (typeof STATUS_OPTIONS)[number];
type ListInput = { who: Who; q: string; status: Status; sort: Sort; page: number };

// Search, filters and paging run on the server, so every complaint is reachable, not just the first page.
const reportsQuery = (input: ListInput) => queryOptions({
  queryKey: ['complaints', 'list', input],
  queryFn: () => listComplaints({ data: input }),
});
export const myAccessQuery = queryOptions({ queryKey: ['supervisors', 'me'], queryFn: () => getMyAccess(), staleTime: 60_000 });

// Filters live in the address (e.g. /?who=all&status=Open&q=mission&page=2), so Back and shared links keep them.
const searchSchema = z.object({
  q: z.string().max(100).optional().catch(undefined),
  status: z.enum(STATUS_OPTIONS).optional().catch(undefined),
  sort: z.enum(['newest', 'oldest']).optional().catch(undefined),
  who: z.enum(['mine', 'all']).optional().catch(undefined),
  page: z.coerce.number().int().min(1).optional().catch(undefined),
});

const toInput = (search: z.infer<typeof searchSchema>): ListInput => ({
  who: search.who ?? 'mine', q: search.q?.trim() ?? '', status: search.status ?? 'Active', sort: search.sort ?? 'newest', page: (search.page ?? 1) - 1,
});

export const Route = createFileRoute('/_app/')({
  validateSearch: search => searchSchema.parse(search),
  head: () => ({ meta: [{ title: 'Complaints · Rat Complaint Reports' }, { name: 'description', content: 'Staff complaint intake and technician activity reports' }] }),
  loaderDeps: ({ search }) => toInput(search),
  loader: ({ context, deps }) => context.queryClient.query(reportsQuery(deps)),
  pendingComponent: LoadingPage,
  component: ComplaintsPage,
});

function LoadingPage() {
  return <div className="space-y-4 sm:space-y-6"><Skeleton className="h-11 w-56 sm:h-12 sm:w-64" /><Skeleton className="h-28 w-full rounded-2xl" /><Skeleton className="h-80 w-full rounded-2xl" /></div>;
}

function ComplaintsPage() {
  const navigate = useNavigate({ from: Route.fullPath });
  const { user } = Route.useRouteContext();
  const search = Route.useSearch();
  const input = toInput(search);
  // Keeps the current rows on screen while the next search or page loads.
  const list = useQuery({ ...reportsQuery(input), placeholderData: keepPreviousData });
  const access = useQuery(myAccessQuery);
  const technicians = useQuery({ queryKey: ['staff', 'technicians'], queryFn: () => listTechnicians() });
  const { recipients, demoMode } = useDemoMode();
  const inspectorNames = useMemo(() => new Map((technicians.data ?? []).map(member => [member.id, member.name || member.email])), [technicians.data]);
  const deliveryOff = recipients.isSuccess && recipients.data.length === 0;
  const isSupervisor = Boolean(access.data?.isSupervisor);
  const statusOptions = STATUS_OPTIONS.filter(option => option !== 'Archived' || isSupervisor || input.status === 'Archived');

  // The search box answers each keystroke; the address (and the server query) follows after a short pause.
  const [draft, setDraft] = useState(input.q);
  useEffect(() => { setDraft(input.q); }, [input.q]);
  useEffect(() => {
    if (draft.trim() === input.q) return;
    const timer = setTimeout(() => setFilters({ q: draft.trim() || undefined }), 300);
    return () => clearTimeout(timer);
  }, [draft]); // eslint-disable-line react-hooks/exhaustive-deps

  // Defaults are left out of the address to keep links short; filter changes go back to page 1 and replace the history entry.
  const setFilters = (patch: z.infer<typeof searchSchema>) => navigate({ search: prev => ({ ...prev, page: undefined, ...patch }), replace: true });
  const setPage = (page: number) => { navigate({ search: prev => ({ ...prev, page: page > 0 ? page + 1 : undefined }) }); window.scrollTo({ top: 0 }); };

  const [exportingCsv, setExportingCsv] = useState(false);

  const handleExportCsv = async () => {
    setExportingCsv(true);
    try {
      const res = await exportFilteredComplaintsCsv({
        data: { who: input.who, q: input.q, status: input.status, sort: input.sort },
      });
      if (!res.count) {
        toast.info('No complaints match the current filters.');
        return;
      }
      const blob = new Blob([res.csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());
      link.href = url;
      link.download = `sf-rodent-complaints-${day}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success(
        res.truncated
          ? `Exported first ${res.count} filtered complaints (privacy-safe, zero complainant PII).`
          : `Exported ${res.count} filtered complaint${res.count === 1 ? '' : 's'} (zero complainant PII).`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not export complaints CSV.');
    } finally {
      setExportingCsv(false);
    }
  };

  return <ReportsPage reports={list.data?.records ?? []} total={list.data?.total ?? 0} page={input.page} pageSize={list.data?.pageSize ?? 25} loading={list.isPending} refreshing={list.isPlaceholderData}
    error={list.isError ? list.error.message : ''} search={draft} status={input.status} statusOptions={statusOptions} sort={input.sort} who={input.who} userId={user.id}
    inspectorNames={inspectorNames} deliveryOff={deliveryOff} demoMode={demoMode} exportingCsv={exportingCsv}
    onSettings={() => navigate({ to: '/settings' })}
    onExportCsv={() => void handleExportCsv()}
    onImportCsv={() => navigate({ to: '/complaints/import' })}
    setSearch={setDraft}
    setStatus={value => setFilters({ status: value === 'Active' ? undefined : value })}
    setSort={value => setFilters({ sort: value === 'newest' ? undefined : value })}
    setWho={value => setFilters({ who: value === 'mine' ? undefined : value })}
    clearFilters={() => { setDraft(''); setFilters({ q: undefined, status: undefined }); }}
    setPage={setPage}
    onOpen={id => navigate({ to: '/complaints/$id', params: { id } })}
    onNew={() => navigate({ to: '/complaints/new' })} />;
}

function ReportsPage({ reports, total, page, pageSize, loading, refreshing, error, search, status, statusOptions, sort, who, userId, inspectorNames, deliveryOff, demoMode, exportingCsv, onSettings, onExportCsv, onImportCsv, setSearch, setStatus, setSort, setWho, clearFilters, setPage, onOpen, onNew }: {
  reports: ComplaintSummary[]; total: number; page: number; pageSize: number; loading: boolean; refreshing: boolean; error: string;
  search: string; status: Status; statusOptions: readonly Status[]; sort: Sort; who: Who; userId: string;
  inspectorNames: Map<string, string>; deliveryOff: boolean; demoMode: boolean; exportingCsv: boolean;
  onSettings: () => void; onExportCsv: () => void; onImportCsv: () => void;
  setSearch: (value: string) => void; setStatus: (value: Status) => void; setSort: (value: Sort) => void; setWho: (value: Who) => void;
  clearFilters: () => void; setPage: (page: number) => void; onOpen: (id: string) => void; onNew: () => void;
}) {
  const hasFilters = Boolean(search.trim()) || status !== 'Active';
  const first = total ? page * pageSize + 1 : 0;
  const last = Math.min(total, page * pageSize + reports.length);
  const lastPage = Math.max(0, Math.ceil(total / pageSize) - 1);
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
        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:gap-3">
          <WhoToggle who={who} setWho={setWho} />
          <Button variant="outline" onClick={onImportCsv} className="h-11">
            <Upload className="mr-2 h-4 w-4" aria-hidden="true" />
            Import CSV
          </Button>
          <Button variant="outline" onClick={onExportCsv} disabled={exportingCsv || loading || total === 0} className="h-11">
            {exportingCsv ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="mr-2 h-4 w-4" aria-hidden="true" />
            )}
            Export CSV
          </Button>
          <Button onClick={onNew} className="hidden h-11 sm:inline-flex"><FilePlus2 className="mr-2 h-4 w-4" aria-hidden="true" />New complaint</Button>
        </div>
      </div>
      <section className="grid grid-cols-2 gap-2 rounded-2xl border bg-card p-3 shadow-sm sm:grid-cols-[minmax(220px,1fr)_200px_180px] sm:gap-3 sm:p-5">
        <label className="relative col-span-2 sm:col-span-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input className="h-11 pl-9 sm:h-10" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search ID, address, ZIP, facility…" aria-label="Search complaints" /></label>
        <label className="relative"><span className="sr-only">Status</span><select value={status} onChange={event => setStatus(event.target.value as Status)} className={selectClass}>{statusOptions.map(option => <option key={option}>{option}</option>)}</select><ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /></label>
        <label className="relative"><span className="sr-only">Sort</span><select value={sort} onChange={event => setSort(event.target.value as Sort)} className={selectClass}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select><ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /></label>
      </section>
      <section className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 sm:px-5 sm:py-4"><div><h2 className="hidden font-semibold sm:block">{who === 'mine' ? 'Assigned to you' : 'All complaints'}</h2><p aria-live="polite" className="text-xs text-muted-foreground sm:mt-0.5">{refreshing ? 'Updating…' : `${total} complaint${total === 1 ? '' : 's'}${who === 'mine' ? ' assigned to you' : ''}${total > pageSize ? ` · showing ${first}–${last}` : ''}`}</p></div><Badge variant="secondary">{status === 'Active' ? 'Active' : status}</Badge></div>
        {error ? (
          <EmptyState title="Could not load complaints" body={error} action={<Button className="mt-5 h-11" variant="outline" onClick={() => window.location.reload()}>Try again</Button>} />
        ) : loading ? (
          <div className="space-y-3 p-4 sm:p-5">{[0, 1, 2].map(index => <Skeleton key={index} className="h-14 w-full" />)}</div>
        ) : reports.length === 0 ? (
          who === 'mine' && !hasFilters
            ? <EmptyState title="Nothing assigned to you" body="Complaints assigned to you show up here." action={<Button className="mt-5 h-11" onClick={() => setWho('all')}>Show all complaints</Button>} />
            : hasFilters
              ? <EmptyState title="No matching complaints" body="Try changing the search or status filter." action={<div className="mt-5 flex flex-wrap justify-center gap-2"><Button className="h-11" variant="outline" onClick={clearFilters}>Clear filters</Button>{who === 'mine' && <Button className="h-11" variant="outline" onClick={() => setWho('all')}>Show all complaints</Button>}</div>} />
              : who === 'mine'
                ? <EmptyState title="No active complaints assigned to you" body="Your assigned complaints are archived." action={<Button className="mt-5 h-11" onClick={() => setWho('all')}>Show all complaints</Button>} />
                : <EmptyState title="No active complaints yet" body="Enter an HHP complaint to start the queue. A technician can then add field observations and send activity to Pestec." action={<Button className="mt-5 h-11" onClick={onNew}><FilePlus2 className="mr-2 h-4 w-4" />Create first complaint</Button>} />
        ) : (
          <div className={`overflow-x-auto transition-opacity ${refreshing ? 'opacity-60' : ''}`}>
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
        {total > pageSize && (
          <nav aria-label="Complaint pages" className="flex items-center justify-between gap-3 border-t px-4 py-3 sm:px-5">
            <Button variant="outline" className="h-11 sm:h-10" onClick={() => setPage(page - 1)} disabled={page <= 0 || refreshing}><ChevronLeft className="mr-1 h-4 w-4" />Previous</Button>
            <p className="text-sm text-muted-foreground">Page {page + 1} of {lastPage + 1}</p>
            <Button variant="outline" className="h-11 sm:h-10" onClick={() => setPage(page + 1)} disabled={page >= lastPage || refreshing}>Next<ChevronRight className="ml-1 h-4 w-4" /></Button>
          </nav>
        )}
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
