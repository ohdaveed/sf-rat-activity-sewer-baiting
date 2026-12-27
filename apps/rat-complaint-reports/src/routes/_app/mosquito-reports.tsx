import { useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { Check, ChevronLeft, ChevronRight, ExternalLink, Navigation, Search } from 'lucide-react';
import { z } from 'zod';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Skeleton } from '@project/components/ui/skeleton';
import { CorrectionHistory } from '../../components/CorrectionHistory';
import { HideDemoSwitch, readHideDemo, useHideDemo } from '../../components/HideDemoSwitch';
import { LevelText } from '../../components/LevelText';
import { CorrectMosquitoReport, SendMissedAlert } from '../../components/MosquitoCorrection';
import { PesticideList, appliedTime } from '../../components/PesticideCorrection';
import { MOSQUITO_RESULTS_ID, PurDone, PurHistoryList, PurMarkButton, PurToChange, usePur } from '../../components/PurStatus';
import { directionsFromHere } from '../../lib/directions-from-here';
import { directionsUrl, googleMapsUrl } from '../../lib/map-pins';
import { purStatus } from '../../lib/pesticide';
import { BACKDATED_BADGE, PUR_BADGES, arrangeBadges } from '../../lib/status';
import { useSearchText } from '../../lib/use-search-text';
import { listMosquitoReports } from '../../lib/mosquito-reports.functions';
import { getMyAccess } from '../../lib/reports.functions';

/** `report` is one report's id, from the button in its email. `pur` and `q` keep the PUR filter and the search after a reload. */
const searchSchema = z.object({ report: z.string().uuid().optional().catch(undefined), pur: z.literal('todo').optional().catch(undefined), q: z.string().max(100).optional().catch(undefined) });

type ReportsInput = { page: number; query: string; report?: string; purToDo: boolean; hideDemo: boolean };
/** The loader and the page share this, so the loader's answer is the one the page uses. */
const reportsQuery = ({ page, query, report, purToDo, hideDemo }: ReportsInput) => queryOptions({
  queryKey: ['mosquitoReports', page, query, report ?? '', purToDo, hideDemo],
  queryFn: () => listMosquitoReports({ data: { page, query, report, purToDo, hideDemo } }),
  staleTime: 30_000,
});

export const Route = createFileRoute('/_app/mosquito-reports')({
  validateSearch: search => searchSchema.parse(search),
  head: () => ({ meta: [{ title: 'PUR Log · SF Vector Activity and Treatment Tracker' }] }),
  loaderDeps: ({ search }) => ({ report: search.report, purToDo: search.pur === 'todo' && !search.report, query: search.q ?? '' }),
  loader: async ({ context, deps }) => {
    await Promise.all([
      // In the browser this reads the saved "Hide demo and test records" choice, as the page does, so the page uses this answer.
      // On the server there is no device storage and it is off.
      context.queryClient.query(reportsQuery({ page: 0, query: deps.query, report: deps.report, purToDo: deps.purToDo, hideDemo: readHideDemo() })).catch(() => undefined),
      context.queryClient.query({ queryKey: ['supervisors', 'me'], queryFn: () => getMyAccess(), staleTime: 60_000 }).catch(() => undefined),
    ]);
  },
  component: MosquitoReportsPage,
});

const dateTime = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Los_Angeles' });
// Says what the time is the time of: each pesticide line below has its own, for when it was applied.
const seenTime = (value: string) => (Number.isFinite(Date.parse(value)) ? `Seen ${dateTime.format(new Date(value))}` : 'Time not recorded');

