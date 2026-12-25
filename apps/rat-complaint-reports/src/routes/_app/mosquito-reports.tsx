import { useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { Check, ChevronLeft, ChevronRight, ExternalLink, Navigation, Search } from 'lucide-react';
import { z } from 'zod';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Skeleton } from '@project/components/ui/skeleton';
import { BackdatedPill } from '../../components/BackdatedPill';
import { CorrectionHistory } from '../../components/CorrectionHistory';
import { HideDemoSwitch, useHideDemo } from '../../components/HideDemoSwitch';
import { LevelText } from '../../components/LevelText';
import { CorrectMosquitoReport } from '../../components/MosquitoCorrection';
import { PesticideList } from '../../components/PesticideCorrection';
import { MOSQUITO_RESULTS_ID, PurStatus } from '../../components/PurStatus';
import { directionsFromHere } from '../../lib/directions-from-here';
import { directionsUrl, googleMapsUrl } from '../../lib/map-pins';
import { purStatus } from '../../lib/pesticide';
import { PUR_BADGES } from '../../lib/status';
import { useSearchText } from '../../lib/use-search-text';
import { listMosquitoReports } from '../../lib/mosquito-reports.functions';

/** `report` is one report's id, from the button in its email. `pur` and `q` keep the PUR filter and the search after a reload. */
const searchSchema = z.object({ report: z.string().uuid().optional().catch(undefined), pur: z.literal('todo').optional().catch(undefined), q: z.string().max(100).optional().catch(undefined) });

