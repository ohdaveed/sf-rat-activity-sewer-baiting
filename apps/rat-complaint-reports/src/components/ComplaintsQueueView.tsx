import { useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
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
import { withoutComplaintText } from '../lib/attention';
import { PlainTooltip } from './PlainTooltip';
import { RichTooltip } from './RichTooltip';
import {
  ariaSortForColumn,
  complaintNeedsPin,
  describeDisabledBulkClose,
  formatQueueCountPill,
  hasActiveQueueFilters,
  hasDirtyQueueControls,
  QUEUE_DATE_RANGE_LABELS,
  QUEUE_DATE_RANGES,
  QUEUE_DATE_SHORT_LABELS,
  type QueueDateRange,
  type QueueSortDir,
  type QueueSortField,
  type ResolvedQueueSort,
} from '../lib/queue-triage';
import { complaintStatusLabel, complaintStatusTone } from '../lib/status';
import { formatFullDay } from '../lib/dates';
import { QueuePestecBadges } from './queue-pestec-badges';
import type { ComplaintSummary, TeamMember } from '../lib/reports.types';

export type QueueWho = 'mine' | 'all';
export const STATUS_OPTIONS = ['Active', 'Needs attention', 'Open', 'Inspected', 'No Activity', 'Request Sent', 'Closed', 'Active and closed', 'Archived'] as const;
export type QueueStatus = (typeof STATUS_OPTIONS)[number];

export const SORT_DROPDOWN_OPTIONS: Array<{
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

/** A click on a table row opens its complaint, unless it landed on the link, the checkbox or another control, or the person was selecting text. */
function rowClickOpens(target: EventTarget): boolean {
  if (target instanceof Element && target.closest('a, button, input, label, [role="checkbox"]')) return false;
  return !window.getSelection()?.toString();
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
  skippedCloseAlreadyClosedCount,
  skippedCloseUnauthorizedCount,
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
  mapView,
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
  status: QueueStatus;
  statusOptions: readonly QueueStatus[];
  activeSort: ResolvedQueueSort;
  who: QueueWho;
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
  skippedCloseAlreadyClosedCount: number;
  skippedCloseUnauthorizedCount: number;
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
  setStatus: (value: QueueStatus) => void;
  onSortChange: (value: ResolvedQueueSort) => void;
  onSortColumn: (column: QueueSortField) => void;
  mapView: ReactNode;
  setMapView: (on: boolean) => void;
  setWho: (value: QueueWho) => void;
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
  const isMapView = Boolean(mapView);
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
        : `${total} complaint${total === 1 ? '' : 's'}${summarySuffix}${total > pageSize && !isMapView ? ` · showing ${first} to ${last}` : ''}`;

  const disabledCloseNote = describeDisabledBulkClose({
    closeableCount: closeableSelectedCount,
    alreadyClosedCount: skippedCloseAlreadyClosedCount,
    unauthorizedCount: skippedCloseUnauthorizedCount,
  });

  return (
    <div className="space-y-3">
      {/* Phones show only the Test mode pill in the header. */}
      {demoMode && (
        <div role="status" className="hidden flex-wrap items-center justify-between gap-3 rounded-lg border border-accent bg-accent/60 px-3.5 py-2.5 font-body text-body-sm text-accent-foreground sm:flex">
          <p className="flex items-start gap-2 font-label text-label-md"><FlaskConical className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />Test mode: baiting request emails go to a test address, not to Pestec.</p>
          <Button asChild variant="outline" size="sm" className="min-h-tap rounded bg-surface font-label text-label-md"><Link to="/settings">Open Settings</Link></Button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        <div className="flex items-center gap-2 sm:gap-2.5">
          <h1 className="shrink-0 font-sans font-headline text-headline-md tracking-tight text-foreground sm:text-headline-lg">Complaints</h1>
          {!loading && !error && (
            <span className="inline-flex shrink-0 items-center rounded-full bg-muted px-2 py-0.5 font-label text-label-sm text-muted-foreground tabular-nums sm:px-2.5">
              {formatQueueCountPill(total, status)}
            </span>
          )}
        </div>

        <div className="order-3 flex w-full items-center justify-between gap-2 sm:order-none sm:w-auto sm:justify-center">
          <Toggle label="Whose complaints" options={WHO_OPTIONS} value={inspectorId ? 'all' : who} onChange={setWho} />
          <Toggle label="View" options={VIEW_OPTIONS} value={isMapView ? 'map' : 'list'} onChange={value => setMapView(value === 'map')} />
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="min-h-tap gap-1 rounded px-2.5 font-label text-label-md hover:bg-muted hover:text-foreground sm:gap-1.5 sm:px-3" aria-label="CSV import and export options">
                {exportingCsv && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>CSV</span>
                <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-44">
              <DropdownMenuItem className="min-h-tap px-3 font-label text-label-md focus:bg-muted focus:text-foreground" onSelect={onImportCsv}>
                <Upload aria-hidden="true" />
                Import CSV
              </DropdownMenuItem>
              <DropdownMenuItem
                className="min-h-tap px-3 font-label text-label-md focus:bg-muted focus:text-foreground"
                disabled={exportingCsv || loading || total === 0}
                onSelect={onExportCsv}
              >
                <Download aria-hidden="true" />
                {exportingCsv ? 'Exporting…' : 'Export CSV'}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Button onClick={onNew} className="min-h-tap gap-1 rounded px-2.5 font-label text-label-md sm:gap-1.5 sm:px-3.5" aria-label="New complaint">
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span className="sm:hidden">New</span>
            <span className="hidden sm:inline">New complaint</span>
          </Button>
        </div>
      </div>

      <section aria-label="Filter complaints" className="flex flex-wrap items-center gap-sm rounded-lg border border-border bg-surface p-md">
        <label className="relative min-w-[180px] flex-1 sm:min-w-[240px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            className="min-h-tap rounded bg-surface pl-9 font-body text-base sm:text-body-sm"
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
          className="min-h-tap rounded px-3 font-label text-label-md tabular-nums hover:bg-muted hover:text-foreground sm:hidden"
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
            onChange={value => setStatus(value as QueueStatus)}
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
            className={`inline-flex min-h-tap shrink-0 cursor-pointer items-center gap-1.5 rounded border px-md font-label text-label-md transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
              needsPinOnly
                ? 'border-primary bg-secondary text-on-secondary'
                : 'border-input bg-surface text-foreground hover:bg-muted'
            }`}
          >
            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Needs Pin</span>
          </button>
          <RichTooltip
            title="Needs Pin"
            description="Complaints missing map coordinates. They stay hidden from the Activity map until someone places a pin."
            label="About Needs Pin"
          />
        </div>

        {isDirty && (
          <button
            type="button"
            onClick={resetControls}
            className="inline-flex min-h-tap shrink-0 cursor-pointer items-center rounded px-sm font-label text-label-md text-link underline underline-offset-2 transition-colors duration-state-change ease-state-change hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            Reset
          </button>
        )}
      </section>

      {countFailed && (
        <div className="flex flex-wrap items-center justify-between gap-md rounded-lg border border-border bg-surface px-lg py-md font-body text-body-sm">
          <p role="alert">Couldn’t check for requests with no complaint. Some may need attention.</p>
          {/* Not disabled while checking, so the keyboard keeps its place. */}
          <Button type="button" variant="outline" className="min-h-tap rounded font-label text-label-md" aria-disabled={checkingCount} onClick={onCheckAgain}>{checkingCount ? 'Checking…' : 'Try again'}</Button>
        </div>
      )}

      {/* Outside the list's card: the number ignores the filters. */}
      {withoutComplaint > 0 && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-md rounded-lg border border-accent/80 bg-accent/35 px-lg py-md font-body text-body-sm text-accent-foreground">
          <div>
            <p className="font-label text-label-md tabular-nums">{withoutComplaintText(withoutComplaint)}</p>
            <p className="mt-0.5 font-body text-body-sm">Counted across all requests, whatever the filters. Look under Awaiting Pestec, Not finished and To review.</p>
          </div>
          <Button asChild variant="outline" size="sm" className="min-h-tap rounded bg-surface font-label text-label-md"><Link to="/pestec">See Pestec results</Link></Button>
        </div>
      )}

      <section aria-label="Complaints results" className="overflow-hidden rounded-lg border border-border bg-surface">
        <p aria-live="polite" className="sr-only">{liveAnnouncement}</p>

        {canSelectRows && selectedCount > 0 && !isMapView && (
          <div
            role="region"
            aria-label="Bulk actions for selected complaints"
            className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-sm border-b border-border bg-secondary px-lg py-xs font-body text-body-sm text-on-secondary"
          >
            <div className="flex flex-wrap items-center gap-1">
              <span aria-live="polite" className="px-1 font-label text-label-md tabular-nums">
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
                        className="inline-flex min-h-tap cursor-pointer items-center gap-1 rounded px-2 font-label text-label-md text-link underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <span>Assign</span>
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="max-h-72 min-w-52 overflow-y-auto">
                      {technicians.map(member => (
                        <DropdownMenuItem
                          key={member.id}
                          className="min-h-tap px-3 font-label text-label-md focus:bg-muted focus:text-foreground"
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
                className="inline-flex min-h-tap cursor-pointer items-center gap-1 rounded px-2 font-label text-label-md text-link underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {exportingSelectedCsv && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                <span>{exportingSelectedCsv ? 'Exporting…' : 'Export'}</span>
              </button>

              <span aria-hidden="true" className="text-muted-foreground">·</span>
              <PlainTooltip label={disabledCloseNote} disabled={!disabledCloseNote} wrapDisabled>
                <button
                  type="button"
                  disabled={bulkBusy || closeableSelectedCount === 0}
                  onClick={onRequestBulkClose}
                  className="inline-flex min-h-tap cursor-pointer items-center gap-1 rounded px-2 font-label text-label-md text-link underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {closing && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                  <span>{closing ? 'Closing…' : 'Mark closed'}</span>
                </button>
              </PlainTooltip>
              {disabledCloseNote && (
                <span className="font-label text-label-sm text-muted-foreground">({disabledCloseNote})</span>
              )}
            </div>

            <button
              type="button"
              onClick={onClearSelection}
              disabled={bulkBusy}
              className="inline-flex min-h-tap cursor-pointer items-center rounded px-2 font-label text-label-sm text-muted-foreground underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Clear
            </button>
          </div>
        )}

        {error ? (
          <EmptyState title="Could not load complaints" body={error} action={<Button className="mt-5 min-h-tap rounded font-label text-label-md" variant="outline" onClick={() => window.location.reload()}>Try again</Button>} />
        ) : loading ? (
          <div className="space-y-2.5 p-3 sm:p-4">{[0, 1, 2].map(index => <Skeleton key={index} className="h-12 w-full rounded" />)}</div>
        ) : isMapView ? (
          mapView
        ) : reports.length === 0 ? (
          who === 'mine' && !hasFilters
            ? <EmptyState title="No active complaints assigned to you" body="Complaints assigned to you show up here until they are closed." action={<Button className="mt-5 min-h-tap rounded font-label text-label-md" onClick={() => setWho('all')}>Show all complaints</Button>} />
            : hasFilters
              ? <EmptyState title="No matching complaints" body="Try changing the search, inspector, date range, or status filters." action={<div className="mt-5 flex flex-wrap justify-center gap-2"><Button className="min-h-tap rounded font-label text-label-md" variant="outline" onClick={resetControls}>Reset filters</Button>{status === 'Active' && search.trim() && <Button className="min-h-tap rounded font-label text-label-md" variant="outline" onClick={() => setStatus('Active and closed')}>Search closed complaints too</Button>}{who === 'mine' && <Button className="min-h-tap rounded font-label text-label-md" variant="outline" onClick={() => setWho('all')}>Show all complaints</Button>}</div>} />
              : who === 'mine'
                ? <EmptyState title="No active complaints assigned to you" body="Yours are closed or archived." action={<Button className="mt-5 min-h-tap rounded font-label text-label-md" onClick={() => setWho('all')}>Show all complaints</Button>} />
                : <EmptyState title="No active complaints" body="New complaints show up here until they are closed." action={<Button className="mt-5 min-h-tap rounded font-label text-label-md" onClick={onNew}><Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />New complaint</Button>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="hidden w-full min-w-[920px] text-left font-body text-body-sm lg:table">
              <caption className="sr-only">
                Complaints list showing {total} matching complaint{total === 1 ? '' : 's'}
              </caption>
              <thead>
                <tr className="border-b border-border bg-muted font-label text-label-sm text-muted-foreground">
                  {canSelectRows && (
                    <th scope="col" className="w-tap px-3 py-2.5 font-label text-label-sm leading-tight">
                      <label className="-m-2 inline-flex min-h-tap w-tap cursor-pointer items-center justify-center">
                        <PlainTooltip
                          label={selectablePageIds.length === 0 ? 'No selectable complaints on this page' : 'Select all on this page'}
                          wrapDisabled={selectablePageIds.length === 0}
                        >
                          <Checkbox
                            checked={allOnPageSelected ? true : someOnPageSelected ? 'indeterminate' : false}
                            onCheckedChange={() => onToggleAll()}
                            disabled={selectablePageIds.length === 0}
                            aria-label="Select all complaints on this page"
                          />
                        </PlainTooltip>
                      </label>
                    </th>
                  )}
                  <SortableHeader label="Complaint" column="complaintId" activeSort={activeSort} onSort={onSortColumn} />
                  <SortableHeader label="Location" column="address" activeSort={activeSort} onSort={onSortColumn} />
                  <SortableHeader label="Received" column="dateReceived" activeSort={activeSort} onSort={onSortColumn} />
                  <th scope="col" className="px-3 py-2.5 font-label text-label-sm leading-tight">Type</th>
                  <SortableHeader label="Status" column="status" activeSort={activeSort} onSort={onSortColumn} />
                  <th
                    scope="col"
                    className="px-3 py-2.5 font-label text-label-sm leading-tight"
                  >
                    <RichTooltip
                      title="Pestec status & review"
                      description="Shows the latest state of baiting requests sent to Pestec and counts reports not yet marked Reviewed."
                      action={{ label: 'Pestec results', to: '/pestec' }}
                    >
                      <button type="button" className="inline-flex items-center gap-1 font-label text-label-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Pestec</button>
                    </RichTooltip>
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-label text-label-sm leading-tight">Inspector</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {reports.map(report => {
                  const isSelected = selectedIds.has(report.id);
                  const needsPin = complaintNeedsPin(report);
                  return (
                    <tr
                      key={report.id}
                      className={`group cursor-pointer hover:bg-muted/35 ${isSelected ? 'bg-secondary/50' : ''}`}
                      // A shortcut for the mouse. The Complaint ID link is what the keyboard and screen readers use.
                      onClick={event => { if (rowClickOpens(event.target)) onOpen(report.id); }}
                    >
                      {canSelectRows && (
                        <td className="w-tap px-3 py-2.5 text-sm leading-tight">
                          <label className="-m-2 inline-flex min-h-tap w-tap cursor-pointer items-center justify-center">
                            <PlainTooltip label="Archived complaints cannot be selected" disabled={!report.archived} wrapDisabled>
                              <Checkbox
                                checked={isSelected}
                                disabled={report.archived}
                                onCheckedChange={() => onToggleRow(report.id)}
                                aria-label={`Select complaint ${report.complaintId}`}
                              />
                            </PlainTooltip>
                          </label>
                        </td>
                      )}
                      <td className="px-3 py-2.5 leading-tight">
                        <Link
                          to="/complaints/$id"
                          params={{ id: report.id }}
                          className="block rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                        >
                          <span className="block font-mono text-mono-sm font-semibold text-primary tabular-nums underline-offset-2 group-hover:underline">
                            {report.complaintId}
                          </span>
                          {report.caseNumber && (
                            <span className="mt-0.5 block font-mono text-mono-sm text-muted-foreground tabular-nums">
                              311 {report.caseNumber}
                            </span>
                          )}
                        </Link>
                      </td>
                      <td className="px-3 py-2.5 leading-tight">
                        <span className="block max-w-[280px] truncate font-label text-label-md text-foreground">
                          {report.address || 'Location pending'}
                        </span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-1.5 font-body text-body-sm text-muted-foreground">
                          <span className="tabular-nums">
                            {[report.crossStreet, report.zipCode].filter(Boolean).join(' · ') || report.locationType}
                          </span>
                          {needsPin && (
                            <span className="inline-flex items-center gap-1 rounded bg-accent px-1.5 py-0.5 font-label text-label-sm text-accent-foreground">
                              <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                              Needs pin
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-body text-body-sm leading-tight tabular-nums">
                        {formatFullDay(report.dateReceived) || <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="px-3 py-2.5 font-body text-body-sm leading-tight">
                        {report.complaintType.split('/').at(-1)?.trim() || <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="px-3 py-2.5 leading-tight"><StatusBadge report={report} /></td>
                      <td className="px-3 py-2.5 leading-tight tabular-nums">
                        <QueuePestecBadges pestec={report.pestec} empty={<span className="text-muted-foreground">—</span>} />
                      </td>
                      <td className="px-3 py-2.5 font-body text-body-sm leading-tight">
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
                      <label className="flex w-tap shrink-0 cursor-pointer items-center justify-center pl-2">
                        <PlainTooltip label="Archived complaints cannot be selected" disabled={!report.archived} wrapDisabled>
                          <Checkbox
                            className="h-5 w-5"
                            checked={isSelected}
                            disabled={report.archived}
                            onCheckedChange={() => onToggleRow(report.id)}
                            aria-label={`Select complaint ${report.complaintId}`}
                          />
                        </PlainTooltip>
                      </label>
                    )}
                    <Link to="/complaints/$id" params={{ id: report.id }} className="block min-w-0 flex-1 px-3.5 py-3 text-left transition-colors hover:bg-muted/35 active:bg-muted/50">
                      <span className="flex items-center justify-between gap-3">
                        <span className="font-mono text-mono-sm font-semibold text-primary tabular-nums">{report.complaintId}</span>
                        <StatusBadge report={report} />
                      </span>
                      <span className="mt-1 block font-label text-label-md leading-snug">{report.address || 'Location pending'}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 font-body text-body-sm text-muted-foreground">
                        <span className="tabular-nums">{formatFullDay(report.dateReceived) || 'No date'}</span>
                        <span aria-hidden="true">·</span>
                        <InspectorName report={report} names={inspectorNames} userId={userId} />
                        {needsPin && (
                          <span className="inline-flex items-center gap-1 rounded bg-accent px-1.5 py-0.5 font-label text-label-sm text-accent-foreground">
                            <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                            Needs pin
                          </span>
                        )}
                      </span>
                      {report.pestec && (report.pestec.state || report.pestec.unreviewed > 0) && (
                        <span className="mt-1.5 block tabular-nums"><QueuePestecBadges pestec={report.pestec} plain /></span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {total > pageSize && !isMapView && (
          <nav aria-label="Complaint pages" className="flex items-center justify-between gap-3 border-t border-border px-3 py-2.5 sm:px-4">
            <Button variant="outline" className="min-h-tap rounded font-label text-label-md hover:bg-muted hover:text-foreground" onClick={() => setPage(page - 1)} disabled={page <= 0 || refreshing}><ChevronLeft className="mr-1 h-4 w-4" aria-hidden="true" />Previous</Button>
            <p className="font-label text-label-sm text-muted-foreground tabular-nums">Page {page + 1} of {lastPage + 1} · {first}–{last} of {total}</p>
            <Button variant="outline" className="min-h-tap rounded font-label text-label-md hover:bg-muted hover:text-foreground" onClick={() => setPage(page + 1)} disabled={page >= lastPage || refreshing}>Next<ChevronRight className="ml-1 h-4 w-4" aria-hidden="true" /></Button>
          </nav>
        )}
      </section>
      {deliveryOff && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-accent/80 bg-accent/35 px-3.5 py-2.5 font-body text-body-sm text-accent-foreground">
          <p className="flex items-start gap-2.5"><Mail className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />Baiting requests can't be emailed to Pestec yet. Add a Pestec address in Settings to turn delivery on.</p>
          <Button variant="outline" size="sm" className="min-h-tap rounded bg-surface font-label text-label-md" onClick={onSettings}>Open Settings</Button>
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
    <label className="relative inline-flex min-h-tap w-full items-center justify-between gap-1.5 rounded border border-input bg-surface px-md font-label text-label-md transition-colors duration-state-change ease-state-change hover:bg-muted focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 sm:w-auto sm:justify-start">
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
    <th scope="col" aria-sort={sortState} className="px-3 py-2.5 font-label text-label-sm leading-tight">
      <button
        type="button"
        onClick={() => onSort(column)}
        className={`-my-2 inline-flex min-h-tap cursor-pointer items-center gap-1 rounded font-label text-label-sm transition-colors duration-state-change ease-state-change hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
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
const WHO_OPTIONS: Array<ToggleOption<QueueWho>> = [{ value: 'mine', label: 'Mine' }, { value: 'all', label: 'All' }];
const VIEW_OPTIONS: Array<ToggleOption<'list' | 'map'>> = [{ value: 'list', label: 'List' }, { value: 'map', label: 'Map' }];

/** Two options, so a segmented control rather than a menu. */
function Toggle<T extends string>({ label, options, value, onChange }: { label: string; options: Array<ToggleOption<T>>; value: T; onChange: (value: T) => void }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded border border-border bg-muted p-xs">
      {options.map(option => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={`min-h-tap min-w-[3.25rem] cursor-pointer rounded px-md font-label text-label-md transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
            value === option.value ? 'bg-surface text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function EmptyState({ title, body, action }: { title: string; body: string; action: ReactNode }) {
  return <div className="px-6 py-12 text-center sm:py-14"><span className="mx-auto grid h-12 w-12 place-items-center rounded-lg bg-primary/10 text-primary"><ClipboardList className="h-6 w-6" aria-hidden="true" /></span><h3 className="mt-3 font-label text-label-lg">{title}</h3><p className="mx-auto mt-1.5 max-w-md font-body text-body-sm text-muted-foreground">{body}</p>{action}</div>;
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