function MosquitoReportsPage() {
  const { report, pur, q } = Route.useSearch();
  const navigate = Route.useNavigate();
  const purToDo = pur === 'todo' && !report;
  // The list follows the address, which follows the search box.
  const query = q ?? '';
  const [search, setSearch] = useSearchText(query, next => void navigate({ search: prev => ({ ...prev, q: next }), replace: true, resetScroll: false }));
  const [page, setPage] = useState(0);
  const [hideDemo, setHideDemo] = useHideDemo();
  const reports = useQuery({
    ...reportsQuery({ page, query, report, purToDo, hideDemo }),
    // Keeps the old list up while a search or page loads. Not for the filters, or an empty list, whose message would be wrong.
    placeholderData: (previous, previousQuery) => (previous?.records.length && previousQuery?.queryKey[4] === purToDo && previousQuery.queryKey[5] === hideDemo ? previous : undefined),
  });
  const data = reports.data;
  // Kept from the last answer, so the switch doesn't blink off while a filter loads.
  const [demoTotal, setDemoTotal] = useState(0);
  if (data && (data.demoTotal ?? 0) !== demoTotal) setDemoTotal(data.demoTotal ?? 0);
  // Marking the last report on the last page empties it.
  if (page > 0 && data && !data.records.length) setPage(page - 1);
  const showAll = () => {
    setSearch('');
    setPage(0);
    void navigate({ search: {}, replace: true });
    // The button goes away, so keep the person's place.
    document.getElementById(MOSQUITO_RESULTS_ID)?.focus({ preventScroll: true });
  };
  const emptyText = report ? 'This report isn’t on the list. It may have been deleted, or its complaint archived.'
    : purToDo ? (query ? 'Nothing to do in PUR matches that search.' : 'Nothing to do in PUR.')
    : query ? 'No reports match that search.' : 'No mosquito reports yet. They appear here when someone picks Mosquitoes in Log activity.';
  const todoCount = !data ? 0 : purToDo ? data.total : data.records.filter(r => {
    const s = purStatus(r.pesticides);
    return s === 'pending' || s === 'needs_updating';
  }).length;
  return (
    <div className="mx-auto w-full max-w-[840px] space-y-5">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-sm">
          <h1 className="font-headline text-headline-md tracking-tight sm:text-headline-lg">PUR Log</h1>
          {todoCount > 0 && (
            <span className="inline-flex items-center rounded-full bg-warning px-sm py-xs font-label text-label-sm font-semibold tabular-nums text-on-warning">
              {todoCount} to do
            </span>
          )}
        </div>
        <p className="font-body text-body-sm text-muted-foreground">Mosquito reports and the pesticide applied. Enter the pesticide in the state Pesticide Use Report (PUR) yourself, then mark it here. This app sends nothing to the state.</p>
      </header>
      {report ? (
        <Button asChild variant="outline" className="min-h-tap rounded font-label text-label-md"><Link to="/mosquito-reports" search={{}}>Show all mosquito reports</Link></Button>
      ) : (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface p-sm">
          <div className="relative w-full max-w-xl sm:w-auto sm:flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input type="search" aria-label="Search mosquito reports" value={search} maxLength={100} onChange={event => { setSearch(event.target.value); setPage(0); }} placeholder="Location, complaint or product" className="min-h-tap rounded bg-surface pl-9 font-body text-body-md sm:text-body-sm" />
          </div>
          <Button type="button" variant={purToDo ? 'secondary' : 'outline'} aria-pressed={purToDo} className={`min-h-tap rounded border font-label text-label-md hover:bg-secondary hover:text-on-secondary ${purToDo ? 'border-primary' : ''}`} onClick={() => { setPage(0); void navigate({ search: { pur: purToDo ? undefined : 'todo', q: search.trim() || undefined }, replace: true }); }}>{purToDo && <Check className="mr-1 h-4 w-4" aria-hidden="true" />}To do in PUR</Button>
        </div>
      )}
      {!report && <HideDemoSwitch hide={hideDemo} count={demoTotal} onChange={next => { setHideDemo(next); setPage(0); }} />}
      <p role="status" className="sr-only">{!data ? '' : data.total ? `${data.total} ${data.total === 1 ? 'report' : 'reports'}` : emptyText}</p>
      <div id={MOSQUITO_RESULTS_ID} tabIndex={-1} aria-label="Mosquito reports" role="region" className="space-y-5 outline-none">
        {reports.isPending ? (
          <div role="status" aria-label="Loading mosquito reports" className="space-y-3">{[0, 1, 2].map(row => <Skeleton key={row} className="h-24 w-full" />)}</div>
        ) : !data ? (
          <section role="alert" className="rounded-lg border border-border bg-surface p-6 text-center">
            <p className="font-semibold">Mosquito reports didn’t load.</p>
            <Button variant="outline" className="mt-3 min-h-tap rounded font-label text-label-md" onClick={() => void reports.refetch()}>Try again</Button>
          </section>
        ) : data.records.length ? (
          <>
            <ul className="space-y-3" aria-label="Mosquito reports">{data.records.map(report => <ReportCard key={report.id} report={report} toDoOnly={purToDo} />)}</ul>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
              <p className="font-label text-label-sm tabular-nums text-muted-foreground">{page * data.pageSize + 1}–{page * data.pageSize + data.records.length} of {data.total}</p>
              {data.total > data.pageSize && (
                <div className="flex gap-2">
                  <Button type="button" variant="outline" className="min-h-tap rounded font-label text-label-md" disabled={page === 0 || reports.isFetching} onClick={() => setPage(value => value - 1)}><ChevronLeft className="mr-1 h-4 w-4" aria-hidden="true" />Previous</Button>
                  <Button type="button" variant="outline" className="min-h-tap rounded font-label text-label-md" disabled={(page + 1) * data.pageSize >= data.total || reports.isFetching} onClick={() => setPage(value => value + 1)}>Next<ChevronRight className="ml-1 h-4 w-4" aria-hidden="true" /></Button>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="rounded-lg border border-dashed border-border bg-surface p-8 text-center font-body text-body-sm text-muted-foreground">
            <p>{emptyText}</p>
            {!report && (purToDo || query) && <Button type="button" variant="outline" className="mt-3 min-h-tap rounded font-label text-label-md" onClick={showAll}>Show all reports</Button>}
          </div>
        )}
      </div>
    </div>
  );
}

function ReportCard({ report, toDoOnly }: { report: Awaited<ReturnType<typeof listMosquitoReports>>['records'][number]; toDoOnly: boolean }) {
  const status = purStatus(report.pesticides);
  const pur = usePur(report.pesticides, report.location);
  const linkClass = 'inline-flex min-h-tap items-center gap-1.5 font-label text-label-md text-link underline underline-offset-2';
  const treated = report.pesticides.length > 0;
  // At most two pills on a card. Backdated is a pill only when the PUR status isn't one. Otherwise it follows the date as a word.
  // With "To do in PUR" on, nearly every card is Not in PUR yet, so there it is gray text and the cards
  // that need updating are the only ones with a pill. In the full list it stays a pill, to stand out from Added to PUR.
  const purBadge = status && (toDoOnly && status === 'pending' ? { ...PUR_BADGES.pending, tone: 'quiet' as const } : PUR_BADGES[status]);
  const shown = arrangeBadges([purBadge, report.reportType === 'Backdated report' && BACKDATED_BADGE]);
  const backdatedWord = shown.text.some(spec => spec.label === BACKDATED_BADGE.label) && BACKDATED_BADGE.label;
  const badges = [...shown.pills, ...shown.text.filter(spec => spec.label !== BACKDATED_BADGE.label)];
  // What the state's Pesticide Use Report asks for stays in view: the place, the site, the pest, who and when, and each product.
  // What was seen and the technician's note are for the field, so on a treated report they fold away with the PUR history.
  // A report with no pesticide records keeps them in view: there is nothing to enter, and on an older report that line
  // can be the only place a pesticide is named.
  const seen = report.summary.charAt(0).toUpperCase() + report.summary.slice(1);
  // One time for the card when every product shares it. Products applied at different times each keep their own.
  const times = [...new Set(report.pesticides.map(item => item.appliedAt))];
  const when = !treated ? seenTime(report.observedAt) : times.length === 1 ? appliedTime(times[0]) : '';
  const hasNotes = treated || Boolean(report.notes) || report.corrections.length > 0;
  const drawer = [hasNotes && 'Field notes', pur.earlier > 0 && 'PUR history'].filter(Boolean).join(' & ');
  return (
    <li className="rounded-lg border border-border bg-surface p-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3">
        {/* On a phone the status is always on its own line under the location, so every card has the same shape. From 768px it sits beside it. */}
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <h2 ref={pur.place} tabIndex={-1} className="w-full min-w-0 break-words font-headline text-headline-sm outline-none md:w-auto">{report.location}</h2>
          {badges.map(spec => <Badge key={spec.label} tone={spec.tone}>{spec.label}</Badge>)}
        </div>
        {report.canCorrect && <CorrectMosquitoReport report={report} />}
      </div>
      {/* Each fact carries the dot after it, so a wrapped line never starts with a dot. */}
      <p className="mt-1 flex flex-wrap gap-x-1.5 font-body text-body-sm tabular-nums text-muted-foreground">
        {/* The exact spot comes before the cross street, the way someone finds a catch basin on a map: the corner, then the street. */}
        {[report.answers.exactSpot, report.crossStreet && `Near ${report.crossStreet}`, report.zipCode].filter(Boolean).map(part => <span key={part as string}>{part} ·</span>)}
        {report.answers.waterSource && <span><span className="font-medium text-foreground">{report.answers.waterSource}</span> ·</span>}
        <span>Target: Mosquitoes</span>
      </p>
      {/* Who and when, then the map links: on one line from 768px, wrapping to their own line on a phone. */}
      <div className="flex flex-wrap items-center gap-x-4 font-body text-body-sm tabular-nums text-muted-foreground">
        <span className="flex flex-wrap gap-x-1.5">{([when, backdatedWord, report.technicianName].filter(Boolean) as string[]).map((part, index, all) => <span key={part}>{part}{index < all.length - 1 && ' ·'}</span>)}</span>
        {report.latitude !== null && report.longitude !== null && (<>
          <a href={googleMapsUrl(report.latitude, report.longitude)} target="_blank" rel="noopener noreferrer" aria-label={`Open ${report.location} in Google Maps`} className={linkClass}>Open in Google Maps<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /></a>
          <a href={directionsUrl(report.latitude, report.longitude)} onClick={directionsFromHere} target="_blank" rel="noopener noreferrer" aria-label={`Get directions to ${report.location}`} className={linkClass}>Get directions<Navigation className="h-3.5 w-3.5" aria-hidden="true" /></a>
        </>)}
      </div>
      {!treated && <p className="mt-1 font-body text-body-sm">{report.level && <><LevelText level={report.level} noun="mosquito activity" /> · </>}{seen}</p>}
      {report.alertMissing && <SendMissedAlert id={report.id} location={report.location} canSend={report.canCorrect} />}
      <PurToChange pur={pur} className="mt-2" />
      <PesticideList items={report.pesticides} location={report.location} showTime={times.length > 1} className="mt-3" />
      <PurDone pur={pur} className="mt-3" />
      {(drawer || pur.due) && (
        // The drawer on the left and the main button at the bottom right from 768px. On a phone the button is last and full width.
        <div className="mt-3 flex flex-col gap-x-4 gap-y-2 border-t border-border pt-3 md:flex-row md:items-start md:justify-between">
          {drawer && (
            <details className="min-w-0 flex-1 font-body text-body-sm text-muted-foreground">
              <summary className="cursor-pointer py-3 font-label text-label-md">{drawer}</summary>
              <div className="space-y-1 pb-2">
                {treated && <p>{report.level && <><LevelText level={report.level} noun="mosquito activity" /> · </>}{seen}</p>}
                {treated && <p>{seenTime(report.observedAt)}</p>}
                {report.notes && <p className="whitespace-pre-wrap break-words">{report.notes}</p>}
                <CorrectionHistory items={report.corrections} />
                <PurHistoryList pur={pur} />
              </div>
            </details>
          )}
          <PurMarkButton pur={pur} className="w-full md:ml-auto md:w-auto md:shrink-0" />
        </div>
      )}
    </li>
  );
}
