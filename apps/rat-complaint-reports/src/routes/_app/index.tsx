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
  FlaskConical,
  Loader2,
  Mail,
  MapPin,
  Plus,
  Search,
  Upload,
  UserRound,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  bulkCloseComplaints,
  bulkReassignComplaints,
  getMyAccess,
  listComplaints,
  listTechnicians,
} from '../../lib/reports.functions';
import { exportFilteredComplaintsCsv } from '../../lib/complaints-csv.functions';
import { getRequestsWithoutComplaint } from '../../lib/pestec-dashboard.functions';
import { withoutComplaintText } from '../../lib/attention';
import {
  ariaSortForColumn,
  canUserCloseComplaint,
  complaintNeedsPin,
  formatQueueCountPill,
  hasActiveQueueFilters,
  hasDirtyQueueControls,
  nextColumnSort,
  pruneSelectionToPage,
  QUEUE_DATE_RANGE_LABELS,
  QUEUE_DATE_RANGES,
  QUEUE_DATE_SHORT_LABELS,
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
import { formatFullDay } from '../../lib/dates';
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

const SORT_DROPDOWN_OPTIONS: Array<{
  value: string;
  label: string;
  shortLabel: string;
  sortBy: QueueSortField;
  sortDir: QueueSortDir;
}> = [
  { value: 'dateReceived:desc', label: 'Received: Newest first', shortLabel: 'Newest', sortBy: 'dateReceived', sortDir: 'desc' },
  { value: 'dateReceived:asc', label: 'Received: Oldest first', shortLabel: 'Oldest', sortBy: 'dateReceived', sortDir: 'asc' },
  { value: 'complaintId:asc', label: 'Complaint ID (A to Z)', shortLabel: 'ID (A–Z)', sortBy: 'complaintId', sortDir: 'asc' },
  { value: 'complaintId:desc', label: 'Complaint ID (Z to A)', shortLabel: 'ID (Z–A)', sortBy: 'complaintId', sortDir: 'desc' },
  { value: 'address:asc', label: 'Location (A to Z)', shortLabel: 'Location (A–Z)', sortBy: 'address', sortDir: 'asc' },
  { value: 'address:desc', label: 'Location (Z to A)', shortLabel: 'Location (Z–A)', sortBy: 'address', sortDir: 'desc' },
  { value: 'status:asc', label: 'Status (A to Z)', shortLabel: 'Status (A–Z)', sortBy: 'status', sortDir: 'asc' },
  { value: 'status:desc', label: 'Status (Z to A)', shortLabel: 'Status (Z–A)', sortBy: 'status', sortDir: 'desc' },
];

export const Route = createFileRoute('/_app/')({
  validateSearch: search => searchSchema.parse(search),
  head: () => ({ meta: [{ title: 'Complaints · SF Vector Activity and Treatment Tracker' }, { name: 'description', content: 'Staff complaint intake and technician activity reports' }] }),
  loaderDeps: ({ search }) => toInput(search),
  loader: ({ context, deps }) => context.queryClient.query(reportsQuery(deps)),
  pendingComponent: LoadingPage,
  component: ComplaintsPage,
});

function LoadingPage() {
  return (
    <div className="space-y-3">
      <Skeleton className="h-11 w-56" />
      <Skeleton className="h-16 w-full rounded-lg" />
      <Skeleton className="h-80 w-full rounded-lg" />
    </div>
  );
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
  const withoutComplaint = useQuery({ queryKey: ['review', 'withoutComplaint'], queryFn: () => getRequestsWithoutComplaint(), enabled: input.status === 'Needs attention', staleTime: 0 });
  // Trying again sets a count that never loaded back to pending, so the message stays up until there is an answer.
  const countFailed = input.status === 'Needs attention' && (withoutComplaint.isError || (withoutComplaint.isPending && withoutComplaint.errorUpdateCount > 0));
  const checkAgain = async () => {
    if (withoutComplaint.isFetching) return;
    const { isSuccess, data } = await withoutComplaint.refetch();
    // Otherwise the message would just disappear.
    if (isSuccess && data.count === 0) toast.success('No requests without a complaint need attention.');
  };
  const access = useQuery(myAccessQuery);
  const techniciansQuery = useQuery({ queryKey: ['staff', 'technicians'], queryFn: () => listTechnicians() });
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
  const canSelectRows = input.status !== 'Archived' && search.view !== 'map';
  const selectablePageIds = useMemo(
    () => (canSelectRows ? reports.filter(report => !report.archived).map(report => report.id) : []),
    [canSelectRows, reports],
  );

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [targetInspectorId, setTargetInspectorId] = useState('');
  const [reassignConfirmOpen, setReassignConfirmOpen] = useState(false);
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);

  // Drop selections for complaints no longer visible on the current page.
  useEffect(() => {
    setSelectedIds(prev => {
      const pruned = pruneSelectionToPage(prev, selectablePageIds);
      return pruned.size === prev.size ? prev : pruned;
    });
  }, [selectablePageIds]);

  const selectedReports = useMemo(
    () => reports.filter(report => selectedIds.has(report.id)),
    [reports, selectedIds],
  );
  const closeableSelectedCount = useMemo(
    () => selectedReports.filter(
      report => report.status !== 'Closed' && canUserCloseComplaint({ archived: report.archived, assignedInspector: report.assignedInspector }, { userId: user.id, isSupervisor }),
    ).length,
    [isSupervisor, selectedReports, user.id],
  );
  const skippedCloseUnauthorizedCount = useMemo(
    () => selectedReports.filter(
      report => !canUserCloseComplaint({ archived: report.archived, assignedInspector: report.assignedInspector }, { userId: user.id, isSupervisor }),
    ).length,
    [isSupervisor, selectedReports, user.id],
  );
  const skippedCloseAlreadyClosedCount = useMemo(
    () => selectedReports.filter(
      report => report.status === 'Closed' && canUserCloseComplaint({ archived: report.archived, assignedInspector: report.assignedInspector }, { userId: user.id, isSupervisor }),
    ).length,
    [isSupervisor, selectedReports, user.id],
  );

  const bulkReassign = useMutation({
    mutationFn: (payload: { complaintIds: string[]; assignedInspectorId: string }) =>
      bulkReassignComplaints({ data: payload }),
    onSuccess: async (result, variables) => {
      const targetName = inspectorNames.get(variables.assignedInspectorId) ?? 'selected inspector';
      setSelectedIds(new Set());
      setTargetInspectorId('');
      setReassignConfirmOpen(false);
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
      setReassignConfirmOpen(false);
      toast.error(error instanceof Error ? error.message : 'Could not reassign selected complaints.');
    },
  });

  const bulkClose = useMutation({
    mutationFn: (complaintIds: string[]) => bulkCloseComplaints({ data: { complaintIds } }),
    onSuccess: async result => {
      setSelectedIds(new Set());
      setCloseConfirmOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['complaints'] });
      const skippedParts: string[] = [];
      if (result.skippedUnauthorizedCount > 0) {
        skippedParts.push(`${result.skippedUnauthorizedCount} not assigned to you`);
      }
      if (result.skippedAlreadyClosedCount > 0) {
        skippedParts.push(`${result.skippedAlreadyClosedCount} already closed`);
      }
      if (result.skippedArchivedCount > 0) {
        skippedParts.push(`${result.skippedArchivedCount} archived`);
      }
      const skippedNote = skippedParts.length ? ` Skipped ${skippedParts.join(', ')}.` : '';
      if (result.updatedCount === 0) {
        toast.info(`No complaints were closed.${skippedNote}`);
      } else {
        toast.success(
          `Marked ${result.updatedCount} complaint${result.updatedCount === 1 ? '' : 's'} closed.${skippedNote}`,
        );
      }
    },
    onError: error => {
      setCloseConfirmOpen(false);
      toast.error(error instanceof Error ? error.message : 'Could not close selected complaints.');
    },
  });

  const [exportingCsv, setExportingCsv] = useState(false);
  const [exportingSelectedCsv, setExportingSelectedCsv] = useState(false);

  const handleExportCsv = async (onlySelectedIds?: string[]) => {
    const isSelectedOnly = Boolean(onlySelectedIds && onlySelectedIds.length > 0);
    if (isSelectedOnly) setExportingSelectedCsv(true);
    else setExportingCsv(true);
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
          ...(isSelectedOnly ? { complaintIds: onlySelectedIds } : {}),
        },
      });
      if (!res.count) {
        toast.info(isSelectedOnly ? 'No selected complaints could be exported.' : 'No complaints match the current filters.');
        return;
      }
      saveCsv(isSelectedOnly ? 'sf-rodent-complaints-selected' : 'sf-rodent-complaints', res.csv);
      toast.success(
        isSelectedOnly
          ? `Exported ${res.count} selected complaint${res.count === 1 ? '' : 's'} (zero complainant PII).`
          : res.truncated
            ? `Exported first ${res.count} filtered complaints (privacy-safe, zero complainant PII).`
            : `Exported ${res.count} filtered complaint${res.count === 1 ? '' : 's'} (zero complainant PII).`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not export complaints CSV.');
    } finally {
      if (isSelectedOnly) setExportingSelectedCsv(false);
      else setExportingCsv(false);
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
        canSelectRows={canSelectRows}
        selectablePageIds={selectablePageIds}
        selectedIds={selectedIds}
        closeableSelectedCount={closeableSelectedCount}
        reassigning={bulkReassign.isPending}
        closing={bulkClose.isPending}
        deliveryOff={deliveryOff}
        withoutComplaint={input.status === 'Needs attention' && !countFailed ? withoutComplaint.data?.count ?? 0 : 0}
        countFailed={countFailed}
        checkingCount={withoutComplaint.isFetching}
        onCheckAgain={() => void checkAgain()}
        demoMode={demoMode}
        exportingCsv={exportingCsv}
        exportingSelectedCsv={exportingSelectedCsv}
        onSettings={() => navigate({ to: '/settings' })}
        onExportCsv={() => void handleExportCsv()}
        onExportSelectedCsv={() => void handleExportCsv([...selectedIds])}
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
        resetControls={() => {
          setDraft('');
          setFilters({
            q: undefined,
            status: undefined,
            inspectorId: undefined,
            dateRange: undefined,
            needsPin: undefined,
            sort: undefined,
            sortBy: undefined,
            sortDir: undefined,
          });
        }}
        setPage={setPage}
        onToggleRow={id => setSelectedIds(prev => toggleSelectedId(prev, id))}
        onToggleAll={() => setSelectedIds(prev => toggleSelectAllOnPage(prev, selectablePageIds))}
        onClearSelection={() => setSelectedIds(new Set())}
        onChooseBulkAssign={inspector => {
          setTargetInspectorId(inspector);
          setReassignConfirmOpen(true);
        }}
        onRequestBulkClose={() => setCloseConfirmOpen(true)}
        onOpen={id => navigate({ to: '/complaints/$id', params: { id } })}
        onNew={() => navigate({ to: '/complaints/new' })}
      />

      <AlertDialog open={reassignConfirmOpen} onOpenChange={open => { if (!bulkReassign.isPending) setReassignConfirmOpen(open); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="tabular-nums">
              Reassign {selectedIds.size} complaint{selectedIds.size === 1 ? '' : 's'}?
            </AlertDialogTitle>
            <AlertDialogDescription className="tabular-nums">
              Assign {selectedIds.size} selected complaint{selectedIds.size === 1 ? '' : 's'} to{' '}
              {inspectorNames.get(targetInspectorId) ?? 'the selected inspector'} and set Date Assigned to today. Archived complaints are skipped automatically.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-0">
            <AlertDialogCancel className="h-11" disabled={bulkReassign.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="h-11 tabular-nums"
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

      <AlertDialog open={closeConfirmOpen} onOpenChange={open => { if (!bulkClose.isPending) setCloseConfirmOpen(open); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="tabular-nums">
              Mark {closeableSelectedCount} complaint{closeableSelectedCount === 1 ? '' : 's'} closed?
            </AlertDialogTitle>
            <AlertDialogDescription className="tabular-nums">
              Set status to Closed and stamp Date Closed as today (preserving any existing close date).
              {skippedCloseUnauthorizedCount > 0 && (
                <> {skippedCloseUnauthorizedCount} selected complaint{skippedCloseUnauthorizedCount === 1 ? '' : 's'} not assigned to you will be skipped.</>
              )}
              {skippedCloseAlreadyClosedCount > 0 && (
                <> {skippedCloseAlreadyClosedCount} already-closed complaint{skippedCloseAlreadyClosedCount === 1 ? '' : 's'} will stay closed.</>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-0">
            <AlertDialogCancel className="h-11" disabled={bulkClose.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="h-11 tabular-nums"
              disabled={bulkClose.isPending || closeableSelectedCount === 0}
              onClick={event => {
                event.preventDefault();
                if (closeableSelectedCount === 0 || selectedIds.size === 0) return;
                bulkClose.mutate([...selectedIds]);
              }}
            >
              {bulkClose.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                  Closing...
                </>
              ) : (
                `Mark ${closeableSelectedCount} closed`
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function ReportsPage({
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
  canSelectRows,
  selectablePageIds,
  selectedIds,
  closeableSelectedCount,
  reassigning,
  closing,
  deliveryOff,
  withoutComplaint,
  countFailed,
  checkingCount,
  onCheckAgain,
  demoMode,
  exportingCsv,
  exportingSelectedCsv,
  onSettings,
  onExportCsv,
  onExportSelectedCsv,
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
  resetControls,
  setPage,
  onToggleRow,
  onToggleAll,
  onClearSelection,
  onChooseBulkAssign,
  onRequestBulkClose,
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
  canSelectRows: boolean;
  selectablePageIds: string[];
  selectedIds: Set<string>;
  closeableSelectedCount: number;
  reassigning: boolean;
  closing: boolean;
  deliveryOff: boolean;
  withoutComplaint: number;
  countFailed: boolean;
  checkingCount: boolean;
  onCheckAgain: () => void;
  demoMode: boolean;
  exportingCsv: boolean;
  exportingSelectedCsv: boolean;
  onSettings: () => void;
  onExportCsv: () => void;
  onExportSelectedCsv: () => void;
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
  resetControls: () => void;
  setPage: (page: number) => void;
  onToggleRow: (id: string) => void;
  onToggleAll: () => void;
  onClearSelection: () => void;
  onChooseBulkAssign: (inspectorId: string) => void;
  onRequestBulkClose: () => void;
  onOpen: (id: string) => void;
  onNew: () => void;
}) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  // Search stays in view, so the phone fold button counts only what it hides.
  const foldedCount = [
    status !== 'Active',
    Boolean(inspectorId),
    dateRange !== 'all',
    needsPinOnly,
    activeSort.sortBy !== 'dateReceived' || activeSort.sortDir !== 'desc',
  ].filter(Boolean).length;
  const hasFilters = hasActiveQueueFilters({ q: search, status, inspectorId, dateRange, needsPinOnly });
  const isDirty = hasDirtyQueueControls({ q: search, status, inspectorId, dateRange, needsPinOnly, activeSort });
  const first = total ? page * pageSize + 1 : 0;
  const last = Math.min(total, page * pageSize + reports.length);
  const lastPage = Math.max(0, Math.ceil(total / pageSize) - 1);
  const activeSortValue = `${activeSort.sortBy}:${activeSort.sortDir}`;
  const activeSortShortLabel = SORT_DROPDOWN_OPTIONS.find(option => option.value === activeSortValue)?.shortLabel ?? 'Newest';

  const inspectorShortLabel = !inspectorId
    ? 'All'
    : inspectorId === userId
      ? 'You'
      : inspectorNames.get(inspectorId) ?? 'Selected';

  const selectedCount = selectedIds.size;
  const allOnPageSelected = selectablePageIds.length > 0 && selectablePageIds.every(id => selectedIds.has(id));
  const someOnPageSelected = selectablePageIds.some(id => selectedIds.has(id));
  const bulkBusy = reassigning || closing || exportingSelectedCsv;

  const summarySuffix = inspectorId
    ? inspectorId === userId
      ? ' assigned to you'
      : ` assigned to ${inspectorNames.get(inspectorId) ?? 'selected inspector'}`
    : who === 'mine'
      ? ' assigned to you'
      : '';

  const liveAnnouncement = refreshing
    ? 'Updating...'
    : loading
      ? 'Loading complaints...'
      : error
        ? 'Complaints did not load'
        : `${total} complaint${total === 1 ? '' : 's'}${summarySuffix}${total > pageSize && !mapFilters ? ` · showing ${first} to ${last}` : ''}`;

  const markClosedDisabledReason = closeableSelectedCount > 0
    ? undefined
    : isSupervisor
      ? 'Selected complaints are already closed'
      : 'Select at least one open complaint assigned to you to mark closed';

  return (
    <div className="space-y-3">
      {/* Phones show only the Test mode pill in the header. */}
      {demoMode && (
        <div role="status" className="hidden flex-wrap items-center justify-between gap-3 rounded-lg border border-accent bg-accent/60 px-3.5 py-2.5 text-sm text-accent-foreground sm:flex">
          <p className="flex items-start gap-2 font-medium"><FlaskConical className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />Test mode: baiting request emails go to a test address, not to Pestec.</p>
          <Button asChild variant="outline" size="sm" className="h-11 bg-card"><Link to="/settings">Open Settings</Link></Button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <h1 className="truncate font-sans text-xl font-semibold tracking-tight text-foreground">Complaints</h1>
          {!loading && !error && (
            <span className="inline-flex shrink-0 items-center rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
              {formatQueueCountPill(total, status)}
            </span>
          )}
        </div>

        <div className="order-3 flex w-full items-center justify-between gap-2 sm:order-none sm:w-auto sm:justify-center">
          <Toggle label="Whose complaints" options={WHO_OPTIONS} value={inspectorId ? 'all' : who} onChange={setWho} />
          <Toggle label="View" options={VIEW_OPTIONS} value={mapFilters ? 'map' : 'list'} onChange={value => setMapView(value === 'map')} />
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="h-11 gap-1.5 px-3 text-sm hover:bg-muted hover:text-foreground" aria-label="CSV import and export options">
                {exportingCsv && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>CSV</span>
                <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-44">
              <DropdownMenuItem className="min-h-11 px-3 focus:bg-muted focus:text-foreground" onSelect={onImportCsv}>
                <Upload aria-hidden="true" />
                Import CSV
              </DropdownMenuItem>
              <DropdownMenuItem
                className="min-h-11 px-3 focus:bg-muted focus:text-foreground"
                disabled={exportingCsv || loading || total === 0}
                onSelect={onExportCsv}
              >
                <Download aria-hidden="true" />
                {exportingCsv ? 'Exporting…' : 'Export CSV'}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Button onClick={onNew} className="h-11 gap-1.5 px-3 text-sm sm:px-3.5" aria-label="New complaint">
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span className="sm:hidden">New</span>
            <span className="hidden sm:inline">New complaint</span>
          </Button>
        </div>
      </div>

      <section aria-label="Filter complaints" className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-2.5">
        <label className="relative min-w-[180px] flex-1 sm:min-w-[240px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            className="h-11 pl-9 text-base sm:text-sm"
            value={search}
            onChange={event => setSearch(event.target.value)}
            placeholder="Search ID, address, ZIP, facility..."
            aria-label="Search complaints"
          />
        </label>

        <Button
          type="button"
          variant="outline"
          aria-expanded={filtersOpen}
          aria-controls="queue-filters"
          onClick={() => setFiltersOpen(open => !open)}
          className="h-11 px-3 tabular-nums hover:bg-muted hover:text-foreground sm:hidden"
        >
          Filters{foldedCount > 0 && ` (${foldedCount})`}
          <ChevronDown className={`ml-1.5 h-4 w-4 ${filtersOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
        </Button>

        <div id="queue-filters" className={`${filtersOpen ? 'flex w-full flex-wrap items-center gap-2' : 'hidden'} sm:contents`}>
          <InlinePrefixSelect
            prefix="Status"
            displayValue={complaintStatusLabel(status)}
            ariaLabel="Filter by status"
            value={status}
            onChange={value => setStatus(value as Status)}
          >
            {statusOptions.map(option => (
              <option key={option} value={option}>{complaintStatusLabel(option)}</option>
            ))}
          </InlinePrefixSelect>

          <InlinePrefixSelect
            prefix="Inspector"
            displayValue={inspectorShortLabel}
            ariaLabel="Filter by assigned inspector"
            value={inspectorId}
            onChange={setInspectorId}
          >
            <option value="">All inspectors</option>
            {technicians.map(member => (
              <option key={member.id} value={member.id}>
                {(member.name || member.email)}{member.id === userId ? ' (You)' : ''}
              </option>
            ))}
          </InlinePrefixSelect>

          <InlinePrefixSelect
            prefix="Date"
            displayValue={QUEUE_DATE_SHORT_LABELS[dateRange]}
            ariaLabel="Filter by date received"
            value={dateRange}
            onChange={value => setDateRange(value as QueueDateRange)}
          >
            {QUEUE_DATE_RANGES.map(range => (
              <option key={range} value={range}>{QUEUE_DATE_RANGE_LABELS[range]}</option>
            ))}
          </InlinePrefixSelect>

          <InlinePrefixSelect
            prefix="Sort"
            displayValue={activeSortShortLabel}
            ariaLabel="Sort complaints"
            value={activeSortValue}
            onChange={value => {
              const matched = SORT_DROPDOWN_OPTIONS.find(option => option.value === value);
              if (matched) onSortChange({ sortBy: matched.sortBy, sortDir: matched.sortDir });
            }}
          >
            {SORT_DROPDOWN_OPTIONS.map(option => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </InlinePrefixSelect>

          <button
            type="button"
            aria-pressed={needsPinOnly}
            onClick={() => setNeedsPinOnly(!needsPinOnly)}
            className={`inline-flex h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
              needsPinOnly
                ? 'border-primary bg-secondary text-secondary-foreground'
                : 'border-input bg-background text-foreground hover:bg-muted/60'
            }`}
          >
            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Needs Pin</span>
          </button>
        </div>

        {isDirty && (
          <button
            type="button"
            onClick={resetControls}
            className="inline-flex h-11 shrink-0 cursor-pointer items-center rounded-sm px-2 text-sm font-medium text-link underline underline-offset-2 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            Reset
          </button>
        )}
      </section>

      {countFailed && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-3.5 py-2.5 text-sm">
          <p role="alert">Couldn’t check for requests with no complaint. Some may need attention.</p>
          {/* Not disabled while checking, so the keyboard keeps its place. */}
          <Button type="button" variant="outline" className="h-11" aria-disabled={checkingCount} onClick={onCheckAgain}>{checkingCount ? 'Checking…' : 'Try again'}</Button>
        </div>
      )}

      {/* Outside the list's card: the number ignores the filters. */}
      {withoutComplaint > 0 && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-accent/80 bg-accent/35 px-3.5 py-2.5 text-sm text-accent-foreground">
          <div>
            <p className="font-medium tabular-nums">{withoutComplaintText(withoutComplaint)}</p>
            <p className="mt-0.5 text-xs">Counted across all requests, whatever the filters. Look under Awaiting Pestec, Not finished and To review.</p>
          </div>
          <Button asChild variant="outline" size="sm" className="h-11 bg-card"><Link to="/pestec">See Pestec results</Link></Button>
        </div>
      )}

      <section aria-label="Complaints results" className="overflow-hidden rounded-lg border border-border bg-card">
        <p aria-live="polite" className="sr-only">{liveAnnouncement}</p>

        {canSelectRows && selectedCount > 0 && !mapFilters && (
          <div
            role="region"
            aria-label="Bulk actions for selected complaints"
            className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b border-border bg-secondary px-3 py-1 text-sm text-secondary-foreground"
          >
            <div className="flex flex-wrap items-center gap-1">
              <span aria-live="polite" className="px-1 font-semibold tabular-nums">
                {selectedCount} selected
              </span>

              {isSupervisor && (
                <>
                  <span aria-hidden="true" className="text-muted-foreground">·</span>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        disabled={bulkBusy || technicians.length === 0}
                        className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-sm px-2 text-sm font-medium text-link underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <span>Assign</span>
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="max-h-72 min-w-52 overflow-y-auto">
                      {technicians.map(member => (
                        <DropdownMenuItem
                          key={member.id}
                          className="min-h-11 px-3 focus:bg-muted focus:text-foreground"
                          onSelect={() => onChooseBulkAssign(member.id)}
                        >
                          {(member.name || member.email)}{member.id === userId ? ' (You)' : ''}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </>
              )}

              <span aria-hidden="true" className="text-muted-foreground">·</span>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={onExportSelectedCsv}
                className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-sm px-2 text-sm font-medium text-link underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {exportingSelectedCsv && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                <span>{exportingSelectedCsv ? 'Exporting…' : 'Export'}</span>
              </button>

              <span aria-hidden="true" className="text-muted-foreground">·</span>
              <button
                type="button"
                disabled={bulkBusy || closeableSelectedCount === 0}
                title={markClosedDisabledReason}
                onClick={onRequestBulkClose}
                className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-sm px-2 text-sm font-medium text-link underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {closing && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                <span>{closing ? 'Closing…' : 'Mark closed'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClearSelection}
              disabled={bulkBusy}
              className="inline-flex min-h-11 cursor-pointer items-center rounded-sm px-2 text-xs font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Clear
            </button>
          </div>
        )}

        {error ? (
          <EmptyState title="Could not load complaints" body={error} action={<Button className="mt-5 h-11" variant="outline" onClick={() => window.location.reload()}>Try again</Button>} />
        ) : loading ? (
          <div className="space-y-2.5 p-3 sm:p-4">{[0, 1, 2].map(index => <Skeleton key={index} className="h-12 w-full" />)}</div>
        ) : mapFilters ? (
          <QueueMap filters={mapFilters} />
        ) : reports.length === 0 ? (
          who === 'mine' && !hasFilters
            ? <EmptyState title="No active complaints assigned to you" body="Complaints assigned to you show up here until they are closed." action={<Button className="mt-5 h-11" onClick={() => setWho('all')}>Show all complaints</Button>} />
            : hasFilters
              ? <EmptyState title="No matching complaints" body="Try changing the search, inspector, date range, or status filters." action={<div className="mt-5 flex flex-wrap justify-center gap-2"><Button className="h-11" variant="outline" onClick={resetControls}>Reset filters</Button>{status === 'Active' && search.trim() && <Button className="h-11" variant="outline" onClick={() => setStatus('Active and closed')}>Search closed complaints too</Button>}{who === 'mine' && <Button className="h-11" variant="outline" onClick={() => setWho('all')}>Show all complaints</Button>}</div>} />
              : who === 'mine'
                ? <EmptyState title="No active complaints assigned to you" body="Yours are closed or archived." action={<Button className="mt-5 h-11" onClick={() => setWho('all')}>Show all complaints</Button>} />
                : <EmptyState title="No active complaints" body="New complaints show up here until they are closed." action={<Button className="mt-5 h-11" onClick={onNew}><Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />New complaint</Button>} />
        ) : (
          <div className={`overflow-x-auto transition-opacity ${refreshing ? 'opacity-60' : ''}`}>
            <table className="hidden w-full min-w-[920px] text-left text-sm lg:table">
              <caption className="sr-only">
                Complaints list showing {total} matching complaint{total === 1 ? '' : 's'}
              </caption>
              <thead>
                <tr className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
                  {canSelectRows && (
                    <th scope="col" className="w-11 px-3 py-2.5 text-sm leading-tight">
                      <label className="-m-2 inline-flex h-11 w-11 cursor-pointer items-center justify-center">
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
                  <th scope="col" className="px-3 py-2.5 text-xs font-semibold leading-tight">Type</th>
                  <SortableHeader label="Status" column="status" activeSort={activeSort} onSort={onSortColumn} />
                  <th
                    scope="col"
                    className="px-3 py-2.5 text-xs font-semibold leading-tight"
                    title="Pestec baiting request status and reports waiting for review"
                  >
                    Pestec
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-xs font-semibold leading-tight">Inspector</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {reports.map(report => {
                  const isSelected = selectedIds.has(report.id);
                  const needsPin = complaintNeedsPin(report);
                  return (
                    <tr
                      key={report.id}
                      className={`group cursor-pointer transition-colors hover:bg-muted/35 ${isSelected ? 'bg-secondary/50' : ''}`}
                      onClick={() => onOpen(report.id)}
                    >
                      {canSelectRows && (
                        <td className="w-11 px-3 py-2.5 text-sm leading-tight" onClick={event => event.stopPropagation()}>
                          <label className="-m-2 inline-flex h-11 w-11 cursor-pointer items-center justify-center">
                            <Checkbox
                              checked={isSelected}
                              disabled={report.archived}
                              onCheckedChange={() => onToggleRow(report.id)}
                              aria-label={`Select complaint ${report.complaintId}`}
                            />
                          </label>
                        </td>
                      )}
                      <td className="px-3 py-2.5 text-sm leading-tight">
                        <Link
                          to="/complaints/$id"
                          params={{ id: report.id }}
                          className="block rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
                          onClick={event => event.stopPropagation()}
                        >
                          <span className="block font-mono text-xs font-semibold text-primary tabular-nums underline-offset-2 group-hover:underline">
                            {report.complaintId}
                          </span>
                          {report.caseNumber && (
                            <span className="mt-0.5 block text-xs text-muted-foreground tabular-nums">
                              311 {report.caseNumber}
                            </span>
                          )}
                        </Link>
                      </td>
                      <td className="px-3 py-2.5 text-sm leading-tight">
                        <span className="block max-w-[280px] truncate font-medium text-foreground">
                          {report.address || 'Location pending'}
                        </span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                          <span className="tabular-nums">
                            {[report.crossStreet, report.zipCode].filter(Boolean).join(' · ') || report.locationType}
                          </span>
                          {needsPin && (
                            <span className="inline-flex items-center gap-1 rounded bg-accent px-1.5 py-0.5 text-[11px] font-medium text-accent-foreground">
                              <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                              Needs pin
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-sm leading-tight tabular-nums">
                        {formatFullDay(report.dateReceived) || <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="px-3 py-2.5 text-sm leading-tight">
                        {report.complaintType.split('/').at(-1)?.trim() || <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="px-3 py-2.5 text-sm leading-tight"><StatusBadge report={report} /></td>
                      <td className="px-3 py-2.5 text-sm leading-tight tabular-nums">
                        <QueuePestecBadges pestec={report.pestec} empty={<span className="text-muted-foreground">—</span>} />
                      </td>
                      <td className="px-3 py-2.5 text-sm leading-tight">
                        <InspectorName report={report} names={inspectorNames} userId={userId} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <ul className="divide-y divide-border lg:hidden">
              {reports.map(report => {
                const isSelected = selectedIds.has(report.id);
                const needsPin = complaintNeedsPin(report);
                return (
                  <li key={report.id} className={`flex items-stretch ${isSelected ? 'bg-secondary/50' : ''}`}>
                    {canSelectRows && (
                      <label className="flex w-11 shrink-0 cursor-pointer items-center justify-center pl-2">
                        <Checkbox
                          className="h-5 w-5"
                          checked={isSelected}
                          disabled={report.archived}
                          onCheckedChange={() => onToggleRow(report.id)}
                          aria-label={`Select complaint ${report.complaintId}`}
                        />
                      </label>
                    )}
                    <Link to="/complaints/$id" params={{ id: report.id }} className="block min-w-0 flex-1 px-3.5 py-3 text-left transition-colors hover:bg-muted/35 active:bg-muted/50">
                      <span className="flex items-center justify-between gap-3">
                        <span className="font-mono text-xs font-semibold text-primary tabular-nums">{report.complaintId}</span>
                        <StatusBadge report={report} />
                      </span>
                      <span className="mt-1 block font-medium leading-snug">{report.address || 'Location pending'}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        <span className="tabular-nums">{formatFullDay(report.dateReceived) || 'No date'}</span>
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
                        <span className="mt-1.5 block tabular-nums"><QueuePestecBadges pestec={report.pestec} /></span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {total > pageSize && !mapFilters && (
          <nav aria-label="Complaint pages" className="flex items-center justify-between gap-3 border-t border-border px-3 py-2.5 sm:px-4">
            <Button variant="outline" className="h-11 hover:bg-muted hover:text-foreground" onClick={() => setPage(page - 1)} disabled={page <= 0 || refreshing}><ChevronLeft className="mr-1 h-4 w-4" aria-hidden="true" />Previous</Button>
            <p className="text-sm text-muted-foreground tabular-nums">Page {page + 1} of {lastPage + 1} · {first}–{last} of {total}</p>
            <Button variant="outline" className="h-11 hover:bg-muted hover:text-foreground" onClick={() => setPage(page + 1)} disabled={page >= lastPage || refreshing}>Next<ChevronRight className="ml-1 h-4 w-4" aria-hidden="true" /></Button>
          </nav>
        )}
      </section>
      {deliveryOff && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-accent/80 bg-accent/35 px-3.5 py-2.5 text-sm text-accent-foreground">
          <p className="flex items-start gap-2.5"><Mail className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />Baiting requests can't be emailed to Pestec yet. Add a Pestec address in Settings to turn delivery on.</p>
          <Button variant="outline" size="sm" className="h-11" onClick={onSettings}>Open Settings</Button>
        </div>
      )}
    </div>
  );
}

/**
 * Content-sized native select wrapper ("Status: Active ▾") so width fits the active short label
 * rather than stretching to the widest <option>, while keeping native OS/keyboard select menus and 16px mobile text.
 */
function InlinePrefixSelect({
  prefix,
  displayValue,
  ariaLabel,
  value,
  onChange,
  children,
}: {
  prefix: string;
  displayValue: string;
  ariaLabel: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <label className="relative inline-flex h-11 w-full items-center justify-between gap-1.5 rounded-md border border-input bg-background px-3 text-sm transition-colors hover:bg-muted/40 focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 sm:w-auto sm:justify-start">
      <span className="flex min-w-0 items-center gap-1 whitespace-nowrap">
        <span className="text-muted-foreground">{prefix}:</span>
        <span className="max-w-[10rem] truncate font-medium text-foreground">{displayValue}</span>
      </span>
      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <select
        aria-label={ariaLabel}
        value={value}
        onChange={event => onChange(event.target.value)}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0 text-base sm:text-sm"
      >
        {children}
      </select>
    </label>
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
    <th scope="col" aria-sort={sortState} className="px-3 py-2.5 text-xs font-semibold leading-tight">
      <button
        type="button"
        onClick={() => onSort(column)}
        className={`-my-2 inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-sm font-semibold transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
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
    <div role="group" aria-label={label} className="inline-flex rounded-lg border border-border bg-muted/70 p-0.5">
      {options.map(option => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={`min-h-11 min-w-[3.25rem] cursor-pointer rounded-md px-3 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 ${
            value === option.value ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function EmptyState({ title, body, action }: { title: string; body: string; action: ReactNode }) {
  return <div className="px-6 py-12 text-center sm:py-14"><span className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-primary/10 text-primary"><ClipboardList className="h-6 w-6" aria-hidden="true" /></span><h3 className="mt-3 text-lg font-semibold">{title}</h3><p className="mx-auto mt-1.5 max-w-md text-sm text-muted-foreground">{body}</p>{action}</div>;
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
