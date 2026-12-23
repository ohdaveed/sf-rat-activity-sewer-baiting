import { useMemo, useState, type ReactNode } from 'react';
import { ClientOnly, Link } from '@tanstack/react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Skeleton } from '@project/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@project/components/ui/tabs';
import { BarChart3, Bug, Check, ClipboardList, Download, Search, Truck } from 'lucide-react';
import { markPestecVisitReviewed } from '../lib/pestec-staff.functions';
import { PestecCsvImportDialog } from './PestecCsvImport';
import { formatDay } from '../lib/dates';
import { pestecStatusLabel } from '../lib/status';
import { pestecStatusClass } from './PestecResponses';
import { PESTEC_ACK_BUSINESS_DAYS, PESTEC_RESPONSE_TARGET_DAYS } from '../lib/pestec-timing';
import { BAIT_EATEN_ORDER, UNRATED } from '../lib/pestec-dashboard.types';
import type { AwaitingRow, DashboardRange, FindingRow, PestecDashboard as Dashboard, ProductRow, ReviewRow, UnfinishedRow } from '../lib/pestec-dashboard.types';

export const DASHBOARD_TABS = ['awaiting', 'unfinished', 'review', 'sewer', 'mosquito', 'bait'] as const;
export type DashboardTab = (typeof DASHBOARD_TABS)[number];

const RANGE_LABELS: Record<DashboardRange, string> = { 30: '30 days', 90: '90 days', 180: '6 months', 365: '12 months' };
const pill = 'shadow-none border-transparent';
const PAGE = 25;

// Bait eaten chart: blues get darker as more bait is taken; the answers that can't be rated share one grey.
const TAKE_SERIES = [
  { key: 'None eaten', label: 'None eaten', color: '#DCE6F4' },
  { key: '1-25%', label: '1–25%', color: '#A9C1E6' },
  { key: '26-50%', label: '26–50%', color: '#6F96D3' },
  { key: '51-75%', label: '51–75%', color: '#2A60AF' },
  { key: '76-100%', label: '76–100%', color: '#1B4580' },
  { key: 'All gone - station empty', label: 'All gone', color: '#0B2A55' },
  { key: 'unrated', label: 'Couldn’t rate', color: '#B4BBC6' },
] as const;

const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : null);
/** Below this many, a percentage hides how little it stands on, so cards show the count instead. */
const FEW = 5;
const share = (part: number, whole: number) => (whole && whole < FEW ? `${part} of ${whole}` : whole ? `${percent(part, whole)}%` : '—');
const plural = (count: number, word: string) => `${count.toLocaleString()} ${word}${count === 1 ? '' : 's'}`;

/** Compares two shares, unless either one is too small to compare as a percentage. */
const versusShare = (part: number, whole: number, previousPart: number, previousWhole: number, rangeLabel: string) =>
  whole < FEW || previousWhole < FEW ? '' : versus(percent(part, whole), percent(previousPart, previousWhole), '%', rangeLabel);

/** Compares a number with the period before, in words, e.g. "up from 12 in the 90 days before". */
function versus(current: number | null, previous: number | null, unit: string, rangeLabel: string) {
  if (previous === null || current === null) return '';
  const before = `${previous.toLocaleString()}${unit}`;
  if (current === previous) return `Same as the ${rangeLabel} before`;
  return `${current > previous ? 'Up' : 'Down'} from ${before} in the ${rangeLabel} before`;
}

