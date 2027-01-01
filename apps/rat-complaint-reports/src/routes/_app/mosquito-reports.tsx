import { useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronLeft, ChevronRight, ExternalLink, Navigation } from 'lucide-react';
import { z } from 'zod';
import { Loading } from '@project/components/ui/loading';
import { FilterChip } from '@project/components/ui/filter-chip';
import { SegmentedButtons } from '@project/components/ui/segmented-buttons';
import { EmptyState } from '@project/components/ui/empty-state';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { SearchBar } from '@project/components/ui/search-bar';
import { Skeleton } from '@project/components/ui/skeleton';
import { Switch } from '@project/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@project/components/ui/tabs';
import { Disclosure } from '@project/components/ui/disclosure';
import { CopyButton } from '../../components/CopyButton';
import { FilterSelect } from '../../components/FilterSelect';
import { monthlySummaryQuery, PurMonthlySummary } from '../../components/PurMonthlySummary';
import { PurTable } from '../../components/PurTable';
import { sfDateTime } from '../../lib/activity-row';
import { APPLIED_LABELS, APPLIED_RANGES, canCopyForPur, purSummaryText, recentMonths, type AppliedRange } from '../../lib/pur-log';
import { CorrectionHistory } from '../../components/CorrectionHistory';
import { LevelText } from '../../components/LevelText';
import { CorrectMosquitoReport, SendMissedAlert } from '../../components/MosquitoCorrection';
import { PesticideList, appliedTime } from '../../components/PesticideCorrection';
import { MOSQUITO_RESULTS_ID, PurBlocked, PurDone, PurHistoryList, PurMarkButton, PurNotNeeded, usePur } from '../../components/PurStatus';
import { directionsFromHere } from '../../lib/directions-from-here';
import { directionsUrl, googleMapsUrl } from '../../lib/map-pins';
import { isPartlyInPur, purStatus } from '../../lib/pesticide';
import { BACKDATED_BADGE, PUR_BADGES, arrangeBadges } from '../../lib/status';
import { useSearchText } from '../../lib/use-search-text';
import { listMosquitoReports } from '../../lib/mosquito-reports.functions';
import { listPortalTransfers } from '../../lib/portal-transfer.functions';
import { PortalTransferHelper } from '../../components/PortalTransferHelper';
import { getMyAccess, listTechnicians } from '../../lib/reports.functions';

/** `report` is one report's id, from the button in its email. An old link with `pur=todo` opens the full list. `pur` and `q` keep the EPA number filter and the search after a reload. */
const searchSchema = z.object({ report: z.string().uuid().optional().catch(undefined), pur: z.literal('missing-epa').optional().catch(undefined), q: z.string().max(100).optional().catch(undefined),
  tech: z.string().max(100).optional().catch(undefined), applied: z.enum(APPLIED_RANGES).optional().catch(undefined),
  /** Adds the reports with nothing applied. */
  untreated: z.literal('show').optional().catch(undefined),
  /** The monthly summary and the portal-transfer helper. */
  view: z.enum(['monthly', 'portal']).optional().catch(undefined), portal: z.enum(['all', 'needs']).optional().catch(undefined), layout: z.literal('cards').optional().catch(undefined) });

type ReportsInput = { page: number; query: string; report?: string; technician?: string; applied?: AppliedRange; missingEpa: boolean; untreated: boolean };
/** The loader and the page share this, so the loader's answer is the one the page uses. */
const reportsQuery = ({ page, query, report, technician, applied, missingEpa, untreated }: ReportsInput) => queryOptions({
  queryKey: ['mosquitoReports', page, query, report ?? '', technician ?? '', applied ?? '', missingEpa, untreated],
  queryFn: () => listMosquitoReports({ data: { page, query, report, technician, applied, missingEpa, untreated } }),
  staleTime: 30_000,
});
const portalTransferQuery = (cursor: number, all: boolean) => queryOptions({
  // Under mosquitoReports, so every save that refreshes the list refreshes this too.
  queryKey: ['mosquitoReports', 'portal', all, cursor],
  queryFn: () => listPortalTransfers({ data: { cursor, all } }),
  staleTime: 30_000,
});

