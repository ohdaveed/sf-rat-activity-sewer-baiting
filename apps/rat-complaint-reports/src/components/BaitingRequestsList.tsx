import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import {
  ChevronDown,
  Download,
  ListChecks,
  RotateCcw,
  Search,
  Send,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Skeleton } from '@project/components/ui/skeleton';
import { exportBaitingRequestsCsv } from '../lib/baiting.functions';
import { saveCsv } from '../lib/csv-file';
import { formatDay } from '../lib/dates';
import { getMyAccess } from '../lib/reports.functions';
import {
  BAITING_LEVELS,
  BAITING_PESTEC_STATUS_FILTERS,
  BAITING_RANGES,
  BAITING_SIGNS,
  BAITING_STATUS_FILTERS,
} from '../lib/baiting.types';
import type {
  BaitingListFilters,
  BaitingPestecStatusFilter,
  BaitingRange,
  BaitingRequestListRow,
  BaitingSortDir,
  BaitingSortField,
  BaitingStatusFilter,
} from '../lib/baiting.types';
import { requestStatusLine } from '../lib/baiting-logic';
import type { RequestLineBadge } from '../lib/baiting-logic';
import { PESTEC_STATE_TITLE } from './queue-pestec';
import { LevelText } from './LevelText';
import { RichTooltip } from './RichTooltip';

const RANGE_LABELS: Record<BaitingRange, string> = {
  all: 'All dates',
  '30': 'Last 30 days',
  '90': 'Last 90 days',
  '180': 'Last 6 months',
  '365': 'Last 12 months',
};

export type BaitingListData = {
  records: BaitingRequestListRow[];
  total: number;
  page: number;
  pageSize: number;
  staff: Array<{ id: string; name: string }>;
  truncated: boolean;
  /** Some request, on any page, has only been test sent. */
  hasTestSends?: boolean;
};

/**
 * A request's status: one plain status, then a pill only where someone has to act.
 * `requestStatusLine` picks the words, so a row never says two things that disagree.
 */
function StatusBadges({ badges, className }: { badges: RequestLineBadge[]; className?: string }) {
  return (
    <>
      {badges.map(badge => (
        <RichTooltip key={badge.label} title={badge.label} description={PESTEC_STATE_TITLE[badge.state]}>
          <button
            type="button"
            onClick={e => e.stopPropagation()}
            className="inline-flex rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Badge tone={badge.tone} className={className}>{badge.label}</Badge>
          </button>
        </RichTooltip>
      ))}
    </>
  );
}

// The list has no column headers to sort by, so one list offers every order. Status goes in the order a request moves.
const SORT_OPTIONS: Array<{ sortBy: BaitingSortField; sortDir: BaitingSortDir; label: string }> = [
  { sortBy: 'dateObserved', sortDir: 'desc', label: 'Date observed, newest first' },
  { sortBy: 'dateObserved', sortDir: 'asc', label: 'Date observed, oldest first' },
  { sortBy: 'status', sortDir: 'asc', label: 'Status, not sent first' },
  { sortBy: 'status', sortDir: 'desc', label: 'Status, closed first' },
  { sortBy: 'activityLevel', sortDir: 'desc', label: 'Activity level, highest first' },
  { sortBy: 'activityLevel', sortDir: 'asc', label: 'Activity level, lowest first' },
  { sortBy: 'location', sortDir: 'asc', label: 'Location, A to Z' },
  { sortBy: 'location', sortDir: 'desc', label: 'Location, Z to A' },
  { sortBy: 'requestedBy', sortDir: 'asc', label: 'Requested by, A to Z' },
  { sortBy: 'requestedBy', sortDir: 'desc', label: 'Requested by, Z to A' },
];

