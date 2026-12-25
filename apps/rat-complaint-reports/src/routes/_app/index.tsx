import { useEffect, useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { keepPreviousData, queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@project/components/ui/alert-dialog';
import { Button } from '@project/components/ui/button';
import { Badge } from '@project/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@project/components/ui/dropdown-menu';
import { Checkbox } from '@project/components/ui/checkbox';
import { Input } from '@project/components/ui/input';
import { Skeleton } from '@project/components/ui/skeleton';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Download,
  FilePlus2,
  FlaskConical,
  Loader2,
  Mail,
  MapPin,
  MoreHorizontal,
  Search,
  Upload,
  UserCheck,
  UserRound,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { bulkReassignComplaints, getMyAccess, listComplaints, listTechnicians } from '../../lib/reports.functions';
import { exportFilteredComplaintsCsv } from '../../lib/complaints-csv.functions';
import { getRequestsWithoutComplaint } from '../../lib/pestec-dashboard.functions';
import { listQueueMap } from '../../lib/queue-map.functions';
import { withoutComplaintText } from '../../lib/attention';
import {
  ariaSortForColumn,
  complaintNeedsPin,
  hasActiveQueueFilters,
  nextColumnSort,
  pruneSelectionToPage,
  QUEUE_DATE_RANGE_LABELS,
  QUEUE_DATE_RANGES,
  QUEUE_LEGACY_SORTS,
  QUEUE_SORT_DIRS,
  QUEUE_SORT_FIELDS,
  resolveQueueSort,
  toggleSelectAllOnPage,
  toggleSelectedId,
  type QueueDateRange,
  type QueueLegacySort,
  type QueueSortDir,
  type QueueSortField,
  type ResolvedQueueSort,
} from '../../lib/queue-triage';
import { complaintStatusLabel, complaintStatusTone } from '../../lib/status';
import { saveCsv } from '../../lib/csv-file';
import { formatDay } from '../../lib/dates';
import { QueueMap } from '../../components/QueueMap';
import { QueuePestecBadges, useDemoMode } from '../../components/queue-pestec';
import type { ComplaintSummary, TeamMember } from '../../lib/reports.types';

type Who = 'mine' | 'all';
const STATUS_OPTIONS = ['Active', 'Needs attention', 'Open', 'Inspected', 'No Activity', 'Request Sent', 'Closed', 'Active and closed', 'Archived'] as const;
type Status = (typeof STATUS_OPTIONS)[number];

type ListInput = {
  who: Who;
  q: string;
  status: Status;
  sort: QueueLegacySort;
  sortBy?: QueueSortField;
  sortDir?: QueueSortDir;
  inspectorId?: string;
  dateRange: QueueDateRange;
  needsPinOnly: boolean;
  page: number;
};

// Search, filters and paging run on the server, so every complaint is reachable, not just the first page.
const reportsQuery = (input: ListInput) => queryOptions({
  queryKey: ['complaints', 'list', input],
  queryFn: () => listComplaints({ data: input }),
  staleTime: 30_000,
});
export const myAccessQuery = queryOptions({ queryKey: ['supervisors', 'me'], queryFn: () => getMyAccess(), staleTime: 60_000 });

const needsPinSearchSchema = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .transform(value => (value === true || value === 'true' || value === '1' ? true : undefined))
  .optional()
  .catch(undefined);

// Filters live in the address (e.g. /?who=all&status=Open&dateRange=30&needsPin=true), so Back and shared links keep them.
const searchSchema = z.object({
  q: z.string().max(100).optional().catch(undefined),
  status: z.enum(STATUS_OPTIONS).optional().catch(undefined),
  sort: z.enum(QUEUE_LEGACY_SORTS).optional().catch(undefined),
  sortBy: z.enum(QUEUE_SORT_FIELDS).optional().catch(undefined),
  sortDir: z.enum(QUEUE_SORT_DIRS).optional().catch(undefined),
  who: z.enum(['mine', 'all']).optional().catch(undefined),
  view: z.literal('map').optional().catch(undefined),
  inspectorId: z.string().max(80).optional().catch(undefined),
  dateRange: z.enum(QUEUE_DATE_RANGES).optional().catch(undefined),
  needsPin: needsPinSearchSchema,
  page: z.coerce.number().int().min(1).optional().catch(undefined),
});

type QueueSearch = z.infer<typeof searchSchema>;

const toInput = (search: QueueSearch): ListInput => ({
  who: search.who ?? 'mine',
  q: search.q?.trim() ?? '',
  status: search.status ?? 'Active',
  sort: search.sort ?? 'newest',
  sortBy: search.sortBy,
  sortDir: search.sortDir,
  inspectorId: search.inspectorId?.trim() || undefined,
  dateRange: search.dateRange ?? 'all',
  needsPinOnly: Boolean(search.needsPin),
  page: (search.page ?? 1) - 1,
});

const SORT_DROPDOWN_OPTIONS: Array<{ value: string; label: string; sortBy: QueueSortField; sortDir: QueueSortDir }> = [
  { value: 'dateReceived:desc', label: 'Received: Newest first', sortBy: 'dateReceived', sortDir: 'desc' },
  { value: 'dateReceived:asc', label: 'Received: Oldest first', sortBy: 'dateReceived', sortDir: 'asc' },
  { value: 'complaintId:asc', label: 'Complaint ID (A to Z)', sortBy: 'complaintId', sortDir: 'asc' },
  { value: 'complaintId:desc', label: 'Complaint ID (Z to A)', sortBy: 'complaintId', sortDir: 'desc' },
  { value: 'address:asc', label: 'Location (A to Z)', sortBy: 'address', sortDir: 'asc' },
  { value: 'address:desc', label: 'Location (Z to A)', sortBy: 'address', sortDir: 'desc' },
  { value: 'status:asc', label: 'Status (A to Z)', sortBy: 'status', sortDir: 'asc' },
  { value: 'status:desc', label: 'Status (Z to A)', sortBy: 'status', sortDir: 'desc' },
];

export const Route = createFileRoute('/_app/')({
  validateSearch: search => searchSchema.parse(search),
  head: () => ({ meta: [{ title: 'Complaints · SF Vector Activity and Treatment Tracker' }, { name: 'description', content: 'Staff complaint intake and technician activity reports' }] }),
  loaderDeps: ({ search }) => ({ input: toInput(search), view: search.view }),
  loader: async ({ context, deps }) => {
    const tasks: Array<Promise<unknown>> = [
      context.queryClient.query(reportsQuery(deps.input)),
      context.queryClient.query(myAccessQuery),
      context.queryClient.query({ queryKey: ['staff', 'technicians'], queryFn: () => listTechnicians(), staleTime: 30_000 }),
    ];
    if (deps.input.status === 'Needs attention') {
      tasks.push(context.queryClient.query({ queryKey: ['review', 'withoutComplaint'], queryFn: () => getRequestsWithoutComplaint(), staleTime: 30_000 }));
    }
    if (deps.view === 'map') {
      const mapFilters = {
        who: deps.input.who,
        q: deps.input.q,
        status: deps.input.status === 'Active' ? 'Open' : deps.input.status,
        inspectorId: deps.input.inspectorId,
        dateRange: deps.input.dateRange,
        needsPinOnly: deps.input.needsPinOnly,
      };
      tasks.push(context.queryClient.query({ queryKey: ['complaints', 'map', mapFilters], queryFn: () => listQueueMap({ data: mapFilters }) }));
    }
    await Promise.all(tasks.map(task => task.catch(() => undefined)));
  },
  pendingComponent: LoadingPage,
  component: ComplaintsPage,
});

function LoadingPage() {
  return <div className="space-y-4 sm:space-y-6"><Skeleton className="h-11 w-56 sm:h-12 sm:w-64" /><Skeleton className="h-28 w-full rounded-2xl" /><Skeleton className="h-80 w-full rounded-2xl" /></div>;
}

function ComplaintsPage() {
  const navigate = useNavigate({ from: Route.fullPath });
  const queryClient = useQueryClient();
  const { user } = Route.useRouteContext();
  const search = Route.useSearch();
  const input = toInput(search);
  const activeSort = resolveQueueSort({ sort: input.sort, sortBy: input.sortBy, sortDir: input.sortDir });

  // Keeps the current rows on screen while the next search or page loads.
  const list = useQuery({ ...reportsQuery(input), placeholderData: keepPreviousData });
  // Sending, saving and deleting a request refresh `review`. Always stale, so anything else done on another page shows on return.
  const withoutComplaint = useQuery({ queryKey: ['review', 'withoutComplaint'], queryFn: () => getRequestsWithoutComplaint(), enabled: input.status === 'Needs attention', staleTime: 30_000 });
  // Trying again sets a count that never loaded back to pending, so the message stays up until there is an answer.
  const countFailed = input.status === 'Needs attention' && (withoutComplaint.isError || (withoutComplaint.isPending && withoutComplaint.errorUpdateCount > 0));
  const checkAgain = async () => {
    if (withoutComplaint.isFetching) return;
    const { isSuccess, data } = await withoutComplaint.refetch();
    // Otherwise the message would just disappear.
    if (isSuccess && data.count === 0) toast.success('No requests without a complaint need attention.');
  };
  const access = useQuery(myAccessQuery);
  const techniciansQuery = useQuery({ queryKey: ['staff', 'technicians'], queryFn: () => listTechnicians(), staleTime: 30_000 });
  const technicians = techniciansQuery.data ?? [];
  const { recipients, demoMode } = useDemoMode();
  const inspectorNames = useMemo(() => new Map(technicians.map(member => [member.id, member.name || member.email])), [technicians]);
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
  const setFilters = (patch: Partial<QueueSearch>) => navigate({ search: prev => ({ ...prev, page: undefined, ...patch }), replace: true });
  const setPage = (page: number) => { navigate({ search: prev => ({ ...prev, page: page > 0 ? page + 1 : undefined }) }); window.scrollTo({ top: 0 }); };

  const applySort = (next: ResolvedQueueSort) => {
    if (next.sortBy === 'dateReceived' && next.sortDir === 'desc') {
      setFilters({ sort: undefined, sortBy: undefined, sortDir: undefined });
      return;
    }
    setFilters({ sort: undefined, sortBy: next.sortBy, sortDir: next.sortDir });
  };

  const reports = list.data?.records ?? [];
  const canBulkReassign = isSupervisor && input.status !== 'Archived';
  const selectablePageIds = useMemo(
    () => (canBulkReassign ? reports.filter(report => !report.archived).map(report => report.id) : []),
    [canBulkReassign, reports],
  );

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [targetInspectorId, setTargetInspectorId] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Drop selections for complaints no longer visible on the current page.
  useEffect(() => {
    setSelectedIds(prev => {
      const pruned = pruneSelectionToPage(prev, selectablePageIds);
      return pruned.size === prev.size ? prev : pruned;
    });
  }, [selectablePageIds]);

  const bulkReassign = useMutation({
    mutationFn: (payload: { complaintIds: string[]; assignedInspectorId: string }) =>
      bulkReassignComplaints({ data: payload }),
    onSuccess: async (result, variables) => {
      const targetName = inspectorNames.get(variables.assignedInspectorId) ?? 'selected inspector';
      setSelectedIds(new Set());
      setTargetInspectorId('');
      setConfirmOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['complaints'] });
      if (result.updatedCount === 0 && result.skippedArchivedCount > 0) {
        toast.info(
          `Skipped ${result.skippedArchivedCount} archived complaint${result.skippedArchivedCount === 1 ? '' : 's'}. No active complaints were reassigned.`,
        );
      } else if (result.skippedArchivedCount > 0) {
        toast.success(
          `Reassigned ${result.updatedCount} complaint${result.updatedCount === 1 ? '' : 's'} to ${targetName}. Skipped ${result.skippedArchivedCount} archived.`,
        );
      } else {
        toast.success(
          `Reassigned ${result.updatedCount} complaint${result.updatedCount === 1 ? '' : 's'} to ${targetName}.`,
        );
      }
    },
    onError: error => {
      setConfirmOpen(false);
      toast.error(error instanceof Error ? error.message : 'Could not reassign selected complaints.');
    },
  });

  const [exportingCsv, setExportingCsv] = useState(false);

  const handleExportCsv = async () => {
    setExportingCsv(true);
    try {
      const res = await exportFilteredComplaintsCsv({
        data: {
          who: input.who,
          q: input.q,
          status: input.status,
          sort: input.sort,
          sortBy: input.sortBy,
          sortDir: input.sortDir,
          inspectorId: input.inspectorId,
          dateRange: input.dateRange,
          needsPinOnly: input.needsPinOnly,
        },
      });
      if (!res.count) {
        toast.info('No complaints match the current filters.');
        return;
      }
      saveCsv('sf-rodent-complaints', res.csv);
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

  return (
    <>
      <ReportsPage
        reports={reports}
        total={list.data?.total ?? 0}
        // The server opens the last page when the address asks for one past the end.
        page={list.data?.page ?? input.page}
        pageSize={list.data?.pageSize ?? 25}
        loading={list.isPending}
        refreshing={list.isPlaceholderData}
        error={list.isError ? list.error.message : ''}
        search={draft}
        status={input.status}
        statusOptions={statusOptions}
        activeSort={activeSort}
        who={input.who}
        mapFilters={search.view === 'map' ? { who: input.who, q: input.q, status: input.status, inspectorId: input.inspectorId, dateRange: input.dateRange, needsPinOnly: input.needsPinOnly } : null}
        // The map opens on open complaints. The list goes back to all active ones.
        setMapView={on => setFilters(on
          ? { view: 'map', status: input.status === 'Active' ? 'Open' : search.status }
          : { view: undefined, status: input.status === 'Open' ? undefined : search.status })}
        inspectorId={input.inspectorId ?? ''}
        dateRange={input.dateRange}
        needsPinOnly={input.needsPinOnly}
        userId={user.id}
        technicians={technicians}
        inspectorNames={inspectorNames}
        isSupervisor={isSupervisor}
        canBulkReassign={canBulkReassign}
        selectablePageIds={selectablePageIds}
        selectedIds={selectedIds}
        targetInspectorId={targetInspectorId}
        reassigning={bulkReassign.isPending}
        deliveryOff={deliveryOff}
        withoutComplaint={input.status === 'Needs attention' && !countFailed ? withoutComplaint.data?.count ?? 0 : 0}
        countFailed={countFailed}
        checkingCount={withoutComplaint.isFetching}
        onCheckAgain={() => void checkAgain()}
        demoMode={demoMode}
        exportingCsv={exportingCsv}
        onSettings={() => navigate({ to: '/settings' })}
        onExportCsv={() => void handleExportCsv()}
        onImportCsv={() => navigate({ to: '/complaints/import' })}
        setSearch={setDraft}
        setStatus={value => setFilters({ status: value === 'Active' ? undefined : value })}
        onSortChange={applySort}
        onSortColumn={column => applySort(nextColumnSort(activeSort, column))}
        setWho={value => setFilters({
          who: value === 'mine' ? undefined : value,
          inspectorId: undefined,
        })}
        setInspectorId={value => setFilters({
          inspectorId: value || undefined,
          who: value ? 'all' : input.who === 'mine' ? undefined : input.who,
        })}
        setDateRange={value => setFilters({ dateRange: value === 'all' ? undefined : value })}
        setNeedsPinOnly={value => setFilters({ needsPin: value ? true : undefined })}
        clearFilters={() => {
          setDraft('');
          setFilters({
            q: undefined,
            status: undefined,
            inspectorId: undefined,
            dateRange: undefined,
            needsPin: undefined,
          });
        }}
        setPage={setPage}
        onToggleRow={id => setSelectedIds(prev => toggleSelectedId(prev, id))}
        onToggleAll={() => setSelectedIds(prev => toggleSelectAllOnPage(prev, selectablePageIds))}
        onClearSelection={() => setSelectedIds(new Set())}
        setTargetInspectorId={setTargetInspectorId}
        onRequestBulkReassign={() => setConfirmOpen(true)}
        onOpen={id => navigate({ to: '/complaints/$id', params: { id } })}
        onNew={() => navigate({ to: '/complaints/new' })}
      />

      <AlertDialog open={confirmOpen} onOpenChange={open => { if (!bulkReassign.isPending) setConfirmOpen(open); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Reassign {selectedIds.size} complaint{selectedIds.size === 1 ? '' : 's'}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Assign {selectedIds.size} selected complaint{selectedIds.size === 1 ? '' : 's'} to{' '}
              {inspectorNames.get(targetInspectorId) ?? 'the selected inspector'} and set Date Assigned to today. Archived complaints are skipped automatically.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-0">
            <AlertDialogCancel className="h-11" disabled={bulkReassign.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="h-11"
              disabled={bulkReassign.isPending || !targetInspectorId || selectedIds.size === 0}
              onClick={event => {
                event.preventDefault();
                if (!targetInspectorId || selectedIds.size === 0) return;
                bulkReassign.mutate({
                  complaintIds: [...selectedIds],
                  assignedInspectorId: targetInspectorId,
                });
              }}
            >
              {bulkReassign.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                  Reassigning...
                </>
              ) : (
                `Reassign ${selectedIds.size} complaint${selectedIds.size === 1 ? '' : 's'}`
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function ReportsPage({
  reports,
  total,
  page,
  pageSize,
  loading,
  refreshing,
  error,
  search,
  status,
  statusOptions,
  activeSort,
  who,
  inspectorId,
  dateRange,
  needsPinOnly,
  userId,
  technicians,
  inspectorNames,
  isSupervisor,
  canBulkReassign,
  selectablePageIds,
  selectedIds,
  targetInspectorId,
  reassigning,
  deliveryOff,
  withoutComplaint,
  countFailed,
  checkingCount,
  onCheckAgain,
  demoMode,
  exportingCsv,
  onSettings,
  onExportCsv,
  onImportCsv,
  setSearch,
  setStatus,
  onSortChange,
  onSortColumn,
  mapFilters,
  setMapView,
  setWho,
  setInspectorId,
  setDateRange,
  setNeedsPinOnly,
  clearFilters,
  setPage,
  onToggleRow,
  onToggleAll,
  onClearSelection,
  setTargetInspectorId,
  onRequestBulkReassign,
  onOpen,
  onNew,
}: {
  reports: ComplaintSummary[];
  total: number;
  page: number;
  pageSize: number;
  loading: boolean;
  refreshing: boolean;
  error: string;
  search: string;
  status: Status;
  statusOptions: readonly Status[];
  activeSort: ResolvedQueueSort;
  who: Who;
  inspectorId: string;
  dateRange: QueueDateRange;
  needsPinOnly: boolean;
  userId: string;
  technicians: TeamMember[];
  inspectorNames: Map<string, string>;
  isSupervisor: boolean;
  canBulkReassign: boolean;
  selectablePageIds: string[];
  selectedIds: Set<string>;
  targetInspectorId: string;
  reassigning: boolean;
  deliveryOff: boolean;
  withoutComplaint: number;
  countFailed: boolean;
  checkingCount: boolean;
  onCheckAgain: () => void;
  demoMode: boolean;
  exportingCsv: boolean;
  onSettings: () => void;
  onExportCsv: () => void;
  onImportCsv: () => void;
  setSearch: (value: string) => void;
  setStatus: (value: Status) => void;
  onSortChange: (value: ResolvedQueueSort) => void;
  onSortColumn: (column: QueueSortField) => void;
  mapFilters: ComponentProps<typeof QueueMap>['filters'] | null;
  setMapView: (on: boolean) => void;
  setWho: (value: Who) => void;
  setInspectorId: (value: string) => void;
  setDateRange: (value: QueueDateRange) => void;
  setNeedsPinOnly: (value: boolean) => void;
  clearFilters: () => void;
  setPage: (page: number) => void;
  onToggleRow: (id: string) => void;
  onToggleAll: () => void;
  onClearSelection: () => void;
  setTargetInspectorId: (value: string) => void;
  onRequestBulkReassign: () => void;
  onOpen: (id: string) => void;
  onNew: () => void;
}) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  // Search stays in view, so the button counts only what it hides.
  const foldedCount = [status !== 'Active', inspectorId, dateRange !== 'all', needsPinOnly].filter(Boolean).length;
  const hasFilters = hasActiveQueueFilters({ q: search, status, inspectorId, dateRange, needsPinOnly });
  const first = total ? page * pageSize + 1 : 0;
  const last = Math.min(total, page * pageSize + reports.length);
  const lastPage = Math.max(0, Math.ceil(total / pageSize) - 1);
  const selectClass = 'h-11 w-full rounded-md border border-input bg-background px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:text-sm';
  const activeSortValue = `${activeSort.sortBy}:${activeSort.sortDir}`;

  const selectedCount = selectedIds.size;
  const allOnPageSelected = selectablePageIds.length > 0 && selectablePageIds.every(id => selectedIds.has(id));
  const someOnPageSelected = selectablePageIds.some(id => selectedIds.has(id));

  const headingText = inspectorId
    ? inspectorId === userId
      ? 'Assigned to you'
      : `Assigned to ${inspectorNames.get(inspectorId) ?? 'selected inspector'}`
    : who === 'mine'
      ? 'Assigned to you'
      : 'All complaints';

  const summarySuffix = inspectorId
    ? inspectorId === userId
      ? ' assigned to you'
      : ` assigned to ${inspectorNames.get(inspectorId) ?? 'selected inspector'}`
    : who === 'mine'
      ? ' assigned to you'
      : '';

  const viewToggle = <Toggle label="View" options={VIEW_OPTIONS} value={mapFilters ? 'map' : 'list'} onChange={value => setMapView(value === 'map')} />;

  return (
    <div className="space-y-4 sm:space-y-7">
      {/* Phones show only the Test mode pill in the header. */}
      {demoMode && (
        <div role="status" className="hidden flex-wrap items-center justify-between gap-3 rounded-xl border border-accent bg-accent/60 p-4 text-sm text-accent-foreground sm:flex">
          <p className="flex items-start gap-2.5 font-medium"><FlaskConical className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />Test mode: baiting request emails go to a test address, not to Pestec.</p>
          <Button asChild variant="outline" size="sm" className="h-11 bg-card"><Link to="/settings">Open Settings</Link></Button>
        </div>
      )}
      <div className="flex flex-col gap-3 max-sm:!mt-0 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-semibold tracking-tight sm:text-3xl">Complaints</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Toggle label="Whose complaints" options={WHO_OPTIONS} value={inspectorId ? 'all' : who} onChange={setWho} />
          <div className="hidden sm:block">{viewToggle}</div>
          <Button onClick={onNew} className="h-11 sm:hidden"><FilePlus2 aria-hidden="true" />New complaint</Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" className="h-11 w-11 sm:hidden" aria-label="Import or export"><MoreHorizontal aria-hidden="true" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-48">
              <DropdownMenuItem className="min-h-11 px-3 focus:bg-muted focus:text-foreground" onSelect={onImportCsv}><Upload aria-hidden="true" />Import CSV</DropdownMenuItem>
              <DropdownMenuItem className="min-h-11 px-3 focus:bg-muted focus:text-foreground" disabled={exportingCsv || loading || total === 0} onSelect={onExportCsv}><Download aria-hidden="true" />{exportingCsv ? 'Exporting…' : 'Export CSV'}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="outline" onClick={onImportCsv} className="hidden h-11 sm:inline-flex">
            <Upload aria-hidden="true" />
            Import CSV
          </Button>
          <Button variant="outline" onClick={onExportCsv} disabled={exportingCsv || loading || total === 0} className="hidden h-11 sm:inline-flex">
            {exportingCsv ? (
              <Loader2 className="animate-spin" aria-hidden="true" />
            ) : (
              <Download aria-hidden="true" />
            )}
            Export CSV
          </Button>
          <Button onClick={onNew} className="hidden h-11 sm:inline-flex"><FilePlus2 aria-hidden="true" />New complaint</Button>
        </div>
      </div>

      <section aria-label="Filter complaints" className="space-y-3 rounded-2xl border bg-card p-3 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <label className="relative min-w-[160px] flex-1 sm:min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              className="h-11 pl-9 text-base sm:text-sm"
              value={search}
              onChange={event => setSearch(event.target.value)}
              placeholder="Search ID, address, ZIP, facility..."
              aria-label="Search complaints"
            />
          </label>
          <Button type="button" variant="outline" aria-expanded={filtersOpen} aria-controls="queue-filters" onClick={() => setFiltersOpen(open => !open)} className="h-11 px-3 sm:hidden">
            Filters{foldedCount > 0 && ` (${foldedCount})`}
            <ChevronDown className={`ml-1.5 h-4 w-4 ${filtersOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
          </Button>
          <button
            type="button"
            aria-pressed={needsPinOnly}
            onClick={() => setNeedsPinOnly(!needsPinOnly)}
            className={`${filtersOpen ? 'inline-flex' : 'hidden sm:inline-flex'} h-11 items-center gap-2 rounded-md border px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
              needsPinOnly
                ? 'border-primary bg-secondary text-secondary-foreground'
                : 'border-input bg-background text-foreground hover:bg-muted/60'
            }`}
          >
            <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Needs Pin only</span>
          </button>
          {hasFilters && (
            <Button type="button" variant="ghost" onClick={clearFilters} className="h-11 px-3 text-muted-foreground hover:text-foreground">
              <X className="mr-1.5 h-4 w-4" aria-hidden="true" />
              Clear filters
            </Button>
          )}
        </div>

        <div id="queue-filters" className={`${filtersOpen ? 'grid' : 'hidden sm:grid'} grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 sm:gap-3`}>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">Status</span>
            <select
              value={status}
              onChange={event => setStatus(event.target.value as Status)}
              className={selectClass}
            >
              {statusOptions.map(option => <option key={option} value={option}>{complaintStatusLabel(option)}</option>)}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">Inspector</span>
            <select
              value={inspectorId}
              onChange={event => setInspectorId(event.target.value)}
              className={selectClass}
            >
              <option value="">All inspectors</option>
              {technicians.map(member => (
                <option key={member.id} value={member.id}>
                  {(member.name || member.email)}{member.id === userId ? ' (You)' : ''}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">Date received</span>
            <select
              value={dateRange}
              onChange={event => setDateRange(event.target.value as QueueDateRange)}
              className={selectClass}
            >
              {QUEUE_DATE_RANGES.map(range => (
                <option key={range} value={range}>{QUEUE_DATE_RANGE_LABELS[range]}</option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">Sort order</span>
            <select
              value={activeSortValue}
              onChange={event => {
                const matched = SORT_DROPDOWN_OPTIONS.find(option => option.value === event.target.value);
                if (matched) onSortChange({ sortBy: matched.sortBy, sortDir: matched.sortDir });
              }}
              className={selectClass}
            >
              {SORT_DROPDOWN_OPTIONS.map(option => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {countFailed && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4 text-sm">
          <p role="alert">Couldn’t check for requests with no complaint. Some may need attention.</p>
          {/* Not disabled while checking, so the keyboard keeps its place. */}
          <Button type="button" variant="outline" className="h-11" aria-disabled={checkingCount} onClick={onCheckAgain}>{checkingCount ? 'Checking…' : 'Try again'}</Button>
        </div>
      )}

      {/* Outside the list's card: the number ignores the filters. */}
      {withoutComplaint > 0 && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/80 bg-accent/35 p-4 text-sm text-accent-foreground">
          <div>
            <p className="font-medium">{withoutComplaintText(withoutComplaint)}</p>
            <p className="mt-0.5 text-xs">Counted across all requests, whatever the filters. Look under Awaiting Pestec, Not finished and To review.</p>
          </div>
          <Button asChild variant="outline" size="sm" className="h-11 bg-card"><Link to="/pestec">See Pestec results</Link></Button>
        </div>
      )}

      <section className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b px-4 py-2 sm:px-5 sm:py-4">
          <div className="min-w-0">
            <h2 className="hidden font-semibold sm:block">{headingText}</h2>
            <p aria-live="polite" className="text-xs text-muted-foreground sm:mt-0.5">
              {refreshing
                ? 'Updating...'
                : loading ? 'Loading complaints...'
                : error ? 'Complaints did not load'
                : `${total} complaint${total === 1 ? '' : 's'}${summarySuffix}${total > pageSize && !mapFilters ? ` · showing ${first} to ${last}` : ''}`}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {dateRange !== 'all' && <Badge tone="plain">{QUEUE_DATE_RANGE_LABELS[dateRange]}</Badge>}
            {needsPinOnly && <Badge tone="plain">Needs Pin</Badge>}
            <Badge tone="plain" className={status === 'Active' ? 'hidden sm:inline-flex' : ''}>{complaintStatusLabel(status)}</Badge>
            <div className="sm:hidden">{viewToggle}</div>
          </div>
        </div>

        {canBulkReassign && selectedCount > 0 && !mapFilters && (
          <div
            role="region"
            aria-label="Bulk reassign complaints"
            className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b bg-secondary px-4 py-3 text-secondary-foreground shadow-sm sm:px-5"
          >
            <div className="flex items-center gap-3">
              <p aria-live="polite" className="flex items-center gap-2 text-sm font-semibold">
                <UserCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{selectedCount} complaint{selectedCount === 1 ? '' : 's'} selected</span>
              </p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onClearSelection}
                disabled={reassigning}
                className="h-11 px-3 text-secondary-foreground hover:bg-background/60"
              >
                Clear
              </Button>
            </div>
            <div className="flex flex-1 flex-wrap items-center justify-end gap-2 sm:flex-none">
              <label className="relative min-w-[200px] flex-1 sm:w-56 sm:flex-none">
                <span className="sr-only">Target inspector for bulk reassign</span>
                <select
                  aria-label="Target inspector for bulk reassign"
                  value={targetInspectorId}
                  onChange={event => setTargetInspectorId(event.target.value)}
                  disabled={reassigning}
                  className={selectClass}
                >
                  <option value="">Choose inspector...</option>
                  {technicians.map(member => (
                    <option key={member.id} value={member.id}>
                      {(member.name || member.email)}{member.id === userId ? ' (You)' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <Button
                type="button"
                className="h-11"
                disabled={!targetInspectorId || reassigning}
                onClick={onRequestBulkReassign}
              >
                {reassigning ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                    Reassigning...
                  </>
                ) : (
                  `Reassign ${selectedCount} complaint${selectedCount === 1 ? '' : 's'}`
                )}
              </Button>
            </div>
          </div>
        )}

        {error ? (
          <EmptyState title="Could not load complaints" body={error} action={<Button className="mt-5 h-11" variant="outline" onClick={() => window.location.reload()}>Try again</Button>} />
        ) : loading ? (
          <div className="space-y-3 p-4 sm:p-5">{[0, 1, 2].map(index => <Skeleton key={index} className="h-14 w-full" />)}</div>
        ) : mapFilters ? (
          <QueueMap filters={mapFilters} />
        ) : reports.length === 0 ? (
          who === 'mine' && !hasFilters
            ? <EmptyState title="No active complaints assigned to you" body="Complaints assigned to you show up here until they are closed." action={<Button className="mt-5 h-11" onClick={() => setWho('all')}>Show all complaints</Button>} />
            : hasFilters
              ? <EmptyState title="No matching complaints" body="Try changing the search, inspector, date range, or status filters." action={<div className="mt-5 flex flex-wrap justify-center gap-2"><Button className="h-11" variant="outline" onClick={clearFilters}>Clear filters</Button>{status === 'Active' && search.trim() && <Button className="h-11" variant="outline" onClick={() => setStatus('Active and closed')}>Search closed complaints too</Button>}{who === 'mine' && <Button className="h-11" variant="outline" onClick={() => setWho('all')}>Show all complaints</Button>}</div>} />
              : who === 'mine'
                ? <EmptyState title="No active complaints assigned to you" body="Yours are closed or archived." action={<Button className="mt-5 h-11" onClick={() => setWho('all')}>Show all complaints</Button>} />
                : <EmptyState title="No active complaints" body="New complaints show up here until they are closed." action={<Button className="mt-5 h-11" onClick={onNew}><FilePlus2 className="mr-2 h-4 w-4" aria-hidden="true" />New complaint</Button>} />
        ) : (
          <div className={`overflow-x-auto transition-opacity ${refreshing ? 'opacity-60' : ''}`}>
            <table className="hidden w-full min-w-[940px] text-left text-sm lg:table">
              <caption className="sr-only">
                Complaints list showing {total} matching complaint{total === 1 ? '' : 's'}
              </caption>
              <thead>
                <tr className="bg-muted/40 text-xs text-muted-foreground">
                  {canBulkReassign && (
                    <th scope="col" className="w-14 px-3 py-2">
                      <label className="inline-flex h-11 w-11 cursor-pointer items-center justify-center">
                        <Checkbox
                          checked={allOnPageSelected ? true : someOnPageSelected ? 'indeterminate' : false}
                          onCheckedChange={() => onToggleAll()}
                          disabled={selectablePageIds.length === 0}
                          aria-label="Select all complaints on this page"
                        />
                      </label>
                    </th>
                  )}
                  <SortableHeader label="Complaint" column="complaintId" activeSort={activeSort} onSort={onSortColumn} />
                  <SortableHeader label="Location" column="address" activeSort={activeSort} onSort={onSortColumn} />
                  <SortableHeader label="Received" column="dateReceived" activeSort={activeSort} onSort={onSortColumn} />
                  <th scope="col" className="px-5 py-3 font-semibold">Type</th>
                  <SortableHeader label="Status" column="status" activeSort={activeSort} onSort={onSortColumn} />
                  <th scope="col" className="px-5 py-3 font-semibold">Pestec</th>
                  <th scope="col" className="px-5 py-3 font-semibold">Inspector</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {reports.map(report => {
                  const isSelected = selectedIds.has(report.id);
                  const needsPin = complaintNeedsPin(report);
                  return (
                    <tr
                      key={report.id}
                      className={`group cursor-pointer transition-colors hover:bg-muted/35 ${isSelected ? 'bg-secondary/50' : ''}`}
                      onClick={() => onOpen(report.id)}
                    >
                      {canBulkReassign && (
                        <td className="px-3 py-2" onClick={event => event.stopPropagation()}>
                          <label className="inline-flex h-11 w-11 cursor-pointer items-center justify-center">
                            <Checkbox
                              checked={isSelected}
                              disabled={report.archived}
                              onCheckedChange={() => onToggleRow(report.id)}
                              aria-label={`Select complaint ${report.complaintId}`}
                            />
                          </label>
                        </td>
                      )}
                      <td className="px-5 py-4">
                        <Link to="/complaints/$id" params={{ id: report.id }} className="block text-left" onClick={event => event.stopPropagation()}>
                          <span className="block font-mono text-xs font-semibold text-primary underline-offset-2 group-hover:underline">{report.complaintId}</span>
                          {report.caseNumber && <span className="mt-1 block text-xs text-muted-foreground">311 {report.caseNumber}</span>}
                        </Link>
                      </td>
                      <td className="px-5 py-4">
                        <span className="block max-w-[260px] truncate font-medium">{report.address || 'Location pending'}</span>
                        <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                          <span>{[report.crossStreet, report.zipCode].filter(Boolean).join(' · ') || report.locationType}</span>
                          {needsPin && (
                            <span className="inline-flex items-center gap-1 rounded bg-accent px-1.5 py-0.5 text-[11px] font-medium text-accent-foreground">
                              <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                              Needs pin
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-5 py-4">{formatDay(report.dateReceived) || '-'}</td>
                      <td className="px-5 py-4">{report.complaintType.split('/').at(-1)?.trim() || '-'}</td>
                      <td className="px-5 py-4"><StatusBadge report={report} /></td>
                      <td className="px-5 py-4"><QueuePestecBadges pestec={report.pestec} empty={<span className="text-muted-foreground">-</span>} /></td>
                      <td className="px-5 py-4"><InspectorName report={report} names={inspectorNames} userId={userId} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <ul className="divide-y lg:hidden">
              {reports.map(report => {
                const isSelected = selectedIds.has(report.id);
                const needsPin = complaintNeedsPin(report);
                return (
                  <li key={report.id} className={`flex items-stretch ${isSelected ? 'bg-secondary/50' : ''}`}>
                    {canBulkReassign && (
                      <label className="flex w-12 shrink-0 cursor-pointer items-center justify-center pl-2">
                        <Checkbox
                          className="h-6 w-6"
                          checked={isSelected}
                          disabled={report.archived}
                          onCheckedChange={() => onToggleRow(report.id)}
                          aria-label={`Select complaint ${report.complaintId}`}
                        />
                      </label>
                    )}
                    <Link to="/complaints/$id" params={{ id: report.id }} className="block min-w-0 flex-1 px-4 py-3.5 text-left transition-colors hover:bg-muted/35 active:bg-muted/50">
                      <span className="flex items-center justify-between gap-3">
                        <span className="font-mono text-xs font-semibold text-primary">{report.complaintId}</span>
                        <StatusBadge report={report} />
                      </span>
                      <span className="mt-1 block font-medium leading-snug">{report.address || 'Location pending'}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        <span>{formatDay(report.dateReceived) || 'No date'}</span>
                        <span aria-hidden="true">·</span>
                        <InspectorName report={report} names={inspectorNames} userId={userId} />
                        {needsPin && (
                          <span className="inline-flex items-center gap-1 rounded bg-accent px-1.5 py-0.5 text-[11px] font-medium text-accent-foreground">
                            <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                            Needs pin
                          </span>
                        )}
                      </span>
                      {report.pestec && (report.pestec.state || report.pestec.unreviewed > 0) && (
                        <span className="mt-2 block"><QueuePestecBadges pestec={report.pestec} /></span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {total > pageSize && !mapFilters && (
          <nav aria-label="Complaint pages" className="flex items-center justify-between gap-3 border-t px-4 py-3 sm:px-5">
            <Button variant="outline" className="h-11" onClick={() => setPage(page - 1)} disabled={page <= 0 || refreshing}><ChevronLeft className="mr-1 h-4 w-4" aria-hidden="true" />Previous</Button>
            <p className="text-sm text-muted-foreground">Page {page + 1} of {lastPage + 1}</p>
            <Button variant="outline" className="h-11" onClick={() => setPage(page + 1)} disabled={page >= lastPage || refreshing}>Next<ChevronRight className="ml-1 h-4 w-4" aria-hidden="true" /></Button>
          </nav>
        )}
      </section>
      {deliveryOff && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/80 bg-accent/35 p-4 text-sm text-accent-foreground">
          <p className="flex items-start gap-3"><Mail className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />Baiting requests can't be emailed to Pestec yet. Add a Pestec address in Settings to turn delivery on.</p>
          <Button variant="outline" size="sm" className="h-11" onClick={onSettings}>Open Settings</Button>
        </div>
      )}
    </div>
  );
}

function SortableHeader({
  label,
  column,
  activeSort,
  onSort,
}: {
  label: string;
  column: QueueSortField;
  activeSort: ResolvedQueueSort;
  onSort: (column: QueueSortField) => void;
}) {
  const sortState = ariaSortForColumn(activeSort, column);
  const isActive = sortState !== 'none';
  return (
    <th scope="col" aria-sort={sortState} className="px-5 py-1.5 font-semibold">
      <button
        type="button"
        onClick={() => onSort(column)}
        className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-sm font-semibold transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
          isActive ? 'text-foreground' : 'text-muted-foreground'
        }`}
      >
        <span>{label}</span>
        {sortState === 'ascending' ? (
          <ArrowUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        ) : sortState === 'descending' ? (
          <ArrowDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <ArrowUpDown className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden="true" />
        )}
      </button>
    </th>
  );
}

type ToggleOption<T extends string> = { value: T; label: string };
const WHO_OPTIONS: Array<ToggleOption<Who>> = [{ value: 'mine', label: 'Mine' }, { value: 'all', label: 'All' }];
const VIEW_OPTIONS: Array<ToggleOption<'list' | 'map'>> = [{ value: 'list', label: 'List' }, { value: 'map', label: 'Map' }];

/** Two options, so a segmented control rather than a menu. */
function Toggle<T extends string>({ label, options, value, onChange }: { label: string; options: Array<ToggleOption<T>>; value: T; onChange: (value: T) => void }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-xl bg-muted/70 p-1">
      {options.map(option => (
        <button key={option.value} type="button" aria-pressed={value === option.value} onClick={() => onChange(option.value)}
          className={`h-11 min-w-[3.75rem] rounded-lg px-3 text-sm font-semibold transition ${value === option.value ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

function EmptyState({ title, body, action }: { title: string; body: string; action: ReactNode }) {
  return <div className="px-6 py-12 text-center sm:py-16"><span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-primary/10 text-primary"><ClipboardList className="h-7 w-7" aria-hidden="true" /></span><h3 className="mt-4 text-lg font-semibold">{title}</h3><p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{body}</p>{action}</div>;
}

function StatusBadge({ report }: { report: ComplaintSummary }) {
  return <Badge tone={complaintStatusTone(report.status, report.archived)} className="shrink-0">{report.archived ? 'Archived' : complaintStatusLabel(report.status)}</Badge>;
}

function InspectorName({ report, names, userId }: { report: ComplaintSummary; names: Map<string, string>; userId: string }) {
  const id = report.assignedInspector[0];
  if (!id) return <span className="text-muted-foreground">Unassigned</span>;
  if (id === userId) return <span className="inline-flex items-center gap-1 font-medium text-foreground"><UserRound className="h-3 w-3" aria-hidden="true" />You</span>;
  return <span>{names.get(id) ?? 'Assigned'}</span>;
}