export const Route = createFileRoute('/_app/mosquito-reports')({
  validateSearch: search => searchSchema.parse(search),
  head: () => ({ meta: [{ title: 'Pesticide and PUR · SF Vector Activity Tracker' }] }),
  loaderDeps: ({ search }) => ({ report: search.report, query: search.q ?? '', technician: search.report ? undefined : search.tech, applied: search.report ? undefined : search.applied, missingEpa: search.pur === 'missing-epa' && !search.report, untreated: search.untreated === 'show', monthly: search.view === 'monthly' && !search.report, portal: search.view === 'portal' && !search.report, portalAll: search.portal === 'all' }),
  loader: async ({ context, deps }) => {
    const months = recentMonths();
    await Promise.all([
      !deps.monthly && !deps.portal && context.queryClient.query(reportsQuery({ page: 0, query: deps.query, report: deps.report, technician: deps.technician, applied: deps.applied, missingEpa: deps.missingEpa, untreated: deps.untreated })).catch(() => undefined),
      deps.monthly && context.queryClient.query(monthlySummaryQuery(months[0].value)).catch(() => undefined),
      deps.portal && context.queryClient.query(portalTransferQuery(0, deps.portalAll)).catch(() => undefined),
      !deps.monthly && !deps.portal && !deps.report && context.queryClient.query({ queryKey: ['staff', 'technicians'], queryFn: () => listTechnicians(), staleTime: 30_000 }).catch(() => undefined),
      context.queryClient.query({ queryKey: ['supervisors', 'me'], queryFn: () => getMyAccess(), staleTime: 60_000 }).catch(() => undefined),
    ]);
    return { months };
  },
  component: MosquitoReportsPage,
});

// Says what the time is the time of: each pesticide line below has its own, for when it was applied.
const seenTime = (value: string) => (Number.isFinite(Date.parse(value)) ? `Seen ${sfDateTime(value)}` : 'Time not recorded');