export function BaitingRequestsListView({
  data,
  filters,
  onFiltersChange,
}: {
  data: BaitingListData;
  filters: BaitingListFilters;
  onFiltersChange: (next: BaitingListFilters) => void;
}) {
  const access = useQuery({ queryKey: ['supervisors', 'me'], queryFn: () => getMyAccess(), staleTime: 60_000 });
  const [searchInput, setSearchInput] = useState(filters.q);
  const [exporting, setExporting] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);

  useEffect(() => {
    setSearchInput(filters.q);
  }, [filters.q]);

  useEffect(() => {
    if (searchInput === filters.q) return;
    const timer = window.setTimeout(() => {
      onFiltersChange({ ...filters, q: searchInput, page: 0 });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput, filters, onFiltersChange]);

  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));
  // "Test send" is offered only while a test send exists, or a link asked for it.
  const statusOptions = BAITING_STATUS_FILTERS.filter(option => option !== 'Test send' || data.hasTestSends || filters.status === 'Test send');
  const hasFilters = Boolean(
    filters.who === 'mine'
    || filters.q.trim()
    || filters.status !== 'All'
    || filters.pestecStatus !== 'All'
    || filters.sign
    || filters.level
    || filters.tech
    || filters.range !== 'all',
  );

  // Search and All/Mine stay in view, so the button counts only what it hides.
  const foldedCount = [
    filters.status !== 'All',
    filters.pestecStatus !== 'All',
    filters.sign,
    filters.level,
    filters.tech,
    filters.range !== 'all',
  ].filter(Boolean).length;

  const handleExport = async () => {
    setExporting(true);
    try {
      const { csv, count } = await exportBaitingRequestsCsv({
        data: {
          who: filters.who,
          q: filters.q,
          status: filters.status,
          pestecStatus: filters.pestecStatus,
          sign: filters.sign as '' | (typeof BAITING_SIGNS)[number],
          level: filters.level as '' | (typeof BAITING_LEVELS)[number],
          tech: filters.tech,
          range: filters.range,
          sortBy: filters.sortBy,
          sortDir: filters.sortDir,
        },
      });
      saveCsv('sewer-baiting-requests', csv);
      toast.success(`Exported ${count.toLocaleString()} baiting request${count === 1 ? '' : 's'} (no complainant PII).`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not export CSV.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-label text-label-md text-primary">
            <Send className="h-4 w-4" aria-hidden="true" />
            Pestec
          </p>
          <h1 className="mt-1 font-headline text-headline-md tracking-tight sm:text-headline-lg">Baiting requests</h1>
          <p className="mt-1 font-body text-body-sm text-muted-foreground">
            Search, filter, export, and track baiting requests sent to Pestec.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-tap cursor-pointer rounded font-label text-label-md"
            onClick={() => void handleExport()}
            disabled={exporting || data.total === 0}
          >
            <Download className="mr-2 h-4 w-4" aria-hidden="true" />
            {exporting ? 'Exporting...' : 'Export CSV'}
          </Button>
          {/* From 640px the top bar already has Review, so this would be a second button for it. On a phone Review sits under More. */}
          {access.data?.isSupervisor && (
            <Button asChild className="min-h-tap rounded font-label text-label-md sm:hidden">
              <Link to="/review"><ListChecks className="mr-2 h-4 w-4" aria-hidden="true" />Review activity</Link>
            </Button>
          )}
        </div>
      </header>

      <div className="space-y-3 rounded-lg border border-border bg-surface p-3 panel-shadow sm:p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div role="group" aria-label="Show requests" className="inline-flex shrink-0 gap-1 self-start rounded-lg border border-border bg-surface p-1 sm:self-auto">
            {(['all', 'mine'] as const).map(scope => (
              <button
                key={scope}
                type="button"
                aria-pressed={filters.who === scope}
                onClick={() => onFiltersChange({ ...filters, who: scope, page: 0 })}
                className={`min-h-tap min-w-[3.75rem] cursor-pointer rounded px-3 font-label text-label-md font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                  filters.who === scope ? 'bg-primary text-on-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
              >
                {scope === 'all' ? 'All' : 'Mine'}
              </button>
            ))}
          </div>

          <div className="flex min-w-0 flex-1 items-center gap-2">
            <label className="relative min-w-0 flex-1">
              <span className="sr-only">Search baiting requests</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                className="min-h-tap rounded bg-surface pl-9 font-body text-body-md sm:text-body-sm"
                value={searchInput}
                onChange={event => setSearchInput(event.target.value)}
                placeholder="Search location, ZIP, Complaint ID, or SBR #"
              />
            </label>
            <Button
              type="button"
              variant="outline"
              aria-expanded={filtersOpen}
              aria-controls="request-filters"
              onClick={() => setFiltersOpen(open => !open)}
              className="min-h-tap shrink-0 rounded px-3 font-label text-label-md tabular-nums sm:hidden"
            >
              Filters{foldedCount > 0 && ` (${foldedCount})`}
              <ChevronDown className={`ml-1.5 h-4 w-4 ${filtersOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
            </Button>
          </div>

          {hasFilters && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="min-h-tap cursor-pointer gap-1.5 rounded font-label text-label-md text-link hover:text-link"
              onClick={() =>
                onFiltersChange({
                  who: 'all',
                  q: '',
                  status: 'All',
                  pestecStatus: 'All',
                  sign: '',
                  level: '',
                  tech: '',
                  range: 'all',
                  sortBy: 'dateObserved',
                  sortDir: 'desc',
                  page: 0,
                })
              }
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Reset
            </Button>
          )}
        </div>
        {filters.who === 'mine' && <p className="text-sm text-muted-foreground">Requests you sent, or with activity you logged.</p>}

        <div id="request-filters" className={`${filtersOpen ? 'grid' : 'hidden sm:grid'} grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6`}>
          <FilterSelect
            id="br-status"
            label="Delivery status"
            value={filters.status}
            onChange={status => onFiltersChange({ ...filters, status: status as BaitingStatusFilter, page: 0 })}
            options={statusOptions.map(s => ({ value: s, label: s }))}
          />
          <FilterSelect
            id="br-pestec-status"
            label="Pestec status"
            value={filters.pestecStatus}
            onChange={pestecStatus => onFiltersChange({ ...filters, pestecStatus: pestecStatus as BaitingPestecStatusFilter, page: 0 })}
            options={BAITING_PESTEC_STATUS_FILTERS.map(s => ({ value: s, label: s === 'Responded' ? 'Partly treated or not finished' : s }))}
          />
          <FilterSelect
            id="br-sign"
            label="Activity sign"
            value={filters.sign}
            onChange={sign => onFiltersChange({ ...filters, sign, page: 0 })}
            emptyLabel="All signs"
            options={BAITING_SIGNS.map(s => ({ value: s, label: s }))}
          />
          <FilterSelect
            id="br-level"
            label="Activity level"
            value={filters.level}
            onChange={level => onFiltersChange({ ...filters, level, page: 0 })}
            emptyLabel="All levels"
            options={BAITING_LEVELS.map(l => ({ value: l, label: l }))}
          />
          <FilterSelect
            id="br-tech"
            label="Requested by"
            value={filters.tech}
            onChange={tech => onFiltersChange({ ...filters, tech, page: 0 })}
            emptyLabel="All staff"
            options={data.staff.map(member => ({ value: member.id, label: member.name }))}
          />
          <FilterSelect
            id="br-range"
            label="Date observed"
            value={filters.range}
            onChange={range => onFiltersChange({ ...filters, range: range as BaitingRange, page: 0 })}
            options={BAITING_RANGES.map(r => ({ value: r, label: RANGE_LABELS[r] }))}
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-border bg-surface panel-shadow">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border px-4 py-3">
          <p className="font-label text-label-md font-medium tabular-nums text-foreground" aria-live="polite">
            {data.total.toLocaleString()} request{data.total === 1 ? '' : 's'}
          </p>
          <label htmlFor="br-sort" className="flex min-w-0 items-center gap-2 font-label text-label-md text-muted-foreground">
            <span className="shrink-0">Sort by</span>
            <select
              id="br-sort"
              value={`${filters.sortBy}:${filters.sortDir}`}
              onChange={event => {
                const [sortBy, sortDir] = event.target.value.split(':') as [BaitingSortField, BaitingSortDir];
                onFiltersChange({ ...filters, sortBy, sortDir, page: 0 });
              }}
              className="min-h-tap min-w-0 cursor-pointer rounded border border-input bg-surface px-3 font-body text-body-md text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 sm:text-body-sm"
            >
              {SORT_OPTIONS.map(option => <option key={`${option.sortBy}:${option.sortDir}`} value={`${option.sortBy}:${option.sortDir}`}>{option.label}</option>)}
            </select>
          </label>
        </div>

        {data.records.length === 0 ? (
          <div className="p-10 text-center">
            <p className="font-body text-body-sm font-medium text-foreground">No baiting requests match these filters.</p>
            <p className="mt-1 font-label text-label-sm text-muted-foreground">
              Try a different search or filter.
            </p>
          </div>
        ) : (
          // One list at every width. On a phone a row that needs action stacks: status, then its pills.
          // From 768px it is a compact row: the status ends the line under the location and the pills sit at the right.
          <ul className="divide-y">
            {data.records.map(row => {
              // At most two pills, test first. A status that didn't fit is in `status`, as text.
              const { text: status, pills } = requestStatusLine(row);
              // On a phone the status has its own line only when a pill follows it. With no pill it ends the
              // line under the location, as it does from 768px, so a calm row is one line shorter.
              const ownLine = pills.length > 0;
              const complaint = row.complaintId || row.complaintIdEntered;
              const details = [
                row.activityLevel && <LevelText key="level" level={row.activityLevel} className="text-xs" />,
                row.observedRodentActivity.join(', '),
                row.cockroachesInCatchBasin && 'Catch-basin roaches',
                complaint && (
                  <span key="complaint" className="whitespace-nowrap">
                    Complaint{' '}
                    {/* A link inside a row that is itself a link. It sits above the row's link, and on a phone
                        `before` grows the place to tap to 44px tall without moving the words. */}
                    {row.complaintRecordId ? (
                      <Link
                        to="/complaints/$id"
                        params={{ id: row.complaintRecordId }}
                        className="relative z-10 inline-block font-mono text-mono-sm tabular-nums text-link underline underline-offset-2 before:absolute before:-inset-x-2 before:-inset-y-3.5 hover:decoration-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:before:hidden"
                      >
                        {complaint}
                      </Link>
                    ) : <span className="font-mono text-mono-sm tabular-nums">{complaint}</span>}
                  </span>
                ),
                <span key="observed" className="tabular-nums">{formatDay(row.dateActivityObserved)}</span>,
                row.requestedByName,
              ].filter(Boolean);
              return (
                <li key={row.id} className="relative grid gap-y-2 px-4 py-3.5 transition hover:bg-secondary/40 active:bg-muted/60 md:grid-cols-[minmax(0,1fr)_auto] md:gap-x-4 md:gap-y-1.5">
                  <div className="min-w-0">
                    <p className="font-body text-body-md font-semibold">
                      {/* The link covers the whole row, so the row is one tap target and its name is the location.
                          It is blue and underlined, as links are everywhere else, so the row reads as one that opens. */}
                      <Link
                        to="/baiting-requests/$id"
                        params={{ id: row.id }}
                        className="text-link underline underline-offset-2 after:absolute after:inset-0 hover:decoration-2 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
                      >
                        {row.locationOfSewer || 'Location not entered'}
                      </Link>
                    </p>
                    <p className="mt-0.5 font-label text-label-sm tabular-nums text-muted-foreground">
                      {/* A phone drops the word "Cross:" so the line has room for the status. A screen reader still says it. */}
                      {[
                        row.requestNumber && <span key="req" className="font-mono text-mono-sm tabular-nums">{row.requestNumber}</span>,
                        row.crossStreet && <span key="cross"><span className="sr-only md:not-sr-only">Cross: </span>{row.crossStreet}</span>,
                        row.zipCode,
                      ].filter(Boolean).flatMap((part, index) => (index ? [' · ', part] : [part]))}
                      {/* The dot stays with the ZIP code, so a status that wraps never starts its line with a dot. */}
                      {status.length > 0 && <span aria-hidden="true" className={ownLine ? 'hidden md:inline' : undefined}>{'\u00A0· '}</span>}
                      {status.length > 0 && (
                        <span data-request-status className={ownLine ? 'mt-2 flex flex-wrap items-center gap-x-1.5 md:mt-0 md:inline-flex' : 'inline-flex flex-wrap items-center gap-x-1.5'}>
                          <StatusBadges badges={status} className={ownLine ? 'md:text-xs md:font-medium' : 'text-xs font-medium'} />
                        </span>
                      )}
                    </p>
                  </div>
                  {pills.length > 0 && (
                    <div data-request-pills className="flex flex-wrap items-center gap-1.5 md:col-start-2 md:row-start-1 md:max-w-md md:justify-end md:self-start">
                      <StatusBadges badges={pills} />
                    </div>
                  )}
                  <p className="font-label text-label-sm text-muted-foreground md:col-span-2">
                    {details.flatMap((part, index) => (index ? [' · ', part] : [part]))}
                  </p>
                </li>
              );
            })}
          </ul>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-3">
          <span className="font-label text-label-sm tabular-nums text-muted-foreground">
            Page {filters.page + 1} of {totalPages}
          </span>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-tap cursor-pointer rounded font-label text-label-md"
              disabled={filters.page === 0}
              onClick={() => onFiltersChange({ ...filters, page: Math.max(0, filters.page - 1) })}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-tap cursor-pointer rounded font-label text-label-md"
              disabled={filters.page + 1 >= totalPages}
              onClick={() => onFiltersChange({ ...filters, page: filters.page + 1 })}
            >
              Next
            </Button>
          </div>
        </div>
      </div>

      {data.truncated && (
        <p className="font-label text-label-sm tabular-nums text-muted-foreground">
          This list has only the newest 2,000 baiting requests. Older ones aren’t shown, even with filters on.
        </p>
      )}
    </div>
  );
}

export function BaitingRequestsLoading() {
  return (
    <div className="space-y-5">
      <Skeleton className="h-16 w-72" />
      <Skeleton className="h-28 rounded-lg" />
      <Skeleton className="h-96 rounded-lg" />
    </div>
  );
}

function FilterSelect({
  id,
  label,
  value,
  onChange,
  emptyLabel,
  options,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  emptyLabel?: string;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <label htmlFor={id} className="block">
      <span className="mb-1 block font-label text-label-sm font-medium text-muted-foreground">{label}</span>
      <select
        id={id}
        value={value}
        onChange={event => onChange(event.target.value)}
        className="min-h-tap w-full cursor-pointer rounded border border-input bg-surface px-3 font-body text-body-md text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 sm:text-body-sm"
      >
        {emptyLabel && <option value="">{emptyLabel}</option>}
        {options.map(option => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