export function PestecDashboardView({ data, range, tab, onRangeChange, onTabChange }: {
  data: Dashboard; range: DashboardRange; tab: DashboardTab;
  onRangeChange: (range: DashboardRange) => void; onTabChange: (tab: DashboardTab) => void;
}) {
  const rangeLabel = RANGE_LABELS[range];
  const response = data.response.current;
  const previous = data.response.previous;
  const sewerRows = useMemo(() => data.findings.filter(row => row.obstructed || (row.missingHardware.length > 0 && !row.hardwareReplaced)), [data.findings]);
  const mosquitoRows = useMemo(() => data.findings.filter(row => row.mosquitoesSeen && row.mosquitoesSeen !== 'None'), [data.findings]);
  const openList = (next: DashboardTab) => () => {
    onTabChange(next);
    document.getElementById('pestec-work-lists')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-5 sm:space-y-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-semibold text-primary"><BarChart3 className="h-4 w-4" aria-hidden="true" />Sewer baiting</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">Pestec results</h1>
          <p className="mt-1 text-sm text-muted-foreground">Results from {formatDay(data.range.from)} to {formatDay(data.range.to)}. Awaiting Pestec, Not finished and To review always show everything outstanding.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          {data.isSupervisor && <PestecCsvImportDialog />}
          <RangePicker value={range} onChange={onRangeChange} />
        </div>
      </header>

      {!data.hasAnyData ? <FirstUse /> : (
        <>
          <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-6">
            <Stat
              label="Awaiting Pestec now" value={data.awaiting.length.toLocaleString()} unit={data.awaiting.length === 1 ? 'request' : 'requests'}
              note={data.awaiting.length ? [
                data.awaiting.filter(row => row.overdue).length ? `${data.awaiting.filter(row => row.overdue).length} past ${PESTEC_RESPONSE_TARGET_DAYS} days` : '',
                data.awaiting.filter(row => row.acknowledgementLate).length ? `${data.awaiting.filter(row => row.acknowledgementLate).length} not confirmed` : '',
              ].filter(Boolean).join(' · ') || 'None late' : 'Nothing outstanding'}
              alert={data.awaiting.some(row => row.overdue || row.acknowledgementLate)}
              onClick={openList('awaiting')}
            />
            <Stat
              label={`Answered within ${PESTEC_RESPONSE_TARGET_DAYS} days`} value={share(response.withinTarget, response.due)} unit=""
              note={response.due
                ? `${response.withinTarget} of ${plural(response.due, 'request')} sent and now due${response.unanswered ? ` · ${response.unanswered} still unanswered` : ''}`
                : `No request sent in this period is past ${PESTEC_RESPONSE_TARGET_DAYS} days yet`}
              detail={response.medianDays === null ? '' : `Answers took a median of ${plural(response.medianDays, 'day')}`}
              compare={versusShare(response.withinTarget, response.due, previous.withinTarget, previous.due, rangeLabel)}
            />
            <Stat
              label="Locations reported" value={data.current.locations.toLocaleString()} unit=""
              note={plural(data.current.visits, 'visit')}
              compare={versus(data.current.locations, data.previous.locations, '', rangeLabel)}
            />
            <Stat
              label="Heavy bait take" value={share(data.current.heavy, data.current.rated)} unit=""
              note={data.current.rated ? `${data.current.heavy} of ${plural(data.current.rated, 'rated location')} over half eaten` : 'No bait readings yet'}
              compare={versusShare(data.current.heavy, data.current.rated, data.previous.heavy, data.previous.rated, rangeLabel)}
            />
            <Stat
              label="Sewer problems" value={data.current.sewerProblems.toLocaleString()} unit="locations"
              note={`${data.current.obstructed} obstructed · ${data.current.missingHardware} missing wire or PVC, not replaced`}
              alert={data.current.sewerProblems > 0}
              onClick={openList('sewer')}
            />
            <Stat
              label="Mosquito reports" value={data.current.mosquito.toLocaleString()} unit="locations"
              note={data.current.mosquito ? 'Larvae or adults seen' : 'None reported'}
              alert={data.current.mosquito > 0}
              onClick={openList('mosquito')}
            />
          </section>

          <section id="pestec-work-lists" aria-label="Work lists" className="scroll-mt-24">
            <Tabs value={tab} onValueChange={value => onTabChange(value as DashboardTab)}>
              <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
                <TabsList className="h-auto w-max gap-1 p-1">
                  <WorkTab value="awaiting" count={data.awaiting.length}>Awaiting Pestec</WorkTab>
                  <WorkTab value="unfinished" count={data.unfinished.length}>Not finished</WorkTab>
                  <WorkTab value="review" count={data.review.length}>To review</WorkTab>
                  <WorkTab value="sewer" count={sewerRows.length}>Sewer problems</WorkTab>
                  <WorkTab value="mosquito" count={mosquitoRows.length}>Mosquitoes</WorkTab>
                  <WorkTab value="bait">Bait used</WorkTab>
                </TabsList>
              </div>
              <TabsContent value="awaiting" className="mt-4"><AwaitingList rows={data.awaiting} /></TabsContent>
              <TabsContent value="unfinished" className="mt-4"><UnfinishedList rows={data.unfinished} /></TabsContent>
              <TabsContent value="review" className="mt-4"><ReviewList rows={data.review} /></TabsContent>
              <TabsContent value="sewer" className="mt-4"><SewerList rows={sewerRows} rangeLabel={rangeLabel} /></TabsContent>
              <TabsContent value="mosquito" className="mt-4"><MosquitoList rows={mosquitoRows} rangeLabel={rangeLabel} /></TabsContent>
              <TabsContent value="bait" className="mt-4"><ProductList rows={data.products} rangeLabel={rangeLabel} /></TabsContent>
            </Tabs>
            {data.truncated && <p className="mt-3 text-xs text-muted-foreground">Some lists are long, so they show the newest 500 rows.</p>}
          </section>

          <section aria-label="Charts" className="grid gap-4 lg:grid-cols-2 lg:gap-6">
            <ChartCard title="Days to respond" subtitle={`Median for answered requests, by the week sent.${data.response.weeks.some(week => week.waiting) ? ' Hollow dots: some requests from that week are still waiting.' : ''}`} table={responseTable(data.response.weeks)}>
              {data.response.weeks.some(week => week.answered) ? <ResponseChart weeks={data.response.weeks} /> : <ChartEmpty>No request sent in this period has a Pestec report yet.</ChartEmpty>}
            </ChartCard>
            <ChartCard title="Bait eaten" subtitle="Share of locations by how much bait was gone, by the week Pestec responded." table={baitTable(data.baitWeeks)}>
              {data.baitWeeks.length ? <BaitChart weeks={data.baitWeeks} /> : <ChartEmpty>No bait readings in this period.</ChartEmpty>}
            </ChartCard>
          </section>
        </>
      )}
    </div>
  );
}