function MosquitoReportsPage() {
  const { months } = Route.useLoaderData();
  const { report, pur, q, tech, applied: appliedSearch, untreated: untreatedSearch, view, portal, layout } = Route.useSearch();
  const navigate = Route.useNavigate();
  const missingEpa = pur === 'missing-epa' && !report;
  const untreated = untreatedSearch === 'show';
  const [technician, applied] = report ? [undefined, undefined] : [tech, appliedSearch];
  const monthly = view === 'monthly' && !report;
  const portalView = view === 'portal' && !report;
  const portalAll = portal === 'all';
  const [transferCursors, setTransferCursors] = useState<number[]>([0]);
  const transferCursor = transferCursors.at(-1) ?? 0;
  const transfer = useQuery({ ...portalTransferQuery(transferCursor, portalAll), enabled: portalView });
  const asTable = !report && layout !== 'cards';
  // The list follows the address, which follows the search box.
  const query = q ?? '';
  const [search, setSearch] = useSearchText(query, next => void navigate({ search: prev => ({ ...prev, q: next }), replace: true, resetScroll: false }));
  const [page, setPage] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);
  // On a phone the button counts what it hides.
  const foldedCount = [technician, applied].filter(Boolean).length;
  const reports = useQuery({
    ...reportsQuery({ page, query, report, technician, applied, missingEpa, untreated }),
    enabled: !monthly && !portalView,
    // Keeps the old list up while a search or page loads. Not for the filters, or an empty list, whose message would be wrong.
    placeholderData: (previous, previousQuery) => (previous?.records.length && previousQuery?.queryKey[4] === (technician ?? '') && previousQuery.queryKey[5] === (applied ?? '') && previousQuery.queryKey[6] === missingEpa && previousQuery.queryKey[7] === untreated ? previous : undefined),
  });
  const data = reports.data;
  // Fixing the last report on the last page can empty it, with a filter on.
  if (page > 0 && data && !data.records.length) setPage(page - 1);
  const staff = useQuery({ queryKey: ['staff', 'technicians'], queryFn: () => listTechnicians(), staleTime: 30_000, enabled: !monthly && !portalView && !report });
  const filtered = Boolean(query || technician || applied);
  const filter = (next: Partial<ReturnType<typeof Route.useSearch>>) => { setPage(0); void navigate({ search: prev => ({ ...prev, ...next }), replace: true, resetScroll: false }); };
  const showAll = () => {
    setSearch('');
    setPage(0);
    void navigate({ search: { layout }, replace: true });
    // The button goes away, so keep the person's place.
    document.getElementById(MOSQUITO_RESULTS_ID)?.focus({ preventScroll: true });
  };
  // A link can name someone who has since left, so the menu still shows that a filter is on.
  const technicianOptions = (staff.data ?? []).map(person => ({ value: person.id, label: person.name?.trim() || person.email }));
  if (technician && !technicianOptions.some(option => option.value === technician)) technicianOptions.push({ value: technician, label: staff.isPending ? 'Loading…' : 'Someone not on the staff list' });
  const [untreatedCount, blockedCount] = [data?.untreatedTotal ?? 0, data?.blockedTotal ?? 0];
  const emptyText = report ? 'This report isn’t on the list. It may have been deleted, or its complaint archived.'
    : missingEpa ? 'No reports are missing an EPA registration number.'
    : untreatedCount && !untreated ? `Nothing on the list. ${untreatedCount === 1 ? 'One report with nothing applied matches' : `${untreatedCount} reports with nothing applied match`}.`
    : filtered ? 'No records match your search and filters.' : 'No pesticide applications yet. Add one from Log activity.';
  const [todoCount, enteredCount] = [data?.toDoTotal ?? 0, data?.enteredTotal ?? 0];
  const inPurTotal = todoCount + enteredCount;
  return (
    <div className={`mx-auto w-full space-y-5 ${report ? 'max-w-[840px]' : ''}`}>
      <header className="space-y-3">
        <h1 className="font-headline text-headline-md tracking-tight sm:text-headline-lg">Pesticide and PUR</h1>
        <p className="hidden font-body text-body-sm text-muted-foreground sm:block">Review each application, enter it in the state Pesticide Use Report (PUR), then mark it here.</p>
        <Button asChild variant="outline" className="min-h-tap"><Link to="/log">Log an application</Link></Button>
      </header>
      {!report && (
        <Tabs value={monthly ? 'monthly' : portalView ? 'portal' : 'reports'} onValueChange={next => {
          setTransferCursors([0]);
          void navigate({ search: prev => ({ ...prev, view: next === 'monthly' || next === 'portal' ? next : undefined }), replace: true, resetScroll: false });
        }}>
          <TabsList aria-label="PUR Log views" className="flex w-full flex-wrap sm:w-auto">
            <TabsTrigger value="reports" className="flex-1 sm:flex-none">By report</TabsTrigger>
            <TabsTrigger value="monthly" className="flex-1 sm:flex-none">Monthly summary</TabsTrigger>
            <TabsTrigger value="portal" className="flex-1 sm:flex-none">Portal helper</TabsTrigger>
          </TabsList>
          <TabsContent value="monthly" className="mt-5"><PurMonthlySummary months={months} /></TabsContent>
          <TabsContent value="portal" className="mt-5">
            {transfer.isPending ? <Loading label="Loading pesticide applications">{[0, 1, 2].map(row => <Skeleton key={row} className="h-52" />)}</Loading>
              : transfer.error || !transfer.data ? <EmptyState look="solid" role="alert" title="Pesticide applications didn’t load." action={<Button variant="outline" onClick={() => void transfer.refetch()}>Try again</Button>} />
                : <PortalTransferHelper data={transfer.data} all={portalAll} onAllChange={next => {
                  setTransferCursors([0]);
                  void navigate({ search: prev => ({ ...prev, portal: next ? 'all' : undefined }), replace: true, resetScroll: false });
                }} onNext={() => { if (transfer.data?.nextCursor != null) setTransferCursors(current => [...current, transfer.data!.nextCursor!]); }} onPrevious={() => setTransferCursors(current => current.slice(0, -1))} canPrevious={transferCursor > 0} />}
          </TabsContent>
          <TabsContent value="reports" className="mt-5 space-y-5">{list()}</TabsContent>
        </Tabs>
      )}
      {report && list()}
    </div>
  );

  function list() {
    return (
      <>
      {!report && inPurTotal + blockedCount > 0 && (
        <p className="font-label text-label-md tabular-nums">{enteredCount} of {inPurTotal} entered in PUR{blockedCount > 0 && ` · ${blockedCount} missing an EPA number`}</p>
      )}
      {report ? (
        <Button asChild variant="outline" className="min-h-tap font-label text-label-md"><Link to="/mosquito-reports" search={{}}>Show all pesticide records</Link></Button>
      ) : (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface p-sm">
          <SearchBar
            aria-label="Search mosquito reports"
            value={search}
            maxLength={100}
            onValueChange={next => { setSearch(next); setPage(0); }}
            placeholder="Location, product or EPA no."
            containerClassName="min-w-0 max-w-xl flex-1"
          />
          <Button
            type="button"
            variant="outline"
            aria-expanded={filtersOpen}
            aria-controls="pur-filters"
            onClick={() => setFiltersOpen(open => !open)}
            className="min-h-tap shrink-0 px-3 font-label text-label-md tabular-nums sm:hidden"
          >
            Filters{foldedCount > 0 && ` (${foldedCount})`}
            <ChevronDown className={filtersOpen ? 'rotate-180' : ''} aria-hidden="true" />
          </Button>
          {/* On a phone the chip gets its own line, so the search box keeps its width. */}
          {(blockedCount > 0 || missingEpa) && (
            <div className="flex w-full sm:contents">
              <FilterChip on={missingEpa} onClick={() => filter({ pur: missingEpa ? undefined : 'missing-epa', q: search.trim() || undefined })}>Missing EPA Reg. No. ({blockedCount})</FilterChip>
            </div>
          )}
          <div id="pur-filters" className={`${filtersOpen ? 'grid' : 'hidden sm:grid'} w-full grid-cols-1 gap-3 min-[400px]:grid-cols-2 lg:w-auto`}>
            <FilterSelect className="lg:w-48" label="Technician" value={technician ?? ''} onChange={next => filter({ tech: next || undefined })} all="All technicians" options={technicianOptions} />
            <FilterSelect className="lg:w-48" label="Date applied" value={applied ?? ''} onChange={next => filter({ applied: (next || undefined) as AppliedRange | undefined })} all="All dates" options={APPLIED_RANGES.map(value => ({ value, label: APPLIED_LABELS[value] }))} />
          </div>
        </div>
      )}
      {!report && (
        <div className={`${untreatedCount > 0 || untreated ? 'flex' : 'hidden lg:flex'} flex-wrap items-center justify-between gap-3`}>
          {(untreatedCount > 0 || untreated) && (
            <label className="inline-flex min-h-tap cursor-pointer items-center gap-sm font-label text-label-md">
              <Switch checked={untreated} onCheckedChange={next => filter({ untreated: next ? 'show' : undefined })} />
              Include reports with nothing applied ({untreatedCount})
            </label>
          )}
          {/* The table needs a wide screen, so a smaller one has the cards and no choice to make. */}
          <SegmentedButtons
            label="Show as" className="ml-auto hidden lg:inline-flex" value={layout ?? 'table'}
            options={[{ value: 'table', label: 'Table' }, { value: 'cards', label: 'Cards' }]}
            onChange={option => void navigate({ search: prev => ({ ...prev, layout: option === 'cards' ? 'cards' : undefined }), replace: true, resetScroll: false })}
          />
        </div>
      )}
      <p role="status" className="sr-only">{!data ? '' : data.total ? `${data.total} ${data.total === 1 ? 'report' : 'reports'}` : emptyText}</p>
      <div id={MOSQUITO_RESULTS_ID} tabIndex={-1} aria-label="Mosquito reports" role="region" className="space-y-5 outline-none">
        {reports.isPending ? (
          <Loading label="Loading mosquito reports">{[0, 1, 2].map(row => <Skeleton key={row} className="h-24" />)}</Loading>
        ) : !data ? (
          <EmptyState look="solid" role="alert" title="Mosquito reports didn’t load." action={<Button variant="outline" onClick={() => void reports.refetch()}>Try again</Button>} />
        ) : data.records.length ? (
          <>
            <h2 className="sr-only">Mosquito reports</h2>
            {asTable && <div className="hidden lg:block"><PurTable reports={data.records} /></div>}
            <ul className={`card-grid ${asTable ? 'lg:hidden' : ''}`} aria-label="Mosquito reports">{data.records.map(report => <ReportCard key={report.id} report={report} />)}</ul>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
              <p className="font-label text-label-sm tabular-nums text-muted-foreground">{page * data.pageSize + 1}–{page * data.pageSize + data.records.length} of {data.total}{!report && !untreated && untreatedCount > 0 && ` · ${data.total + untreatedCount} including reports with nothing applied`}</p>
              {data.total > data.pageSize && (
                <div className="flex gap-2">
                  <Button type="button" variant="outline" className="min-h-tap font-label text-label-md" disabled={page === 0 || reports.isFetching} onClick={() => setPage(value => value - 1)}><ChevronLeft className="mr-1 h-4 w-4" aria-hidden="true" />Previous</Button>
                  <Button type="button" variant="outline" className="min-h-tap font-label text-label-md" disabled={(page + 1) * data.pageSize >= data.total || reports.isFetching} onClick={() => setPage(value => value + 1)}>Next<ChevronRight className="ml-1 h-4 w-4" aria-hidden="true" /></Button>
                </div>
              )}
            </div>
          </>
        ) : (
          <EmptyState action={!report && (missingEpa || filtered) && <Button type="button" variant="outline" onClick={showAll}>Show all reports</Button>}>{emptyText}</EmptyState>
        )}
      </div>
      </>
    );
  }
}