export const Route = createFileRoute('/_app/mosquito-reports')({
  validateSearch: search => searchSchema.parse(search),
  head: () => ({ meta: [{ title: 'PUR Log · SF Vector Activity and Treatment Tracker' }] }),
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
    queryKey: ['mosquitoReports', page, query, report ?? '', purToDo, hideDemo],
    queryFn: () => listMosquitoReports({ data: { page, query, report, purToDo, hideDemo } }),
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
    : purToDo ? (query ? 'Nothing left to enter in PUR matches that search.' : 'Nothing left to enter in PUR.')
    : query ? 'No reports match that search.' : 'No mosquito reports yet. They appear here when someone picks Mosquitoes in Log activity.';
  return (
    <div className="mx-auto w-full max-w-4xl space-y-5">
      <header className="space-y-3">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">PUR Log</h1>
        <p className="text-sm text-muted-foreground">Mosquito reports and the pesticide applied. Enter the pesticide in the state Pesticide Use Report (PUR) yourself, then mark it here. This app sends nothing to the state.</p>
      </header>
      {report ? (
        <Button asChild variant="outline" className="h-11"><Link to="/mosquito-reports" search={{}}>Show all mosquito reports</Link></Button>
      ) : <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-xl sm:w-auto sm:flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input type="search" aria-label="Search mosquito reports" value={search} maxLength={100} onChange={event => { setSearch(event.target.value); setPage(0); }} placeholder="Location, complaint or product" className="h-11 pl-9 text-base sm:text-sm" />
        </div>
        <Button type="button" variant={purToDo ? 'secondary' : 'outline'} aria-pressed={purToDo} className={`h-11 border hover:bg-secondary hover:text-secondary-foreground ${purToDo ? 'border-primary' : ''}`} onClick={() => { setPage(0); void navigate({ search: { pur: purToDo ? undefined : 'todo', q: search.trim() || undefined }, replace: true }); }}>{purToDo && <Check className="mr-1 h-4 w-4" aria-hidden="true" />}Still to enter in PUR</Button>
      </div>}
      {!report && <HideDemoSwitch hide={hideDemo} count={demoTotal} onChange={next => { setHideDemo(next); setPage(0); }} />}
      <p role="status" className="sr-only">{!data ? '' : data.total ? `${data.total} ${data.total === 1 ? 'report' : 'reports'}` : emptyText}</p>
      <div id={MOSQUITO_RESULTS_ID} tabIndex={-1} aria-label="Mosquito reports" role="region" className="space-y-5 outline-none">
        {reports.isPending ? (
          <div role="status" aria-label="Loading mosquito reports" className="space-y-3">{[0, 1, 2].map(row => <Skeleton key={row} className="h-24 w-full" />)}</div>
        ) : !data ? (
          <section role="alert" className="rounded-md border bg-card p-6 text-center">
            <p className="font-semibold">Mosquito reports didn’t load.</p>
            <Button variant="outline" className="mt-3 h-11" onClick={() => void reports.refetch()}>Try again</Button>
          </section>
        ) : data.records.length ? (
          <>
            <ul className="space-y-3" aria-label="Mosquito reports">{data.records.map(report => <ReportCard key={report.id} report={report} />)}</ul>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
              <p className="text-sm text-muted-foreground">{page * data.pageSize + 1}–{page * data.pageSize + data.records.length} of {data.total}</p>
              {data.total > data.pageSize && (
                <div className="flex gap-2">
                  <Button type="button" variant="outline" className="h-11" disabled={page === 0 || reports.isFetching} onClick={() => setPage(value => value - 1)}><ChevronLeft className="mr-1 h-4 w-4" aria-hidden="true" />Previous</Button>
                  <Button type="button" variant="outline" className="h-11" disabled={(page + 1) * data.pageSize >= data.total || reports.isFetching} onClick={() => setPage(value => value + 1)}>Next<ChevronRight className="ml-1 h-4 w-4" aria-hidden="true" /></Button>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="rounded-md border border-dashed bg-card p-8 text-center text-sm text-muted-foreground">
            <p>{emptyText}</p>
            {!report && (purToDo || query) && <Button type="button" variant="outline" className="mt-3 h-11" onClick={showAll}>Show all reports</Button>}
          </div>
        )}
      </div>
    </div>
  );
}

function ReportCard({ report }: { report: Awaited<ReturnType<typeof listMosquitoReports>>['records'][number] }) {
  const pur = purStatus(report.pesticides);
  return (
    <li className="rounded-md border bg-card p-4">
      {/* The pencil hangs in the top right corner. The heading comes first in the page, so a screen reader hears the place before the button. */}
      <div className="flex items-start gap-3">
        <h2 className="min-w-0 flex-1 break-words text-base font-semibold">{report.location}</h2>
        {report.canCorrect && <CorrectMosquitoReport report={report} />}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
        {/* Each fact says what it is. A bare "Moderate" beside "Field visit" read as one phrase. */}
        {report.level && <LevelText level={report.level} noun="mosquito activity" />}
        {/* A field visit is the usual kind, so only a backdated report says so. */}
        {report.reportType === 'Backdated report' && <BackdatedPill />}
        {pur && <Badge tone={PUR_BADGES[pur].tone}>{PUR_BADGES[pur].label}</Badge>}
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{[report.answers.exactSpot, report.crossStreet && `Near ${report.crossStreet}`, report.zipCode, seenTime(report.observedAt), report.technicianName].filter(Boolean).join(' · ')}</p>
      {/* The capital is set here, not with ::first-letter, which tools that read the page's text split from the word: "E gg raft". */}
      <p className="mt-2 text-sm">{report.summary.charAt(0).toUpperCase() + report.summary.slice(1)}</p>
      <CorrectionHistory items={report.corrections} />
      <PesticideList items={report.pesticides} location={report.location} />
      {report.notes && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted-foreground">{report.notes}</p>}
      {report.latitude !== null && report.longitude !== null && (<>
        <a href={googleMapsUrl(report.latitude, report.longitude)} target="_blank" rel="noopener noreferrer" aria-label={`Open ${report.location} in Google Maps`} className="mt-1 inline-flex min-h-11 items-center gap-2 text-sm text-link underline underline-offset-2">Open in Google Maps<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /></a>
        <a href={directionsUrl(report.latitude, report.longitude)} onClick={directionsFromHere} target="_blank" rel="noopener noreferrer" aria-label={`Get directions to ${report.location}`} className="flex min-h-11 w-fit items-center gap-2 text-sm text-link underline underline-offset-2">Get directions<Navigation className="h-3.5 w-3.5" aria-hidden="true" /></a>
      </>)}
      {/* Last on the card, so the one thing to do sits in the same place on every card. */}
      <PurStatus items={report.pesticides} location={report.location} />
    </li>
  );
}
