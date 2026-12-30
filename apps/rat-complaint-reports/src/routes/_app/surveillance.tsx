import { createFileRoute, Link } from '@tanstack/react-router';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { Download, RefreshCw } from 'lucide-react';
import { z } from 'zod';
import { Button } from '@project/components/ui/button';
import { NativeSelect } from '@project/components/ui/native-select';
import { Checkbox } from '@project/components/ui/checkbox';
import { Skeleton } from '@project/components/ui/skeleton';
import { EmptyState } from '@project/components/ui/empty-state';
import { Badge } from '@project/components/ui/badge';
import { getSurveillanceDashboard, surveillanceRangeSchema } from '../../lib/surveillance-dashboard.functions';
import { SURVEILLANCE_RANGES, monthLabel, surveillanceCsv, type CountRow, type SurveillanceDashboard, type SurveillanceRange } from '../../lib/surveillance-dashboard';
import { saveCsv } from '../../lib/csv-file';
import { amountText } from '../../lib/pest-details';

const dashboardQuery = (range: SurveillanceRange, includePractice: boolean) => queryOptions({
  queryKey: ['surveillance', 'dashboard', range, includePractice],
  queryFn: () => getSurveillanceDashboard({ data: { range, includePractice } }),
  staleTime: 30_000,
});
const schema = z.object({ range: z.coerce.number().pipe(surveillanceRangeSchema).optional().catch(undefined), practice: z.literal('include').optional().catch(undefined) });
export const Route = createFileRoute('/_app/surveillance')({
  validateSearch: search => schema.parse(search),
  head: () => ({ meta: [{ title: 'Surveillance dashboard · SF Vector Activity and Treatment Tracker' }] }),
  loaderDeps: ({ search }) => ({ range: search.range ?? 90, practice: search.practice === 'include' }),
  loader: ({ context, deps }) => context.queryClient.query(dashboardQuery(deps.range, deps.practice)).catch(() => undefined),
  component: SurveillancePage,
});