function ReportCard({ report }: { report: Awaited<ReturnType<typeof listMosquitoReports>>['records'][number] }) {
  const status = purStatus(report.pesticides);
  const pur = usePur(report.pesticides, report.location);
  const linkClass = 'inline-flex min-h-tap items-center gap-1.5 font-label text-label-md text-link underline underline-offset-2';
  const treated = report.pesticides.length > 0;
  // At most two pills on a card. Backdated is a pill only when the PUR status isn't one. Otherwise it follows the date as a word.
  // Once it is in PUR, the line with the check mark says so, and who and when.
  const purBadge = status && !(status === 'added' && pur.last) && PUR_BADGES[status];
  const shown = arrangeBadges([purBadge, report.reportType === 'Backdated report' && BACKDATED_BADGE]);
  const backdatedWord = shown.text.some(spec => spec.label === BACKDATED_BADGE.label) && BACKDATED_BADGE.label;
  const badges = [...shown.pills, ...shown.text.filter(spec => spec.label !== BACKDATED_BADGE.label)];
  // What staff type into the state's Pesticide Use Report stays in view: the address, the site, when and who, and each product.
  // The pest is always mosquitoes, so it is only in the copied text. Everything else folds under More details.
  // A report with no pesticide records keeps what was seen in view: there is nothing to enter, and on an older report that line
  // can be the only place a pesticide is named.
  const seen = report.summary.charAt(0).toUpperCase() + report.summary.slice(1);
  // A product entered by mistake has nothing to type into PUR.
  const [applied, mistakes] = [report.pesticides.filter(item => !item.mistake), report.pesticides.filter(item => item.mistake)];
  // One time for the card when every product shares it. Products applied at different times each keep their own.
  const times = [...new Set((applied.length ? applied : mistakes).map(item => item.appliedAt))];
  const when = !treated ? seenTime(report.observedAt) : times.length === 1 ? appliedTime(times[0]) : '';
  const pinned = report.latitude !== null && report.longitude !== null;
  const hasDetails = treated || pinned || Boolean(report.notes) || report.corrections.length > 0 || pur.earlier > 0;
  return (
    <li className="rounded-lg border border-border bg-surface p-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3">
        {/* On a phone the status is always on its own line under the location, so every card has the same shape. From 768px it sits beside it. */}
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <h3 ref={pur.place} tabIndex={-1} className="w-full min-w-0 outline-none md:w-auto">{report.location || 'No address'}</h3>
          {badges.map(spec => <Badge key={spec.label} tone={spec.tone} icon={spec.icon}>{spec.label}</Badge>)}
        </div>
        {report.canCorrect && report.reportType && <CorrectMosquitoReport report={report} />}
      </div>
      {/* Each fact carries the dot after it, so a wrapped line never starts with a dot. */}
      <p className="mt-1 flex flex-wrap gap-x-1.5 font-body text-body-sm tabular-nums text-muted-foreground">
        {/* The site first, then the corner before the cross street, the way someone finds a catch basin on a map. */}
        {[report.answers.waterSource, report.answers.exactSpot, report.crossStreet && `Near ${report.crossStreet}`, report.zipCode].filter(Boolean).map((part, index, all) => <span key={part as string}>{part}{index < all.length - 1 && ' ·'}</span>)}
      </p>
      <p className="flex flex-wrap gap-x-1.5 font-body text-body-sm tabular-nums text-muted-foreground">
        {([when, backdatedWord, report.technicianName].filter(Boolean) as string[]).map((part, index, all) => <span key={part}>{part}{index < all.length - 1 && ' ·'}</span>)}
      </p>
      {!treated && <p className="mt-1 font-body text-body-sm">{report.level && <><LevelText level={report.level} noun="mosquito activity" /> · </>}{seen}</p>}
      {report.alertMissing && <SendMissedAlert id={report.id} location={report.location} canSend={report.canCorrect} />}
      <PesticideList items={applied} location={report.location} showTime={times.length > 1} showPur={isPartlyInPur(report.pesticides)} className="mt-3" />
      {report.pesticides.some(canCopyForPur) && <CopyButton className="-ml-4 mt-1 min-h-tap" done="Summary copied." aria-label={`Copy summary: ${report.location}`} text={() => purSummaryText(report)}>Copy summary</CopyButton>}
      <PurBlocked pur={pur} className="mt-3" />
      <PurNotNeeded pur={pur} olderPesticide={report.olderPesticide} className="mt-3" />
      <PurDone pur={pur} className="mt-3" />
      {(hasDetails || pur.due) && (
        // The drawer on the left and the main button at the bottom right from 768px. On a phone the button is last and full width.
        <div className="mt-3 flex flex-col gap-x-4 gap-y-2 border-t border-border pt-3 md:flex-row md:items-start md:justify-between">
          {hasDetails && (
            <Disclosure look="plain" className="min-w-0 flex-1 font-body text-body-sm text-muted-foreground" bodyClassName="space-y-1" label="More details">
                {treated && <p>{report.level && <><LevelText level={report.level} noun="mosquito activity" /> · </>}{seen}</p>}
                {treated && report.reportType && <p>{seenTime(report.observedAt)}</p>}
                {report.notes && <p className="whitespace-pre-wrap break-words">{report.notes}</p>}
                <CorrectionHistory items={report.corrections} />
                <PurHistoryList pur={pur} />
                <PesticideList items={mistakes} label="Entered by mistake" location={report.location} className="py-1" />
                {pinned && (
                  <p className="flex flex-wrap gap-x-4">
                    <a href={googleMapsUrl(report.latitude!, report.longitude!)} target="_blank" rel="noopener noreferrer" aria-label={`Open in Google Maps: ${report.location}`} className={linkClass}>Open in Google Maps<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /></a>
                    <a href={directionsUrl(report.latitude!, report.longitude!)} onClick={directionsFromHere} target="_blank" rel="noopener noreferrer" aria-label={`Get directions to ${report.location}`} className={linkClass}>Get directions<Navigation className="h-3.5 w-3.5" aria-hidden="true" /></a>
                  </p>
                )}
            </Disclosure>
          )}
          <PurMarkButton pur={pur} className="w-full md:ml-auto md:w-auto md:shrink-0" />
        </div>
      )}
    </li>
  );
}