export function PestecDashboardLoading() {
  return (
    <div className="space-y-5 sm:space-y-8">
      <Skeleton className="h-16 w-64 sm:h-20 sm:w-96" />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-6">{Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-32 rounded-lg" />)}</div>
      <div className="grid gap-4 lg:grid-cols-2 lg:gap-6"><Skeleton className="h-72 rounded-lg" /><Skeleton className="h-72 rounded-lg" /></div>
      <Skeleton className="h-80 rounded-lg" />
    </div>
  );
}

function RangePicker({ value, onChange }: { value: DashboardRange; onChange: (range: DashboardRange) => void }) {
  return (
    <div role="group" aria-label="Period" className="grid w-full shrink-0 grid-cols-4 rounded-lg border bg-card p-1 shadow-sm sm:w-auto">
      {([30, 90, 180, 365] as DashboardRange[]).map(option => (
        <button
          key={option} type="button" aria-pressed={value === option} onClick={() => onChange(option)}
          className={`min-h-11 whitespace-nowrap rounded-md px-1 text-sm font-semibold transition-colors sm:min-h-9 sm:px-3 ${value === option ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}
        >{RANGE_LABELS[option]}</button>
      ))}
    </div>
  );
}

function FirstUse() {
  return (
    <section className="rounded-lg border bg-card px-5 py-10 text-center shadow-sm sm:px-10 sm:py-14">
      <Truck className="mx-auto h-10 w-10 text-primary" />
      <h2 className="mt-4 text-xl font-semibold">No Pestec reports yet</h2>
      <p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">
        When a baiting request is sent to Pestec it shows here while it waits. Once Pestec reports their treatment, this page fills in response times, bait eaten, sewer problems and mosquitoes.
      </p>
      <Button asChild className="mt-6 h-11 sm:h-10"><Link to="/"><ClipboardList className="mr-2 h-4 w-4" />Go to complaints</Link></Button>
    </section>
  );
}

function Stat({ label, value, unit, note, detail, compare, alert, onClick }: {
  label: string; value: string; unit: string; note: string; detail?: string; compare?: string; alert?: boolean; onClick?: () => void;
}) {
  const body = (
    <>
      <span className="block text-sm font-medium text-muted-foreground">{label}</span>
      <span className="mt-2 flex items-baseline gap-1.5">
        <span className={`text-3xl font-bold tabular-nums tracking-tight ${alert ? 'text-destructive' : ''}`}>{value}</span>
        {unit && <span className="text-sm text-muted-foreground">{unit}</span>}
      </span>
      <span className="mt-1 block text-xs text-muted-foreground">{note}</span>
      {detail && <span className="mt-1 block text-xs text-muted-foreground">{detail}</span>}
      {compare && <span className="mt-1 block text-xs text-muted-foreground">{compare}</span>}
    </>
  );
  // Buttons centre their content by default; keep every card's text at the top so the numbers line up.
  const box = 'flex h-full flex-col justify-start rounded-lg border bg-card p-4 text-left shadow-sm sm:p-5';
  return onClick
    ? <button type="button" onClick={onClick} className={`${box} transition-colors hover:border-primary/50 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}>{body}</button>
    : <div className={box}>{body}</div>;
}

type ChartTable = { headers: string[]; rows: string[][] };

function ChartCard({ title, subtitle, table, children }: { title: string; subtitle: string; table: ChartTable; children: ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg border bg-card p-4 shadow-sm sm:p-6">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="text-sm text-muted-foreground">{subtitle}</p>
      <div className="mt-4 h-64" {...(table.rows.length ? { role: 'img', 'aria-label': `${title} chart. The table below has the same numbers.` } : {})}>
        <ClientOnly fallback={<Skeleton className="h-full w-full" />}>{children}</ClientOnly>
      </div>
      {table.rows.length > 0 && (
        <details className="mt-3 border-t pt-1">
          <summary className="flex min-h-11 w-fit cursor-pointer items-center rounded-sm text-sm font-semibold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Show as table<span className="sr-only">: {title}</span></summary>
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={`${title} table`}>
            <table className="w-full text-sm">
              <thead><tr className="border-b">{table.headers.map((header, index) => <th key={header} scope="col" className={`whitespace-nowrap py-2 pr-3 font-semibold ${index ? 'text-right' : 'text-left'}`}>{header}</th>)}</tr></thead>
              <tbody>
                {table.rows.map(([week, ...cells]) => (
                  <tr key={week} className="border-b last:border-0">
                    <th scope="row" className="whitespace-nowrap py-2 pr-3 text-left font-normal">{week}</th>
                    {cells.map((cell, index) => <td key={table.headers[index + 1]} className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{cell}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}

const responseTable = (weeks: Dashboard['response']['weeks']): ChartTable => ({
  headers: ['Week sent', 'Median days', 'Answered', 'Waiting'],
  rows: weeks.map(week => [formatDay(week.week), week.medianDays === null ? '—' : String(week.medianDays), String(week.answered), String(week.waiting)]),
});
const baitTable = (weeks: Dashboard['baitWeeks']): ChartTable => ({
  headers: ['Week', ...TAKE_SERIES.map(series => series.label)],
  rows: baitRows(weeks).map(row => [formatDay(String(row.week)), ...TAKE_SERIES.map(series => String(row[series.key]))]),
});

const ChartEmpty = ({ children }: { children: ReactNode }) => <div className="grid h-full place-items-center rounded-md bg-muted/40 px-6 text-center text-sm text-muted-foreground">{children}</div>;

const axisProps = { tick: { fontSize: 12, fill: '#4A5261' }, tickLine: false, axisLine: false } as const;

function ResponseChart({ weeks }: { weeks: Dashboard['response']['weeks'] }) {
  const max = Math.max(PESTEC_RESPONSE_TARGET_DAYS + 2, ...weeks.map(week => week.medianDays ?? 0));
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={weeks} accessibilityLayer={false} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
        <CartesianGrid vertical={false} stroke="#D3DAE4" />
        <XAxis dataKey="week" tickFormatter={formatDay} {...axisProps} minTickGap={24} />
        <YAxis domain={[0, Math.ceil(max)]} allowDecimals={false} {...axisProps} />
        <ReferenceLine y={PESTEC_RESPONSE_TARGET_DAYS} stroke="#9B3921" strokeDasharray="4 4" label={{ value: `${PESTEC_RESPONSE_TARGET_DAYS}-day target`, position: 'insideTopRight', fontSize: 12, fill: '#9B3921' }} />
        <Tooltip
          labelFormatter={week => `Week of ${formatDay(String(week))}`}
          formatter={(value, _name, item) => [`${value} days (${plural(Number(item.payload.answered), 'request')} answered${item.payload.waiting ? `, ${item.payload.waiting} waiting` : ''})`, 'Median']}
        />
        <Line
          type="linear" dataKey="medianDays" stroke="#2A60AF" strokeWidth={2} isAnimationActive={false}
          dot={({ key, cx, cy, payload }) => (cy === null || cy === undefined ? <g key={key} /> : <circle key={key} cx={cx} cy={cy} r={payload.waiting ? 4 : 3} fill={payload.waiting ? '#FFFFFF' : '#2A60AF'} stroke="#2A60AF" strokeWidth={payload.waiting ? 2 : 0} />)}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

/** Each week's bait answers, one number for each part of the bar. */
function baitRows(weeks: Dashboard['baitWeeks']) {
  return weeks.map(week => {
    const row: Record<string, string | number> = { week: week.week, total: week.total };
    for (const series of TAKE_SERIES) row[series.key] = 0;
    for (const [answer, count] of Object.entries(week.counts)) {
      const key = (UNRATED as readonly string[]).includes(answer) || !(BAIT_EATEN_ORDER as readonly string[]).includes(answer) ? 'unrated' : answer;
      row[key] = Number(row[key]) + count;
    }
    return row;
  });
}

function BaitChart({ weeks }: { weeks: Dashboard['baitWeeks'] }) {
  const rows = baitRows(weeks);
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={rows} accessibilityLayer={false} stackOffset="expand" margin={{ top: 8, right: 4, bottom: 0, left: -16 }}>
        <CartesianGrid vertical={false} stroke="#D3DAE4" />
        <XAxis dataKey="week" tickFormatter={formatDay} {...axisProps} minTickGap={16} />
        <YAxis tickFormatter={value => `${Math.round(Number(value) * 100)}%`} {...axisProps} />
        <Tooltip
          labelFormatter={week => `Week of ${formatDay(String(week))}`}
          formatter={(value, name, item) => [`${value} of ${item.payload.total}`, name]}
        />
        <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12 }} formatter={value => <span style={{ color: '#4A5261' }}>{value}</span>} />
        {TAKE_SERIES.map(series => <Bar key={series.key} dataKey={series.key} name={series.label} stackId="take" fill={series.color} isAnimationActive={false} />)}
      </BarChart>
    </ResponsiveContainer>
  );
}

function WorkTab({ value, count, children }: { value: DashboardTab; count?: number; children: ReactNode }) {
  return (
    <TabsTrigger value={value} className="min-h-10 gap-2 px-3">
      {children}
      {count !== undefined && <span className="rounded-full bg-muted px-1.5 text-xs font-semibold tabular-nums text-muted-foreground">{count}</span>}
    </TabsTrigger>
  );
}

// ---------- Work lists: one shape for every tab (search, show more, CSV, table on desktop, cards on phones) ----------

/** A list column. csvOnly columns go in the CSV download but not on screen. */
type Column<T> = { header: string; cell?: (row: T) => ReactNode; csv: (row: T) => string | number; className?: string; csvOnly?: boolean };

function WorkList<T>({ rows, columns, rowKey, card, searchText, empty, csvName }: {
  rows: T[]; columns: Column<T>[]; rowKey: (row: T) => string; card: (row: T) => ReactNode;
  searchText: (row: T) => string; empty: string; csvName: string;
}) {
  const [term, setTerm] = useState('');
  const [shown, setShown] = useState(PAGE);
  const filtered = useMemo(() => {
    const needle = term.trim().toLowerCase();
    return needle ? rows.filter(row => searchText(row).toLowerCase().includes(needle)) : rows;
  }, [rows, term, searchText]);
  const visible = filtered.slice(0, shown);
  const shownColumns = columns.filter(column => !column.csvOnly);

  if (!rows.length) return <div className="rounded-lg border bg-card px-5 py-10 text-center text-sm text-muted-foreground shadow-sm">{empty}</div>;
  return (
    <div className="rounded-lg border bg-card shadow-sm">
      <div className="flex flex-col gap-2 border-b p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <label className="relative block sm:w-80">
          <span className="sr-only">Search this list</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={term} onChange={event => { setTerm(event.target.value); setShown(PAGE); }} placeholder="Search request, complaint, ZIP…" className="h-11 pl-9 sm:h-10" />
        </label>
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-muted-foreground">{filtered.length === rows.length ? plural(rows.length, 'row') : `${filtered.length} of ${rows.length} rows`}</span>
          <Button variant="outline" className="h-11 sm:h-9" onClick={() => downloadCsv(csvName, columns, filtered)} disabled={!filtered.length}><Download className="mr-2 h-4 w-4" />CSV</Button>
        </div>
      </div>
      {!filtered.length ? (
        <p className="px-5 py-8 text-center text-sm text-muted-foreground">Nothing matches “{term}”. <button type="button" className="font-semibold text-primary underline-offset-2 hover:underline" onClick={() => setTerm('')}>Clear search</button></p>
      ) : (
        <>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead><tr className="border-b bg-muted/40 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">{shownColumns.map(column => <th key={column.header} scope="col" className={`px-4 py-3 ${column.className ?? ''}`}>{column.header}</th>)}</tr></thead>
              <tbody>{visible.map(row => <tr key={rowKey(row)} className="border-b last:border-0 align-top">{shownColumns.map(column => <td key={column.header} className={`px-4 py-3 ${column.className ?? ''}`}>{column.cell?.(row)}</td>)}</tr>)}</tbody>
            </table>
          </div>
          <ul className="divide-y md:hidden">{visible.map(row => <li key={rowKey(row)} className="px-4 py-3.5">{card(row)}</li>)}</ul>
          {filtered.length > shown && (
            <div className="border-t p-3 text-center"><Button variant="ghost" className="h-11 sm:h-9" onClick={() => setShown(count => count + PAGE)}>Show {Math.min(PAGE, filtered.length - shown)} more</Button></div>
          )}
        </>
      )}
    </div>
  );
}

/** Spreadsheet-safe CSV: quotes every cell and defuses cells that start like a formula (Pestec typed some of this text). */
function downloadCsv<T>(name: string, columns: Column<T>[], rows: T[]) {
  const cell = (value: string | number) => {
    let text = String(value ?? '');
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  const lines = [columns.map(column => cell(column.header)).join(','), ...rows.map(row => columns.map(column => cell(column.csv(row))).join(','))];
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${name}-${new Date().toISOString().slice(0, 10)}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}

const linkClass = 'inline-block rounded-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** The request number opens the request; the complaint number, if there is one, opens the complaint. */
function RequestLinks({ row }: { row: { requestId: string; requestNumber: string; complaintRecordId: string; complaintId: string } }) {
  const number = row.requestNumber || 'No request number';
  return (
    <span className="block">
      {row.requestId
        ? <Link to="/baiting-requests/$id" params={{ id: row.requestId }} className={`${linkClass} font-mono text-xs font-semibold text-primary`}>{number}</Link>
        : <span className="font-mono text-xs font-semibold">{number}</span>}
      {row.complaintRecordId && row.complaintId && (
        <span className="mt-0.5 block"><Link to="/complaints/$id" params={{ id: row.complaintRecordId }} className={`${linkClass} text-xs text-muted-foreground`}>Complaint {row.complaintId}</Link></span>
      )}
    </span>
  );
}

const Flag = ({ tone, children }: { tone: 'late' | 'warn' | 'ok' | 'muted'; children: ReactNode }) => {
  const toneClass = { late: 'bg-destructive/10 text-destructive', warn: 'bg-accent text-accent-foreground', ok: 'bg-success-soft text-success', muted: 'bg-muted text-muted-foreground' }[tone];
  return <Badge className={`${pill} ${toneClass} whitespace-nowrap`}>{children}</Badge>;
};

function AwaitingFlags({ row }: { row: AwaitingRow }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {row.overdue && <Flag tone="late">Past {PESTEC_RESPONSE_TARGET_DAYS} days</Flag>}
      {row.acknowledgementLate && <Flag tone="late">Not confirmed in {PESTEC_ACK_BUSINESS_DAYS} business days</Flag>}
      {!row.overdue && !row.acknowledgementLate && (row.acknowledged ? <Flag tone="ok">Receipt confirmed</Flag> : <Flag tone="muted">Waiting</Flag>)}
    </span>
  );
}

function UnfinishedList({ rows }: { rows: UnfinishedRow[] }) {
  const label = (row: UnfinishedRow) => pestecStatusLabel(row.pestecStatus, row.baited);
  const status = (row: UnfinishedRow) => <Badge className={`${pestecStatusClass(row.pestecStatus)} whitespace-nowrap`}>{label(row)}</Badge>;
  return (
    <WorkList
      rows={rows} rowKey={row => row.requestId} csvName="pestec-not-finished"
      empty="Pestec has finished every request they reported on."
      searchText={row => [row.requestNumber, row.complaintId, row.zipCode, row.locationOfSewer].join(' ')}
      columns={[
        { header: 'Request', cell: row => <RequestLinks row={row} />, csv: row => row.requestNumber },
        { header: 'Complaint', csv: row => row.complaintId, csvOnly: true },
        { header: 'Location', cell: row => <><span className="block">{row.locationOfSewer || '—'}</span>{row.zipCode && <span className="text-xs text-muted-foreground">ZIP {row.zipCode}</span>}</>, csv: row => row.locationOfSewer },
        { header: 'Sent', cell: row => formatDay(row.sentDay), csv: row => row.sentDay, className: 'whitespace-nowrap' },
        { header: 'First report', cell: row => formatDay(row.firstReportDay), csv: row => row.firstReportDay, className: 'whitespace-nowrap' },
        { header: 'Status', cell: status, csv: label },
      ]}
      card={row => (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <RequestLinks row={row} />
            <p className="break-words text-sm">{row.locationOfSewer || '—'}</p>
            <p className="text-xs text-muted-foreground">Sent {formatDay(row.sentDay)} · first report {formatDay(row.firstReportDay)}</p>
          </div>
          {status(row)}
        </div>
      )}
    />
  );
}

function AwaitingList({ rows }: { rows: AwaitingRow[] }) {
  return (
    <WorkList
      rows={rows} rowKey={row => row.requestId} csvName="pestec-awaiting"
      empty="Every request sent to Pestec has a report back."
      searchText={row => [row.requestNumber, row.complaintId, row.zipCode, row.locationOfSewer].join(' ')}
      columns={[
        { header: 'Request', cell: row => <RequestLinks row={row} />, csv: row => row.requestNumber },
        { header: 'Complaint', csv: row => row.complaintId, csvOnly: true },
        { header: 'Location', cell: row => <><span className="block">{row.locationOfSewer || '—'}</span>{row.zipCode && <span className="text-xs text-muted-foreground">ZIP {row.zipCode}</span>}</>, csv: row => [row.locationOfSewer, row.zipCode].filter(Boolean).join(' ') },
        { header: 'Sent', cell: row => formatDay(row.sentDay), csv: row => row.sentDay, className: 'whitespace-nowrap' },
        { header: 'Due', cell: row => formatDay(row.dueBy), csv: row => row.dueBy, className: 'whitespace-nowrap' },
        { header: 'Waiting', cell: row => <span className="tabular-nums">{plural(row.daysWaiting, 'day')}</span>, csv: row => row.daysWaiting, className: 'whitespace-nowrap text-right' },
        { header: 'Status', cell: row => <AwaitingFlags row={row} />, csv: row => [row.overdue ? 'Overdue' : '', row.acknowledgementLate ? 'Not confirmed' : '', row.acknowledged ? 'Receipt confirmed' : ''].filter(Boolean).join('; ') || 'Waiting' },
      ]}
      card={row => (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <RequestLinks row={row} />
            <p className="text-sm">{row.locationOfSewer || 'No location'}{row.zipCode ? ` · ${row.zipCode}` : ''}</p>
            <p className="text-xs text-muted-foreground">Sent {formatDay(row.sentDay)} · due {formatDay(row.dueBy)}</p>
            <AwaitingFlags row={row} />
          </div>
          <span className="shrink-0 text-right"><span className="block text-xl font-bold tabular-nums">{row.daysWaiting}</span><span className="text-xs text-muted-foreground">days</span></span>
        </div>
      )}
    />
  );
}

function FindingCounts({ row }: { row: ReviewRow }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {row.obstructed > 0 && <Flag tone="warn">{row.obstructed} obstructed</Flag>}
      {row.missingHardware > 0 && <Flag tone="warn">{row.missingHardware} missing wire/PVC</Flag>}
      {row.mosquito > 0 && <Flag tone="late"><Bug className="mr-1 h-3 w-3" />{row.mosquito} mosquito</Flag>}
    </span>
  );
}

function ReviewButton({ visitId }: { visitId: string }) {
  const queryClient = useQueryClient();
  const review = useMutation({
    mutationFn: () => markPestecVisitReviewed({ data: { visitId, status: 'Reviewed' } }),
    onSuccess: async () => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['pestecTreatmentVisits'] }), queryClient.invalidateQueries({ queryKey: ['complaints'] })]);
      toast.success('Marked reviewed');
    },
    onError: error => toast.error(error.message),
  });
  return <Button variant="outline" className="h-11 sm:h-9" disabled={review.isPending} onClick={() => review.mutate()}><Check className="mr-1.5 h-4 w-4" />{review.isPending ? 'Saving…' : 'Mark reviewed'}</Button>;
}

function ReviewList({ rows }: { rows: ReviewRow[] }) {
  return (
    <WorkList
      rows={rows} rowKey={row => row.visitId} csvName="pestec-to-review"
      empty="All Pestec reports have been reviewed."
      searchText={row => [row.requestNumber, row.complaintId, row.technician, row.visitType, row.reviewStatus].join(' ')}
      columns={[
        { header: 'Request', cell: row => <RequestLinks row={row} />, csv: row => row.requestNumber },
        { header: 'Complaint', csv: row => row.complaintId, csvOnly: true },
        { header: 'Responded', cell: row => formatDay(row.dateResponded), csv: row => row.dateResponded, className: 'whitespace-nowrap' },
        { header: 'Visit', cell: row => <><span className="block">{row.visitType || '—'}</span>{row.technician && <span className="text-xs text-muted-foreground">{row.technician}</span>}</>, csv: row => [row.visitType, row.technician].filter(Boolean).join(' · ') },
        { header: 'Locations', cell: row => <span className="tabular-nums">{row.locations}</span>, csv: row => row.locations, className: 'text-right' },
        { header: 'Findings', cell: row => <FindingCounts row={row} />, csv: row => `${row.obstructed} obstructed; ${row.missingHardware} missing hardware; ${row.mosquito} mosquito` },
        { header: 'Review', cell: row => <div className="flex flex-wrap items-center gap-2">{row.reviewStatus === 'Needs follow-up' && <Flag tone="warn">Needs follow-up</Flag>}<ReviewButton visitId={row.visitId} /></div>, csv: row => row.reviewStatus },
      ]}
      card={row => (
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-3">
            <RequestLinks row={row} />
            {row.reviewStatus === 'Needs follow-up' && <Flag tone="warn">Needs follow-up</Flag>}
          </div>
          <p className="text-sm">{row.visitType || 'Visit'} · responded {formatDay(row.dateResponded) || '—'} · {plural(row.locations, 'location')}</p>
          {row.technician && <p className="text-xs text-muted-foreground">{row.technician}</p>}
          <FindingCounts row={row} />
          <ReviewButton visitId={row.visitId} />
        </div>
      )}
    />
  );
}

const findingColumns = (extra: Column<FindingRow>[]): Column<FindingRow>[] => [
  { header: 'Request', cell: row => <RequestLinks row={row} />, csv: row => row.requestNumber },
  { header: 'Complaint', csv: row => row.complaintId, csvOnly: true },
  { header: 'Responded', cell: row => formatDay(row.dateResponded), csv: row => row.dateResponded, className: 'whitespace-nowrap' },
  { header: 'Structure', cell: row => row.structure || '—', csv: row => row.structure },
  ...extra,
];

function SewerList({ rows, rangeLabel }: { rows: FindingRow[]; rangeLabel: string }) {
  const obstruction = (row: FindingRow) => (row.obstructed ? [row.obstructionTypes.join(', ') || 'Obstructed', row.obstructionNotes].filter(Boolean).join(' · ') : '');
  const hardware = (row: FindingRow) => (row.missingHardware.length ? `Missing ${row.missingHardware.map(item => (item === 'Wire' ? 'wire' : item)).join(' and ')}${row.hardwareReplaced ? ' (replaced)' : ''}` : '');
  return (
    <WorkList
      rows={rows} rowKey={row => row.locationId} csvName="pestec-sewer-problems"
      empty={`No obstructed PG&E vaults or catch basins, and no missing wire or PVC in the last ${rangeLabel}.`}
      searchText={row => [row.requestNumber, row.complaintId, row.structure, obstruction(row), hardware(row)].join(' ')}
      columns={findingColumns([
        { header: 'Obstruction', cell: row => obstruction(row) || '—', csv: obstruction },
        { header: 'Hardware', cell: row => (hardware(row) ? <Flag tone={row.hardwareReplaced ? 'ok' : 'warn'}>{hardware(row)}</Flag> : '—'), csv: hardware },
      ])}
      card={row => (
        <div className="space-y-1.5">
          <div className="flex items-start justify-between gap-3"><RequestLinks row={row} /><span className="shrink-0 text-xs text-muted-foreground">{formatDay(row.dateResponded)}</span></div>
          <p className="text-sm font-medium">{row.structure || 'Location'}</p>
          {obstruction(row) && <p className="text-sm text-muted-foreground">Obstructed: {obstruction(row)}</p>}
          {hardware(row) && <Flag tone={row.hardwareReplaced ? 'ok' : 'warn'}>{hardware(row)}</Flag>}
        </div>
      )}
    />
  );
}

function MosquitoList({ rows, rangeLabel }: { rows: FindingRow[]; rangeLabel: string }) {
  const levelTone = (level: string) => (level === 'High' ? 'late' : level === 'Moderate' ? 'warn' : 'muted');
  return (
    <WorkList
      rows={rows} rowKey={row => row.locationId} csvName="pestec-mosquitoes"
      empty={`No mosquitoes reported in the last ${rangeLabel}.`}
      searchText={row => [row.requestNumber, row.complaintId, row.structure, row.mosquitoesSeen, row.mosquitoLevel].join(' ')}
      columns={findingColumns([
        { header: 'Seen', cell: row => row.mosquitoesSeen, csv: row => row.mosquitoesSeen },
        { header: 'Amount', cell: row => (row.mosquitoLevel ? <Flag tone={levelTone(row.mosquitoLevel)}>{row.mosquitoLevel}</Flag> : '—'), csv: row => row.mosquitoLevel },
        { header: 'Standing water', cell: row => row.standingWater || '—', csv: row => row.standingWater },
      ])}
      card={row => (
        <div className="space-y-1.5">
          <div className="flex items-start justify-between gap-3"><RequestLinks row={row} /><span className="shrink-0 text-xs text-muted-foreground">{formatDay(row.dateResponded)}</span></div>
          <p className="text-sm font-medium">{row.structure || 'Location'}</p>
          <p className="flex flex-wrap items-center gap-2 text-sm"><Bug className="h-4 w-4 text-destructive" />{row.mosquitoesSeen}{row.mosquitoLevel && <Flag tone={levelTone(row.mosquitoLevel)}>{row.mosquitoLevel}</Flag>}</p>
          {row.standingWater && <p className="text-xs text-muted-foreground">Standing water: {row.standingWater}</p>}
        </div>
      )}
    />
  );
}

function ProductList({ rows, rangeLabel }: { rows: ProductRow[]; rangeLabel: string }) {
  const amount = (value: number, unit: string) => (value ? `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}${unit ? ` ${unit}` : ''}` : '—');
  return (
    <WorkList
      rows={rows} rowKey={row => `${row.product}|${row.unit}`} csvName="pestec-bait-used"
      empty={`No baited locations in the last ${rangeLabel}.`}
      searchText={row => `${row.product} ${row.unit}`}
      columns={[
        { header: 'Bait product', cell: row => <span className="font-medium">{row.product}</span>, csv: row => row.product },
        { header: 'Locations', cell: row => <span className="tabular-nums">{row.locations}</span>, csv: row => row.locations, className: 'text-right' },
        { header: 'Placed', cell: row => <span className="tabular-nums">{amount(row.placed, row.unit)}</span>, csv: row => row.placed, className: 'text-right' },
        { header: 'Eaten', cell: row => <span className="tabular-nums">{amount(row.consumed, row.unit)}</span>, csv: row => row.consumed, className: 'text-right' },
        { header: 'Unit', csv: row => row.unit, csvOnly: true },
      ]}
      card={row => (
        <div className="flex items-start justify-between gap-3">
          <div><p className="font-medium">{row.product}</p><p className="text-xs text-muted-foreground">{plural(row.locations, 'location')}</p></div>
          <p className="text-right text-sm tabular-nums">{amount(row.placed, row.unit)} placed<br /><span className="text-muted-foreground">{amount(row.consumed, row.unit)} eaten</span></p>
        </div>
      )}
    />
  );
}
