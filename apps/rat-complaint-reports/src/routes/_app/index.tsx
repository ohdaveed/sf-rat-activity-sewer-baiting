import { useEffect, useMemo, useState } from 'react';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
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
import { Skeleton } from '@project/components/ui/skeleton';
import { Loader2 } from 'lucide-react';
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
import {
  canUserCloseComplaint,
  nextColumnSort,
  pruneSelectionToPage,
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
import { saveCsv } from '../../lib/csv-file';
import {
  ReportsPage,
  STATUS_OPTIONS,
  type QueueStatus,
  type QueueWho,
} from '../../components/ComplaintsQueueView';
import { QueueMap, queueMapQuery, type QueueMapFilters } from '../../components/QueueMap';
import { useDemoMode } from '../../components/queue-pestec';

type ListInput = {
  who: QueueWho;
  q: string;
  status: QueueStatus;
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
// Sending, saving and deleting a request refresh `review`.
const withoutComplaintQuery = queryOptions({ queryKey: ['review', 'withoutComplaint'], queryFn: () => getRequestsWithoutComplaint() });
/** The map shows what the list shows. The loader and the page both use this, so they ask for the same thing. */
const toMapFilters = (input: ListInput): QueueMapFilters => ({
  who: input.who,
  q: input.q,
  status: input.status,
  inspectorId: input.inspectorId,
  dateRange: input.dateRange,
  needsPinOnly: input.needsPinOnly,
});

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
    // Asked again every time the page opens, so anything done on another page shows on return.
    if (deps.input.status === 'Needs attention') tasks.push(context.queryClient.query({ ...withoutComplaintQuery, staleTime: 0 }));
    if (deps.view === 'map') tasks.push(context.queryClient.query(queueMapQuery(toMapFilters(deps.input))));
    await Promise.all(tasks.map(task => task.catch(() => undefined)));
  },
  pendingComponent: LoadingPage,
  component: ComplaintsPage,
});

function LoadingPage() {
  return (
    <div className="space-y-3">
      <Skeleton className="min-h-tap w-56 rounded" />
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
  // The loader has just asked. Five seconds only stops a second ask right behind it. An older answer is asked for again.
  const withoutComplaint = useQuery({ ...withoutComplaintQuery, enabled: input.status === 'Needs attention', staleTime: 5_000 });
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

  const mapView = search.view === 'map'
    ? (
        <QueueMap filters={toMapFilters(input)} />
      )
    : null;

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
        mapView={mapView}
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
        skippedCloseAlreadyClosedCount={skippedCloseAlreadyClosedCount}
        skippedCloseUnauthorizedCount={skippedCloseUnauthorizedCount}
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
            <AlertDialogTitle className="font-headline text-headline-sm tabular-nums">
              Reassign {selectedIds.size} complaint{selectedIds.size === 1 ? '' : 's'}?
            </AlertDialogTitle>
            <AlertDialogDescription className="font-body text-body-sm tabular-nums">
              Assign {selectedIds.size} selected complaint{selectedIds.size === 1 ? '' : 's'} to{' '}
              {inspectorNames.get(targetInspectorId) ?? 'the selected inspector'} and set Date Assigned to today. Archived complaints are skipped automatically.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-0">
            <AlertDialogCancel className="min-h-tap rounded font-label text-label-md" disabled={bulkReassign.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="min-h-tap rounded font-label text-label-md tabular-nums"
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
            <AlertDialogTitle className="font-headline text-headline-sm tabular-nums">
              Mark {closeableSelectedCount} complaint{closeableSelectedCount === 1 ? '' : 's'} closed?
            </AlertDialogTitle>
            <AlertDialogDescription className="font-body text-body-sm tabular-nums">
              Set status to Closed and set Date Closed to today (existing close dates stay as they are).
              {skippedCloseUnauthorizedCount > 0 && (
                <> {skippedCloseUnauthorizedCount} selected complaint{skippedCloseUnauthorizedCount === 1 ? '' : 's'} not assigned to you will be skipped.</>
              )}
              {skippedCloseAlreadyClosedCount > 0 && (
                <> {skippedCloseAlreadyClosedCount} already-closed complaint{skippedCloseAlreadyClosedCount === 1 ? '' : 's'} will stay closed.</>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-0">
            <AlertDialogCancel className="min-h-tap rounded font-label text-label-md" disabled={bulkClose.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="min-h-tap rounded font-label text-label-md tabular-nums"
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
