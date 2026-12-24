import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bug,
  ChevronDown,
  Download,
  Droplets,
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
import { requestStatusClass } from '../lib/status';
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
  BaitingSortField,
  BaitingStatusFilter,
} from '../lib/baiting.types';
import { PESTEC_NOT_SENT, isTestSendOnly, requestListPestecLabel, requestPestecState } from '../lib/baiting-logic';
import { pestecLateWord } from '../lib/pestec-timing';
import { PESTEC_STATE_TITLE, pestecStateClass } from './queue-pestec';

const RANGE_LABELS: Record<BaitingRange, string> = {
  all: 'All dates',
  '30': 'Last 30 days',
  '90': 'Last 90 days',
  '180': 'Last 6 months',
  '365': 'Last 12 months',
};

function levelClass(level: string): string {
  switch (level) {
    case 'High':
      return 'border-transparent bg-destructive-soft text-destructive shadow-none';
    case 'Moderate':
      return 'border-transparent bg-muted text-foreground shadow-none';
    case 'Low':
      return 'border-transparent bg-success-soft text-success shadow-none';
    default:
      return 'border-transparent bg-muted text-muted-foreground shadow-none';
  }
}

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
 * Pestec's side of a row. "Not sent" has no state to colour, so the table says it in plain words.
 * A phone card leaves it out: the Delivery pill beside it already says so.
 */
function PestecStatus({ row, showNotSent = false }: { row: BaitingRequestListRow; showNotSent?: boolean }) {
  const state = pestecLateWord(row) ?? requestPestecState(row);
  if (state === PESTEC_NOT_SENT) return showNotSent ? <span className="whitespace-nowrap text-xs font-medium text-muted-foreground">{PESTEC_NOT_SENT}</span> : null;
  return <Badge className={pestecStateClass(state)} title={PESTEC_STATE_TITLE[state]}>{requestListPestecLabel(row)}</Badge>;
}