const formatDay = (value: string) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(value + 'T00:00:00Z'));
const cardClass = 'min-w-0 rounded-lg border border-border bg-surface p-4 sm:p-6';
function Metric({ label, value, note }: { label: string; value: number | null; note?: string }) {
  return <div className="min-w-0 rounded-lg border border-border bg-surface p-4"><p className="font-label text-label-md text-muted-foreground">{label}</p><p className="mt-2 font-headline text-headline-lg tabular-nums">{value === null ? '—' : value.toLocaleString('en-US')}</p>{note && <p className="mt-1 font-body text-body-sm text-muted-foreground">{note}</p>}</div>;
}
function Breakdown({ title, rows, note }: { title: string; rows: CountRow[]; note?: string }) {
  const max = Math.max(1, ...rows.map(row => row.count));
  return <section className={cardClass}>
    <h2 className="font-headline text-headline-sm">{title}</h2>
    {note && <p className="mt-1 text-body-sm text-muted-foreground">{note}</p>}
    {rows.every(row => !row.count) ? <p className="mt-4 text-body-sm text-muted-foreground">No records in this period.</p> : <ul className="mt-4 space-y-3">{rows.map(row => <li key={row.label}>
      <div className="flex items-center justify-between gap-3 text-body-sm"><span>{row.label}</span><span className="shrink-0 font-semibold tabular-nums">{row.count.toLocaleString('en-US')}</span></div>
      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true"><div className="h-full rounded-full bg-chart-1" style={{ width: (row.count / max * 100) + '%' }} /></div>
    </li>)}</ul>}
  </section>;
}
function Trend({ data }: { data: SurveillanceDashboard }) {
  const max = Math.max(1, ...data.months.map(row => row.reports));
  return <section className={cardClass}>
    <h2 className="font-headline text-headline-sm">Mosquito activity by month</h2>
    <p className="mt-1 text-body-sm text-muted-foreground">Reports and failure sightings during the selected period. First and last months may be partial.</p>
    <div className="mt-4 grid grid-cols-[5rem_minmax(0,1fr)_3.4rem] items-center gap-x-3 gap-y-3 text-body-sm">
      <span className="font-semibold">Month</span><span className="font-semibold">Reports</span><span className="text-right font-semibold">Failures</span>
      {data.months.map(row => <div key={row.month} className="contents">
        <span className="tabular-nums">{monthLabel(row.month)}</span>
        <div className="flex min-w-0 items-center gap-2">
          <div className="h-3 min-w-0 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true"><div className="h-full rounded-full bg-chart-1" style={{ width: (row.reports / max * 100) + '%' }} /></div>
          <span className="min-w-5 text-right font-semibold tabular-nums">{row.reports}</span>
        </div>
        <span className="text-right font-semibold tabular-nums">{row.failures}</span>
      </div>)}
    </div>
  </section>;
}
function Pesticide({ data }: { data: SurveillanceDashboard }) {
  return <section className={cardClass}>
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div><h2 className="font-headline text-headline-sm">Staff pesticide use</h2><p className="mt-1 text-body-sm text-muted-foreground">San Francisco applications by product and recorded unit. Does not include Pestec applications or entries marked as mistakes.</p></div>
      <Button asChild variant="outline" className="min-h-tap"><Link to="/mosquito-reports" search={{}}>Open PUR Log</Link></Button>
    </div>
    {!data.pesticide.length ? <p className="mt-4 text-body-sm text-muted-foreground">No pesticide applications in this period.</p> :
      <div className="mt-4 divide-y divide-border">
        {data.pesticide.map(row => <div key={JSON.stringify([row.product, row.registration, row.unit])} className="grid gap-1 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-start sm:gap-4">
          <div className="min-w-0"><p className="break-words font-semibold">{row.product}</p><p className="break-words text-body-sm text-muted-foreground">EPA Reg. No. {row.registration || 'Not recorded'}</p></div>
          <div className="min-w-0"><p className="break-words font-semibold tabular-nums">{row.noAmount === row.applications ? 'Amount not recorded' : amountText(row.total, row.unit) || String(row.total)}</p>{row.noAmount > 0 && <p className="text-body-sm text-muted-foreground">{row.noAmount} without an amount</p>}</div>
          <p className="text-body-sm tabular-nums">{row.applications} {row.applications === 1 ? 'application' : 'applications'}</p>
        </div>)}
      </div>}
    <p className="mt-3 text-body-sm text-muted-foreground">Check the PUR Log for entry status, missing EPA numbers and corrections. Use its monthly summary for state reporting.</p>
  </section>;
}
function SurveillancePage() {
  const { range = 90, practice } = Route.useSearch();
  const includePractice = practice === 'include';
  const navigate = Route.useNavigate();
  const query = useQuery(dashboardQuery(range, includePractice));
  const data = query.data;
  return <div className="mx-auto w-full max-w-7xl space-y-5">
    <header className="space-y-2">
      <h1 className="font-headline text-headline-md tracking-tight sm:text-headline-lg">Surveillance dashboard</h1>
      <p className="text-body-sm text-muted-foreground">Review mosquito activity, staff pesticide use, treatment failures and follow-ups.</p>
    </header>
    <div className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-surface p-4">
      <label className="w-full sm:w-48"><span className="mb-1 block font-label text-label-sm font-medium text-muted-foreground">Date range</span><NativeSelect value={range} onChange={event => void navigate({ search: prev => ({ ...prev, range: Number(event.target.value) as SurveillanceRange }), replace: true, resetScroll: false })}>{SURVEILLANCE_RANGES.map(days => <option key={days} value={days}>Past {days} days</option>)}</NativeSelect></label>
      <label className="flex min-h-tap items-center gap-2 text-body-sm">
        <Checkbox checked={includePractice} onCheckedChange={value => void navigate({ search: prev => ({ ...prev, practice: value === true ? 'include' : undefined }), replace: true, resetScroll: false })} />
        Include named TEST and DEMO records
      </label>
      <div className="flex flex-wrap gap-2 sm:ml-auto">
        <Button variant="outline" className="min-h-tap" disabled={query.isFetching} onClick={() => void query.refetch()}><RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />Refresh</Button>
        <Button variant="outline" className="min-h-tap" disabled={!data || query.isError} onClick={() => data && saveCsv('surveillance' + (includePractice ? '-with-practice' : ''), surveillanceCsv(data))}><Download className="mr-2 h-4 w-4" aria-hidden="true" />Export CSV</Button>
      </div>
    </div>
    {includePractice && <p className="flex flex-wrap items-center gap-2 text-body-sm"><Badge tone="test">Practice records included</Badge><span>Do not use these totals for official reporting.</span></p>}
    {query.isPending ? <div role="status" aria-label="Loading surveillance dashboard" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-28" />)}</div>
      : query.isError || !data ? <EmptyState role="alert" title="The dashboard didn’t load." action={<Button variant="outline" onClick={() => void query.refetch()}>Try again</Button>} />
      : <>
        <p role="status" className="text-body-sm text-muted-foreground">{formatDay(data.start)} – {formatDay(data.today)} · San Francisco time. {includePractice ? 'Named practice records included.' : 'Locations named TEST or DEMO are excluded.'}</p>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Metric label="Mosquito reports" value={data.reports} note="Reports, not unique sites" />
          <Metric label="Failure sightings" value={data.failures} note="Catch basin larvae or pupae" />
          <Metric label="Pesticide applications" value={data.pesticide.reduce((total, row) => total + row.applications, 0)} note="Staff only" />
          <Metric label="Current follow-ups" value={data.followUps?.open ?? null} note={data.followUps?.scope === 'team' ? 'Team · all dates' : 'Assigned to you · all dates'} />
        </div>
        <Trend data={data} />
        <div className="grid gap-4 lg:grid-cols-2">
          <Breakdown title="Life stages recorded" rows={data.stages} note="A report can list more than one stage." />
          <Breakdown title="Mosquito activity level" rows={data.levels} />
          <Breakdown title="Water sources recorded" rows={data.sources} note="A report can list more than one water source." />
          <section className={cardClass}><h2 className="font-headline text-headline-sm">Repeat failure sightings</h2><p className="mt-3 font-headline text-headline-lg tabular-nums">{data.repeatSites === null ? '—' : data.repeatSites.toLocaleString('en-US')}</p><p className="mt-2 text-body-sm text-muted-foreground">Linked registry sites with failure sightings on two or more different days in this period. Unlinked reports are not counted here. Repeat activity calls for review; it is not a treatment effectiveness rate.</p><Button asChild variant="outline" className="mt-4 min-h-tap"><Link to="/map" search={{}}>Open activity map</Link></Button></section>
        </div>
        <Pesticide data={data} />
        <section className={cardClass}>
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-headline text-headline-sm">{data.followUps?.scope === 'team' ? 'Team follow-ups' : 'My follow-ups'}</h2><Button asChild variant="outline" className="min-h-tap"><Link to="/follow-ups" search={{ site: "" }}>Open follow-ups</Link></Button></div>
          <p className="mt-1 text-body-sm text-muted-foreground">Current assignments across all dates, independent of the selected reporting period.</p>
          {data.followUps ? <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3"><Metric label="Open or in progress" value={data.followUps.open} /><Metric label="Overdue" value={data.followUps.overdue} /><Metric label="Ready for review" value={data.followUps.ready} /></div> : <p className="mt-4 text-body-sm text-muted-foreground">Follow-up totals are unavailable.</p>}
        </section>
        <p className="text-body-sm text-muted-foreground">This dashboard counts logged reports. A mosquito positivity rate cannot be calculated without a consistent record of negative checks.</p>
      </>}
  </div>;
}