const TestSendPill = () => <Badge className={pestecStateClass('Test send')} title={PESTEC_STATE_TITLE['Test send']}>Test send</Badge>;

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

  const toggleSort = (field: BaitingSortField) => {
    if (filters.sortBy === field) {
      onFiltersChange({ ...filters, sortDir: filters.sortDir === 'asc' ? 'desc' : 'asc', page: 0 });
    } else {
      onFiltersChange({ ...filters, sortBy: field, sortDir: field === 'location' || field === 'requestedBy' ? 'asc' : 'desc', page: 0 });
    }
  };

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
          <p className="flex items-center gap-2 text-sm font-medium text-primary">
            <Send className="h-4 w-4" aria-hidden="true" />
            Pestec
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Baiting requests</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Search, filter, export, and track baiting requests sent to Pestec.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            className="h-11 cursor-pointer"
            onClick={() => void handleExport()}
            disabled={exporting || data.total === 0}
          >
            <Download className="mr-2 h-4 w-4" aria-hidden="true" />
            {exporting ? 'Exporting...' : 'Export CSV'}
          </Button>
          {/* From 640px the top bar already has Review, so this would be a second button for it. On a phone Review sits under More. */}
          {access.data?.isSupervisor && (
            <Button asChild className="h-11 sm:hidden">
              <Link to="/review"><ListChecks className="mr-2 h-4 w-4" aria-hidden="true" />Review activity</Link>
            </Button>
          )}
        </div>
      </header>

      <div className="space-y-3 rounded-lg border bg-card p-3 panel-shadow sm:p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div role="group" aria-label="Show requests" className="inline-flex shrink-0 gap-1 rounded-lg border bg-card p-1">
            {(['all', 'mine'] as const).map(scope => (
              <button
                key={scope}
                type="button"
                aria-pressed={filters.who === scope}
                onClick={() => onFiltersChange({ ...filters, who: scope, page: 0 })}
                className={`min-h-11 min-w-[3.75rem] cursor-pointer rounded-md px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                  filters.who === scope ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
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
                className="h-11 pl-9 text-base sm:text-sm"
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
              className="h-11 shrink-0 px-3 sm:hidden"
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
              className="h-11 cursor-pointer gap-1.5 text-link hover:text-link"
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

      <div className="overflow-hidden rounded-lg border bg-card panel-shadow">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <p className="text-sm font-medium text-foreground" aria-live="polite">
            {data.total.toLocaleString()} request{data.total === 1 ? '' : 's'}
          </p>
          <p className="text-xs text-muted-foreground">
            Page {filters.page + 1} of {totalPages}
          </p>
        </div>

        {data.records.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-foreground">No baiting requests match these filters.</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Try a different search or filter.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop table (keyboard-scrollable region per WCAG 1.4.10) */}
            <div
              tabIndex={0}
              role="region"
              aria-label="Baiting requests table"
              className="hidden overflow-x-auto lg:block"
            >
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Baiting requests</caption>
                <thead className="border-b bg-muted/40 text-xs font-semibold text-muted-foreground">
                  <tr>
                    <SortTh field="location" label="Location" current={filters} onSort={toggleSort} />
                    <th scope="col" className="px-4 py-3">Complaint</th>
                    <th scope="col" className="px-4 py-3">Activity observed</th>
                    <SortTh field="activityLevel" label="Level" current={filters} onSort={toggleSort} />
                    <SortTh field="requestedBy" label="Requested by" current={filters} onSort={toggleSort} />
                    <SortTh field="dateObserved" label="Observed" current={filters} onSort={toggleSort} />
                    <SortTh field="status" label="Delivery" current={filters} onSort={toggleSort} />
                    <th scope="col" className="px-4 py-3">Pestec status</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.records.map(row => (
                    <tr key={row.id} className="transition hover:bg-secondary/40">
                      <td className="px-4 py-3">
                        <Link
                          to="/baiting-requests/$id"
                          params={{ id: row.id }}
                          className="font-medium text-link underline underline-offset-2"
                        >
                          {row.locationOfSewer || 'Location not entered'}
                        </Link>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                          {row.requestNumber && <span className="font-mono">{row.requestNumber}</span>}
                          {row.crossStreet && <span>Cross: {row.crossStreet}</span>}
                          {row.zipCode && <span className="font-mono">{row.zipCode}</span>}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">
                        {row.complaintRecordId ? (
                          <Link
                            to="/complaints/$id"
                            params={{ id: row.complaintRecordId }}
                            className="text-link underline underline-offset-2"
                          >
                            {row.complaintId || row.complaintIdEntered}
                          </Link>
                        ) : (
                          <span className="text-muted-foreground">{row.complaintIdEntered || '-'}</span>
                        )}
                      </td>
                      <td className="max-w-xs px-4 py-3 text-xs">
                        <p className="truncate text-foreground">{row.observedRodentActivity.join(', ') || '-'}</p>
                        {(row.cockroachesInCatchBasin || row.mosquitoLarvaeInCatchBasin) && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {row.cockroachesInCatchBasin && (
                              <Badge className="border-transparent bg-muted text-foreground shadow-none">
                                <Bug className="mr-1 h-3 w-3" aria-hidden="true" />
                                Catch-basin roaches
                              </Badge>
                            )}
                            {row.mosquitoLarvaeInCatchBasin && (
                              <Badge className="border-transparent bg-accent text-accent-foreground shadow-none">
                                <Droplets className="mr-1 h-3 w-3" aria-hidden="true" />
                                Mosquito larvae
                              </Badge>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {row.activityLevel ? <Badge className={levelClass(row.activityLevel)}>{row.activityLevel}</Badge> : '-'}
                      </td>
                      <td className="px-4 py-3 text-xs text-foreground">{row.requestedByName}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
                        {formatDay(row.dateActivityObserved) || '-'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          <Badge className={requestStatusClass(row.status, true)}>{row.status}</Badge>
                          {isTestSendOnly(row) && <TestSendPill />}
                          {row.needsResend && (
                            <Badge className="border-transparent bg-accent text-accent-foreground shadow-none">
                              Edited: resend
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {/* Never a bare dash: every word here is one the Pestec status filter offers. */}
                        <PestecStatus row={row} showNotSent />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile stacked rows */}
            <ul className="divide-y lg:hidden">
              {data.records.map(row => (
                <li key={row.id}>
                  <Link
                    to="/baiting-requests/$id"
                    params={{ id: row.id }}
                    className="block space-y-2 px-4 py-3.5 transition active:bg-muted/60"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-foreground">{row.locationOfSewer || 'Location not entered'}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {[row.requestNumber, row.crossStreet ? `Cross: ${row.crossStreet}` : '', row.zipCode]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                      {row.activityLevel && <Badge className={`shrink-0 whitespace-nowrap ${levelClass(row.activityLevel)}`}>{row.activityLevel}</Badge>}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 whitespace-nowrap">
                      <Badge className={requestStatusClass(row.status, true)}>{row.status}</Badge>
                      {isTestSendOnly(row) && <TestSendPill />}
                      <PestecStatus row={row} />
                      {row.needsResend && (
                        <Badge className="border-transparent bg-accent text-accent-foreground shadow-none">
                          Edited: resend
                        </Badge>
                      )}
                      {row.cockroachesInCatchBasin && (
                        <Badge className="border-transparent bg-muted text-foreground shadow-none">
                          Catch-basin roaches
                        </Badge>
                      )}
                      {row.mosquitoLarvaeInCatchBasin && (
                        <Badge className="border-transparent bg-accent text-accent-foreground shadow-none">
                          Mosquito larvae
                        </Badge>
                      )}
                    </div>

                    <p className="text-xs text-muted-foreground">
                      {[
                        row.observedRodentActivity.join(', '),
                        row.complaintId || row.complaintIdEntered ? `Complaint ${row.complaintId || row.complaintIdEntered}` : '',
                        formatDay(row.dateActivityObserved),
                        row.requestedByName,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}

        <div className="flex items-center justify-between gap-3 border-t px-4 py-3">
          <span className="text-xs text-muted-foreground">
            Page {filters.page + 1} of {totalPages}
          </span>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-11 cursor-pointer"
              disabled={filters.page === 0}
              onClick={() => onFiltersChange({ ...filters, page: Math.max(0, filters.page - 1) })}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-11 cursor-pointer"
              disabled={filters.page + 1 >= totalPages}
              onClick={() => onFiltersChange({ ...filters, page: filters.page + 1 })}
            >
              Next
            </Button>
          </div>
        </div>
      </div>

      {data.truncated && (
        <p className="text-xs text-muted-foreground">
          Showing the newest 2,000 baiting requests. Narrow your date range or filters to inspect older rows.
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

function SortTh({
  field,
  label,
  current,
  onSort,
}: {
  field: BaitingSortField;
  label: string;
  current: BaitingListFilters;
  onSort: (field: BaitingSortField) => void;
}) {
  const active = current.sortBy === field;
  const ariaSort = active ? (current.sortDir === 'asc' ? 'ascending' : 'descending') : 'none';
  return (
    <th scope="col" aria-sort={ariaSort} className="px-4 py-3">
      <button
        type="button"
        onClick={() => onSort(field)}
        className="inline-flex cursor-pointer items-center gap-1 font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {label}
        {active ? (
          current.sortDir === 'asc' ? (
            <ArrowUp className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          ) : (
            <ArrowDown className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          )
        ) : (
          <ArrowUpDown className="h-3.5 w-3.5 opacity-50" aria-hidden="true" />
        )}
      </button>
    </th>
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
      <span className="mb-1 block text-xs font-medium text-muted-foreground">{label}</span>
      <select
        id={id}
        value={value}
        onChange={event => onChange(event.target.value)}
        className="h-11 w-full cursor-pointer rounded-md border border-input bg-card px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 sm:text-sm"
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
