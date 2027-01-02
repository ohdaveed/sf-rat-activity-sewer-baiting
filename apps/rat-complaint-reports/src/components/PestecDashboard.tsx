import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ClientOnly, Link } from '@tanstack/react-router';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Loading } from '@project/components/ui/loading';
import { SegmentedButtons } from '@project/components/ui/segmented-buttons';
import { EmptyState } from '@project/components/ui/empty-state';
import { tableHeadClass } from '@project/components/lib/choice-styles';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { SearchBar } from '@project/components/ui/search-bar';
import { Skeleton } from '@project/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@project/components/ui/tabs';
import { Disclosure } from '@project/components/ui/disclosure';
import { ArrowDown, ArrowUp, ArrowUpDown, BarChart3, Bug, ClipboardList, Download, Truck } from 'lucide-react';
import { AddressLink } from './AddressLink';
import { ReviewNote, VisitReviewActions } from './VisitReview';
import { ManholeLookupDialog } from './ManholeHistory';
import { PestecCsvImportDialog } from './PestecCsvImport';
import { RichTooltip } from './RichTooltip';
import { useMinWidth } from './complaint-section';
import { downloadCsv } from '../lib/download-csv';
import { formatDay, formatMonth } from '../lib/dates';
import { atRequestAddress } from '../lib/locations';
import { NEEDS_FOLLOW_UP_BADGE, PESTEC_BADGES, levelTone, pestecBadge, type BadgeTone } from '../lib/status';
import { PESTEC_ACK_BUSINESS_DAYS, PESTEC_RESPONSE_TARGET_DAYS } from '../lib/pestec-timing';
import { nextSort, sortRows, type TableSort } from '../lib/table-sort';
import { BAIT_BANDS, baitChartRows, responseGap, type BaitBand, type BaitChartRow } from '../lib/pestec-bait-chart';
import type { AwaitingRow, DashboardRange, FindingRow, PestecDashboard as Dashboard, ProductRow, ReviewRow, UnfinishedRow } from '../lib/pestec-dashboard.types';

export const DASHBOARD_TABS = ['awaiting', 'unfinished', 'review', 'sewer', 'mosquito', 'bait'] as const;
export type DashboardTab = (typeof DASHBOARD_TABS)[number];

const RANGE_LABELS: Record<DashboardRange, string> = { 30: '30 days', 90: '90 days', 180: '6 months', 365: '12 months' };
const PAGE = 25;
/** Phones start with fewer cards, so the numbers and charts under the list are in reach. */
const PHONE_FIRST = 5;

const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : null);
/** Below this many, a percentage hides how little it stands on, so cards show the count instead. */
const FEW = 5;
const share = (part: number, whole: number) => (whole && whole < FEW ? `${part} of ${whole}` : whole ? `${percent(part, whole)}%` : 'None rated');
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
  const wide = useMinWidth(640);
  const rangeLabel = RANGE_LABELS[range];
  const response = data.response.current;
  const previous = data.response.previous;
  const sewerRows = useMemo(() => data.findings.filter(row => row.obstructed || (row.missingHardware.length > 0 && !row.hardwareReplaced)), [data.findings]);
  const mosquitoRows = useMemo(() => data.findings.filter(row => row.mosquitoesSeen && row.mosquitoesSeen !== 'None'), [data.findings]);
  const tabBar = useRef<HTMLDivElement>(null);
  // On a phone the tabs are wider than the screen, so a link to a later tab would open with that tab out of sight.
  useEffect(() => {
    const bar = tabBar.current;
    const active = bar?.querySelector('[role="tab"][aria-selected="true"]');
    if (!bar || !active) return;
    const barBox = bar.getBoundingClientRect();
    const tabBox = active.getBoundingClientRect();
    if (tabBox.left < barBox.left || tabBox.right > barBox.right) bar.scrollLeft += tabBox.left + tabBox.width / 2 - (barBox.left + barBox.width / 2);
  }, [tab, data.hasAnyData]);
  const needAction = data.awaiting.filter(row => row.overdue || row.acknowledgementLate).length;
  const unsentVisits = data.current.unsentVisits;

  // The counts of open work are on the tabs, so these cards only hold what a tab doesn't show.
  // Phones show the lists first: they are the work, and the numbers are background.
  const keyNumbers = (
    <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
      <Stat
        className="col-span-2 sm:col-span-1"
        label={`Answered within ${PESTEC_RESPONSE_TARGET_DAYS} days`} value={share(response.withinTarget, response.due)}
        tooltip={<RichTooltip title="Response target rule" description="Counts requests by the day they were due, after a real send. Under 5 due shows a count instead of %. Median days covers answered requests sent in this period." label="About response target" />}
        note={response.due
          ? `${response.withinTarget} of ${plural(response.due, 'request')} due in this period${response.unanswered ? ` · ${response.unanswered} still unanswered` : ''}`
          : 'No request came due in this period'}
        detail={response.medianDays === null ? '' : `Answers took a median of ${plural(response.medianDays, 'day')}`}
        compare={versusShare(response.withinTarget, response.due, previous.withinTarget, previous.due, rangeLabel)}
      />
      <Stat
        label="Locations reported" value={data.current.locations.toLocaleString()}
        note={plural(data.current.visits, 'visit')}
        detail={unsentVisits ? `${unsentVisits === data.current.visits ? 'All' : unsentVisits.toLocaleString()} on test sends or unsent requests` : ''}
        compare={data.previous.visits ? versus(data.current.locations, data.previous.locations, '', rangeLabel) : `No reports in the ${rangeLabel} before`}
      />
      <Stat
        label="Heavy bait take" value={share(data.current.heavy, data.current.rated)}
        note={data.current.rated ? `${data.current.heavy} of ${plural(data.current.rated, 'rated location')} over half eaten` : 'No bait readings yet'}
        detail={data.current.unsentRatedVisits ? `Includes ${plural(data.current.unsentRatedVisits, 'report')} on test sends or unsent requests` : ''}
        compare={versusShare(data.current.heavy, data.current.rated, data.previous.heavy, data.previous.rated, rangeLabel)}
      />
    </section>
  );

  return (
    <div className="space-y-5 sm:space-y-8">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-label text-label-md font-semibold text-primary"><BarChart3 className="h-4 w-4" aria-hidden="true" />Baiting requests</p>
          <h1 className="mt-1 font-headline text-headline-md tracking-tight sm:text-headline-lg">Pestec results</h1>
          <p className="mt-1 font-body text-body-sm tabular-nums text-muted-foreground">Results from {formatDay(data.range.from)} to {formatDay(data.range.to)}. <TabName>Awaiting Pestec</TabName>, <TabName>Not finished</TabName>, and <TabName>To review</TabName> always show all open work.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
          <ManholeLookupDialog />
          {data.isSupervisor && <Button asChild type="button" variant="outline" className="min-h-11"><Link to="/pestec-invoice-uploads"><ClipboardList aria-hidden="true" />Invoice uploads</Link></Button>}
          {data.isSupervisor && <PestecCsvImportDialog />}
          <RangePicker value={range} onChange={onRangeChange} />
        </div>
      </header>

      {!data.hasAnyData ? <FirstUse /> : (
        <>
          {wide && keyNumbers}

          <section aria-label="Work lists">
            <Tabs value={tab} onValueChange={value => onTabChange(value as DashboardTab)}>
              <div ref={tabBar} className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
                <TabsList className="w-max">
                  <WorkTab value="awaiting" count={data.awaiting.length} needAction={needAction}>Awaiting Pestec</WorkTab>
                  <WorkTab value="unfinished" count={data.unfinished.length}>Not finished</WorkTab>
                  <WorkTab value="review" count={data.review.length}>To review</WorkTab>
                  <WorkTab value="sewer" count={sewerRows.length}>Sewer problems</WorkTab>
                  <WorkTab value="mosquito" count={mosquitoRows.length}>Mosquitoes</WorkTab>
                  <WorkTab value="bait">Bait used</WorkTab>
                </TabsList>
              </div>
              <TabsContent value="awaiting" className="mt-4"><AwaitingList rows={data.awaiting} /></TabsContent>
              <TabsContent value="unfinished" className="mt-4"><UnfinishedList rows={data.unfinished} /></TabsContent>
              <TabsContent value="review" className="mt-4"><ReviewList rows={data.review} isSupervisor={Boolean(data.isSupervisor)} /></TabsContent>
              <TabsContent value="sewer" className="mt-4"><SewerList rows={sewerRows} rangeLabel={rangeLabel} obstructed={data.current.obstructed} missingHardware={data.current.missingHardware} /></TabsContent>
              <TabsContent value="mosquito" className="mt-4"><MosquitoList rows={mosquitoRows} rangeLabel={rangeLabel} /></TabsContent>
              <TabsContent value="bait" className="mt-4"><ProductList rows={data.products} rangeLabel={rangeLabel} /></TabsContent>
            </Tabs>
            {data.truncated && <p className="mt-3 text-xs text-muted-foreground">Some lists are long, so only the newest rows are shown and counted.</p>}
          </section>

          {!wide && keyNumbers}

          <section aria-label="Charts" className="grid gap-4 lg:grid-cols-2 lg:gap-6">
            <ChartCard
              title="Days to respond" table={responseTable(data.response.weeks)}
              tooltip={<RichTooltip title="Reading this chart" description="Shows median days for answered requests by week sent; test sends aren’t timed. Hollow dots mean some requests from that week are still waiting." label="About Days to respond chart" />}
              subtitle={`Median for answered requests, by the week sent. Test sends aren’t timed.${data.response.weeks.some(week => week.waiting) ? ' Hollow dots: some requests from that week are still waiting.' : ''}`}
            >
              {data.response.weeks.some(week => week.answered)
                ? <ResponseChart weeks={data.response.weeks} />
                : <ResponseEmpty waiting={data.response.weeks.reduce((sum, week) => sum + week.waiting, 0)} visits={data.current.visits} unsentVisits={unsentVisits} range={range} />}
            </ChartCard>
            <ChartCard
              title="Bait eaten" table={baitTable(data.baitWeeks, data.baitBy)}
              tooltip={<RichTooltip title="Bait reading rules" description="Stacked share by response week or month. Heavy take is over half eaten; hatched bars were spoiled, missing, or unchecked. Includes test sends." label="About Bait eaten chart" />}
              subtitle={`Share of locations by how much bait was gone, by the ${data.baitBy} Pestec responded.${unsentVisits ? ` Includes ${plural(unsentVisits, 'report')} on test sends or unsent requests.` : ''}`}
              chartKey={data.baitWeeks.length ? <BaitKey /> : undefined}
            >
              {data.baitWeeks.length ? <BaitChart weeks={data.baitWeeks} by={data.baitBy} /> : <ChartEmpty title="No bait readings in this period" />}
            </ChartCard>
          </section>
        </>
      )}
    </div>
  );
}

export function PestecDashboardLoading() {
  // The same order as the page: phones get the list before the numbers.
  return (
    <Loading label="Loading Pestec results" className="flex flex-col gap-5 space-y-0 sm:gap-8">
      <Skeleton className="h-16 w-64 sm:h-20 sm:w-96" />
      <div className="order-1 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:order-none sm:gap-4">{Array.from({ length: 3 }, (_, index) => <Skeleton key={index} className={`h-32 rounded-lg ${index ? '' : 'col-span-2 sm:col-span-1'}`} />)}</div>
      <div className="space-y-4"><Skeleton className="h-12 rounded-lg" /><Skeleton className="h-80 rounded-lg" /></div>
      <div className="order-2 grid gap-4 sm:order-none lg:grid-cols-2 lg:gap-6"><Skeleton className="h-72 rounded-lg" /><Skeleton className="h-72 rounded-lg" /></div>
    </Loading>
  );
}

function RangePicker({ value, onChange }: { value: DashboardRange; onChange: (range: DashboardRange) => void }) {
  return (
    // Under 360px four equal columns are too narrow for "12 months", so each column fits its own words.
    <SegmentedButtons
      label="Period" mark="bar" className="grid w-full shrink-0 grid-cols-[repeat(4,auto)] min-[360px]:grid-cols-4 sm:w-auto" optionClassName="px-xs min-[360px]:px-sm"
      value={value} onChange={onChange} options={([30, 90, 180, 365] as DashboardRange[]).map(option => ({ value: option, label: RANGE_LABELS[option] }))}
    />
  );
}

function FirstUse() {
  return (
    <EmptyState
      look="solid"
      heading="h2"
      icon={<Truck />}
      title="No Pestec reports yet"
      action={<Button asChild><Link to="/"><ClipboardList aria-hidden="true" />Go to complaints</Link></Button>}
    >
      When a baiting request is sent to Pestec it shows here while it waits. Once Pestec reports their treatment, this page fills in response times, bait eaten, sewer problems and mosquitoes.
    </EmptyState>
  );
}

const TabName = ({ children }: { children: ReactNode }) => <strong className="font-semibold text-foreground">{children}</strong>;

function Stat({ label, value, note, detail, compare, tooltip, className = '' }: {
  label: string; value: string; note: string; detail?: string; compare?: string; tooltip?: ReactNode; className?: string;
}) {
  return (
    <div className={`rounded-lg border border-border bg-surface p-4 shadow-sm sm:p-5 ${className}`}>
      <div className="flex items-center gap-1.5">
        <span className="block font-label text-label-md font-medium text-muted-foreground">{label}</span>
        {tooltip}
      </div>
      <span className="mt-2 block font-headline text-headline-lg font-semibold tabular-nums tracking-tight">{value}</span>
      <span className="mt-1 block font-label text-label-sm tabular-nums text-muted-foreground">{note}</span>
      {detail && <span className="mt-1 block font-label text-label-sm tabular-nums text-muted-foreground">{detail}</span>}
      {compare && <span className="mt-1 block font-label text-label-sm tabular-nums text-muted-foreground">{compare}</span>}
    </div>
  );
}

type ChartTable = { headers: string[]; rows: string[][] };

function ChartCard({ title, subtitle, table, chartKey, tooltip, children }: { title: string; subtitle: string; table: ChartTable; chartKey?: ReactNode; tooltip?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg border border-border bg-surface p-4 shadow-sm sm:p-6">
      <div className="flex items-center gap-1.5">
        <h2 className="font-headline text-headline-sm">{title}</h2>
        {tooltip}
      </div>
      <p className="font-body text-body-sm text-muted-foreground">{subtitle}</p>
      {chartKey}
      <div className="mt-4 h-64" {...(table.rows.length ? { role: 'img', 'aria-label': `${title} chart. The table below has the same numbers.` } : {})}>
        <ClientOnly fallback={<Skeleton className="h-full w-full" />}>{children}</ClientOnly>
      </div>
      {table.rows.length > 0 && (
        <Disclosure look="plain" className="mt-3 border-t border-border pt-1" rowClassName="text-primary" label={<>Show as table<span className="sr-only">: {title}</span></>}>
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={`${title} table`}>
            <table className="w-full font-body text-body-sm">
              <thead><tr className={tableHeadClass}>{table.headers.map((header, index) => <th key={header} scope="col" className={`whitespace-nowrap py-2 pr-3 font-medium ${index ? 'text-right' : 'text-left'}`}>{header}</th>)}</tr></thead>
              <tbody>
                {table.rows.map(([week, ...cells]) => (
                  <tr key={week} className="border-b border-border last:border-0">
                    <th scope="row" className="whitespace-nowrap py-2 pr-3 text-left font-normal tabular-nums">{week}</th>
                    {cells.map((cell, index) => <td key={table.headers[index + 1]} className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{cell}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Disclosure>
      )}
    </div>
  );
}

const responseTable = (weeks: Dashboard['response']['weeks']): ChartTable => ({
  headers: ['Week sent', 'Median days', 'Answered', 'Waiting'],
  rows: weeks.map(week => [formatDay(week.week), week.medianDays === null ? 'None yet' : String(week.medianDays), String(week.answered), String(week.waiting)]),
});
type BaitBy = Dashboard['baitBy'];
const barLabel = (start: string, by: BaitBy) => (by === 'month' ? formatMonth(start) : formatDay(start));
const baitTable = (weeks: Dashboard['baitWeeks'], by: BaitBy): ChartTable => ({
  headers: [by === 'month' ? 'Month' : 'Week', ...BAIT_BANDS.map(band => band.label), 'Heavy take'],
  rows: baitChartRows(weeks).map(row => [barLabel(row.week, by), ...BAIT_BANDS.map(band => String(row[band.key])), share(row.heavy, row.rated)]),
});

function ChartEmpty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <EmptyState title={title} className="h-full justify-center p-lg">{children}</EmptyState>
  );
}

/** Says why there is no response time to draw, so an empty chart beside a full Bait eaten chart isn't a puzzle. */
function ResponseEmpty({ waiting, visits, unsentVisits, range }: { waiting: number; visits: number; unsentVisits: number; range: DashboardRange }) {
  const gap = responseGap({ waiting, visits, unsentVisits });
  const reports = unsentVisits === visits ? `The ${plural(unsentVisits, 'Pestec report')} in this period` : `${unsentVisits.toLocaleString()} of the ${visits.toLocaleString()} Pestec reports in this period`;
  return (
    <ChartEmpty title="No response times for this period">
      {gap === 'waiting' && `${plural(waiting, 'request')} sent in this period ${waiting === 1 ? 'is' : 'are'} still waiting for a report.`}
      {gap === 'not-sent' && `${reports} ${unsentVisits === 1 ? 'answers a request' : 'answer requests'} that never really went to Pestec, such as a test send. The ${PESTEC_RESPONSE_TARGET_DAYS}-day clock starts at a real send, so there is no response time to show. Bait eaten still counts ${unsentVisits === 1 ? 'it' : 'them'}.`}
      {gap === 'sent-earlier' && `No request was sent to Pestec in this period. The reports under Bait eaten answer requests sent earlier.${range < 365 ? ' Choose a longer period to see their response times.' : ''}`}
      {gap === 'none-sent' && 'No request was sent to Pestec in this period.'}
    </ChartEmpty>
  );
}

const axisProps = { tick: { fontSize: 12, fill: '#4A5261' }, tickLine: false, axisLine: false } as const;

function ResponseChart({ weeks }: { weeks: Dashboard['response']['weeks'] }) {
  const max = Math.max(PESTEC_RESPONSE_TARGET_DAYS + 2, ...weeks.map(week => week.medianDays ?? 0));
  return (
    <div className="flex h-full flex-col">
      {/* Above the chart, because on a phone the words covered the line. */}
      <p className="flex items-center justify-end gap-2 font-label text-label-sm text-destructive"><span className="w-6 border-t border-dashed border-current" aria-hidden="true" />{PESTEC_RESPONSE_TARGET_DAYS}-day target</p>
      <div className="min-h-0 flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={weeks} accessibilityLayer={false} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
            <CartesianGrid vertical={false} stroke="#D3DAE4" />
            <XAxis dataKey="week" tickFormatter={formatDay} {...axisProps} minTickGap={24} />
            <YAxis domain={[0, Math.ceil(max)]} allowDecimals={false} {...axisProps} />
            <ReferenceLine y={PESTEC_RESPONSE_TARGET_DAYS} stroke="#9B3921" strokeDasharray="4 4" />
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
      </div>
    </div>
  );
}

const unratedBand = BAIT_BANDS.find(band => band.key === 'unrated')!;
const KEY_HATCH = 'bait-key-hatch';
const CHART_HATCH = 'bait-chart-hatch';

/** Diagonal lines for "Couldn't rate", so it reads as no reading and not as one more color. */
const Hatch = ({ id }: { id: string }) => (
  <pattern id={id} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <rect width="6" height="6" fill={unratedBand.fill} />
    <line x1="0" y1="0" x2="0" y2="6" stroke={unratedBand.stroke} strokeWidth="2" />
  </pattern>
);
const bandFill = (band: BaitBand, hatch: string) => (band.key === 'unrated' ? `url(#${hatch})` : band.fill);

const Swatch = ({ band }: { band: BaitBand }) => (
  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" className="shrink-0">
    <rect x="0.5" y="0.5" width="13" height="13" rx="2" fill={bandFill(band, KEY_HATCH)} stroke={band.stroke} />
  </svg>
);

/** The key sits above the chart and names the heavy bands in words, so nobody has to judge them by color. */
function BaitKey() {
  const item = (band: BaitBand) => <span key={band.key} className="inline-flex items-center gap-1.5"><Swatch band={band} />{band.label}</span>;
  return (
    <div className="mt-3 space-y-1.5 text-sm text-muted-foreground">
      <svg aria-hidden="true" width="0" height="0" className="absolute"><defs><Hatch id={KEY_HATCH} /></defs></svg>
      <ul aria-label="Bait eaten key" className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        {BAIT_BANDS.filter(band => !band.heavy && band.key !== 'unrated').map(band => <li key={band.key}>{item(band)}</li>)}
        <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-md bg-muted px-2 py-1"><span className="font-semibold text-foreground">Heavy take:</span>{BAIT_BANDS.filter(band => band.heavy).map(item)}</li>
        <li>{item(unratedBand)}</li>
      </ul>
      <p className="text-xs">Heavy take is over half the bait eaten. It can mean heavy rodent activity. Couldn’t rate: the bait was spoiled, missing or not checked.</p>
    </div>
  );
}

function BaitTooltip({ active, payload, by }: { by: BaitBy; active?: boolean; payload?: Array<{ payload: BaitChartRow }> }) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  const title = by === 'month' ? formatMonth(row.week) : `Week of ${formatDay(row.week)}`;
  if (!row.total) return <div className="rounded-md border bg-popover p-3 text-sm text-popover-foreground shadow-md"><p className="font-semibold">{title}</p><p className="mt-1 text-muted-foreground">No bait readings</p></div>;
  return (
    <div className="rounded-md border bg-popover p-3 text-sm text-popover-foreground shadow-md">
      <p className="font-semibold">{title}</p>
      <ul className="mt-1.5 space-y-1">
        {[...BAIT_BANDS].reverse().filter(band => row[band.key] > 0).map(band => (
          <li key={band.key} className="flex items-center gap-2"><Swatch band={band} />{band.label}<span className="ml-auto pl-4 tabular-nums">{row[band.key]} of {row.total}</span></li>
        ))}
      </ul>
      <p className="mt-2 border-t pt-2 text-muted-foreground">Heavy take: {row.rated ? `${row.heavy} of ${plural(row.rated, 'rated location')}` : 'no rated locations'}</p>
    </div>
  );
}

function BaitChart({ weeks, by }: { weeks: Dashboard['baitWeeks']; by: BaitBy }) {
  const rows = baitChartRows(weeks);
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={rows} accessibilityLayer={false} stackOffset="expand" margin={{ top: 8, right: 4, bottom: 0, left: -16 }}>
        <defs><Hatch id={CHART_HATCH} /></defs>
        <CartesianGrid vertical={false} stroke="#D3DAE4" />
        <XAxis dataKey="week" tickFormatter={start => barLabel(start, by)} {...axisProps} minTickGap={16} interval={rows.length <= 5 ? 0 : 'preserveStartEnd'} />
        <YAxis tickFormatter={value => `${Math.round(Number(value) * 100)}%`} {...axisProps} />
        <Tooltip content={<BaitTooltip by={by} />} cursor={{ fill: '#EEF1F5', fillOpacity: 0.6 }} />
        {BAIT_BANDS.map(band => <Bar key={band.key} dataKey={band.key} name={band.label} stackId="take" fill={bandFill(band, CHART_HATCH)} stroke={band.stroke} strokeWidth={1} isAnimationActive={false} />)}
      </BarChart>
    </ResponsiveContainer>
  );
}

function WorkTab({ value, count, needAction = 0, children }: { value: DashboardTab; count?: number; needAction?: number; children: ReactNode }) {
  return (
    <TabsTrigger value={value} className="gap-sm px-md">
      {children}
      {count !== undefined && <span className="font-label text-label-sm tabular-nums text-muted-foreground">{count}</span>}
      {needAction > 0 && (
        // Plain text: this is inside the tab's button, and a button can't hold another. The list below says what late means.
        <Badge tone="danger" className="tabular-nums">{needAction} late<span className="sr-only"> (overdue or not confirmed)</span></Badge>
      )}
    </TabsTrigger>
  );
}

// ---------- Work lists: one shape for every tab (search, show more, CSV, table on desktop, cards on phones) ----------

/** A list column. csvOnly columns go in the CSV download but not on screen. `sort` makes the header sort the list; give it to dates and numbers. */
type Column<T> = { header: string; cell?: (row: T) => ReactNode; csv: (row: T) => string | number; className?: string; csvOnly?: boolean; sort?: (row: T) => string | number };

function WorkList<T>({ rows, columns, rowKey, card, searchText, searchHint, empty, csvName, cardsUntil = 'lg' }: {
  rows: T[]; columns: Column<T>[]; rowKey: (row: T) => string; card: (row: T) => ReactNode;
  searchText: (row: T) => string; empty: string; csvName: string;
  /** What the search box says it finds. Name only what searchText holds. */
  searchHint: string;
  /** Cards up to 1024 px, because on a tablet the table breaks request and complaint numbers. `xl` keeps them up to 1280 px, for a wider table. */
  cardsUntil?: 'lg' | 'xl';
}) {
  const [term, setTerm] = useState('');
  const [extra, setExtra] = useState(0);
  const [sort, setSort] = useState<TableSort | null>(null);
  const shown = (useMinWidth(640) ? PAGE : PHONE_FIRST) + extra;
  const filtered = useMemo(() => {
    const needle = term.trim().toLowerCase();
    const found = needle ? rows.filter(row => searchText(row).toLowerCase().includes(needle)) : rows;
    const sortBy = sort && columns.find(column => column.header === sort.header)?.sort;
    return sortBy ? sortRows(found, sortBy, sort.direction) : found;
  }, [rows, columns, term, searchText, sort]);
  const visible = filtered.slice(0, shown);
  const shownColumns = columns.filter(column => !column.csvOnly);

  if (!rows.length) return <EmptyState>{empty}</EmptyState>;
  return (
    <div className="rounded-lg border border-border bg-surface shadow-sm">
      <div className="flex flex-col gap-2 border-b border-border p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <SearchBar
          value={term}
          onValueChange={next => { setTerm(next); setExtra(0); }}
          placeholder={searchHint}
          aria-label="Search this list"
          containerClassName="sm:w-80"
        />
        <div className="flex items-center justify-between gap-3">
          <span role="status" className="font-label text-label-sm tabular-nums text-muted-foreground">{filtered.length === rows.length ? plural(rows.length, 'row') : `${filtered.length} of ${rows.length} rows`}</span>
          <Button variant="outline" className="min-h-tap font-label text-label-md" onClick={() => downloadCsv(csvName, columns, filtered)} disabled={!filtered.length}><Download className="mr-2 h-4 w-4" />CSV</Button>
        </div>
      </div>
      {!filtered.length ? (
        <EmptyState look="plain" action={<Button variant="outline" onClick={() => setTerm('')}>Clear search</Button>}>Nothing matches “{term}”.</EmptyState>
      ) : (
        <>
          <div className={`hidden overflow-x-auto ${cardsUntil === 'xl' ? 'xl:block' : 'lg:block'}`}>
            <table className="w-full font-body text-body-sm">
              <thead><tr className={`${tableHeadClass} text-left`}>{shownColumns.map(column => (
                <th key={column.header} scope="col" className={`px-4 py-3 ${column.className ?? ''}`} aria-sort={column.sort && (sort?.header === column.header ? sort.direction : 'none')}>
                  {column.sort ? <SortButton header={column.header} sort={sort} onSort={() => setSort(current => nextSort(current, column.header))} /> : column.header}
                </th>
              ))}</tr></thead>
              <tbody>{visible.map(row => <tr key={rowKey(row)} className="border-b border-border last:border-0 align-top">{shownColumns.map(column => <td key={column.header} className={`px-4 py-3 ${column.className ?? ''}`}>{column.cell?.(row)}</td>)}</tr>)}</tbody>
            </table>
          </div>
          <ul className={`divide-y ${cardsUntil === 'xl' ? 'xl:hidden' : 'lg:hidden'}`}>{visible.map(row => <li key={rowKey(row)} className="px-4 py-3.5">{card(row)}</li>)}</ul>
          {filtered.length > shown && (
            <div className="border-t border-border p-3 text-center"><Button variant="ghost" className="min-h-tap font-label text-label-md tabular-nums" onClick={() => setExtra(count => count + PAGE)}>Show {Math.min(PAGE, filtered.length - shown)} more</Button></div>
          )}
        </>
      )}
    </div>
  );
}

/** Looks and works like the column headers on Complaints. */
function SortButton({ header, sort, onSort }: { header: string; sort: TableSort | null; onSort: () => void }) {
  const active = sort?.header === header;
  const Icon = !active ? ArrowUpDown : sort.direction === 'ascending' ? ArrowUp : ArrowDown;
  return (
    <button type="button" onClick={onSort} className={`-my-3 inline-flex min-h-tap items-center gap-1 whitespace-nowrap rounded font-label text-label-sm font-medium transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${active ? 'text-foreground' : ''}`}>
      {header}<Icon className={`h-3.5 w-3.5 shrink-0 ${active ? '' : 'opacity-60'}`} aria-hidden="true" />
    </button>
  );
}

type LinkedRow = { requestId: string; requestNumber: string; complaintRecordId: string; complaintId: string; locationOfSewer: string; crossStreet?: string; zipCode: string };

/** `at` is where one structure is, when Pestec wrote that down. The address opens the request, with its number under it. The complaint is another record, so it has its own link. */
function RequestAddress({ row, at }: { row: LinkedRow; at?: string }) {
  // The ZIP code is the request's, so it stays with the request's address.
  const elsewhere = Boolean(at && row.locationOfSewer && !atRequestAddress(at, row));
  return (
    <div className="min-w-0">
      <AddressLink to="/baiting-requests/$id" recordId={row.requestId} look="table" also={row.requestNumber}>{at || row.locationOfSewer || (row.requestId ? 'No address' : 'Not linked to a request')}</AddressLink>
      {row.requestId && <p className="font-body text-body-sm text-muted-foreground"><span className="font-mono text-mono-sm tabular-nums">{row.requestNumber || 'No request number'}</span>{!elsewhere && row.zipCode && ` · ${row.zipCode}`}</p>}
      {elsewhere && <p className="break-words font-body text-body-sm text-muted-foreground">Request is for {[row.locationOfSewer, row.zipCode].filter(Boolean).join(', ')}</p>}
      {row.complaintRecordId && row.complaintId && (
        <Link to="/complaints/$id" params={{ id: row.complaintRecordId }} className="inline-flex min-h-tap items-center rounded font-body text-body-sm text-link underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:min-h-0">Complaint {row.complaintId}</Link>
      )}
    </div>
  );
}

/** The spreadsheet keeps the numbers in columns of their own. */
const requestColumns = <T extends LinkedRow>(location = (row: T) => row.locationOfSewer): Column<T>[] => [
  { header: 'Request', csv: row => row.requestNumber, csvOnly: true },
  { header: 'Complaint', csv: row => row.complaintId, csvOnly: true },
  { header: 'Location', className: 'min-w-[13rem]', cell: row => <RequestAddress row={row} />, csv: location },
];

/** Words for an answer nobody gave. */
const Blank = ({ children = 'Not recorded' }: { children?: ReactNode }) => <span className="text-muted-foreground">{children}</span>;

/** A badge in one of the shared tones (DESIGN.md, "Status badges"). */
const Flag = ({ tone, children }: { tone: BadgeTone; children: ReactNode }) => <Badge tone={tone}>{children}</Badge>;

function AwaitingFlags({ row }: { row: AwaitingRow }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {row.overdue && <Flag tone="danger">Overdue</Flag>}
      {row.acknowledgementLate && <Flag tone={PESTEC_BADGES.not_confirmed.tone}>{PESTEC_BADGES.not_confirmed.label}</Flag>}
      {!row.overdue && !row.acknowledgementLate && <Flag tone="plain">{row.acknowledged ? 'Receipt confirmed' : 'Waiting'}</Flag>}
    </div>
  );
}

function UnfinishedList({ rows }: { rows: UnfinishedRow[] }) {
  const badge = (row: UnfinishedRow) => (row.missed ? { tone: 'caution' as const, label: `Treated, ${plural(row.missed, 'location')} not baited` } : pestecBadge(row.pestecStatus, row.baited));
  const label = (row: UnfinishedRow) => badge(row).label;
  const status = (row: UnfinishedRow) => <Flag tone={badge(row).tone}>{label(row)}</Flag>;
  return (
    <>
    <p className="mb-3 text-sm text-muted-foreground">Requests where Pestec reported back, but some locations were not baited or still need a return visit.</p>
    <WorkList
      rows={rows} rowKey={row => row.requestId} csvName="pestec-not-finished" searchHint="Search address, request, complaint…"
      empty="No unfinished requests. Nothing needs a decision."
      searchText={row => [row.requestNumber, row.complaintId, row.zipCode, row.locationOfSewer].join(' ')}
      columns={[
        ...requestColumns<UnfinishedRow>(),
        { header: 'Sent', cell: row => formatDay(row.sentDay), csv: row => row.sentDay, sort: row => row.sentDay, className: 'whitespace-nowrap' },
        { header: 'First report', cell: row => formatDay(row.firstReportDay), csv: row => row.firstReportDay, sort: row => row.firstReportDay, className: 'whitespace-nowrap' },
        { header: 'Status', cell: status, csv: label },
      ]}
      card={row => (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <RequestAddress row={row} />
            <p className="text-xs text-muted-foreground">Sent {formatDay(row.sentDay)} · first report {formatDay(row.firstReportDay)}</p>
          </div>
          {status(row)}
        </div>
      )}
    />
    </>
  );
}

function AwaitingList({ rows }: { rows: AwaitingRow[] }) {
  const overdue = rows.filter(row => row.overdue).length;
  const notConfirmed = rows.filter(row => row.acknowledgementLate).length;
  return (
    <>
    {rows.length > 0 && <p className="mb-1 text-sm font-semibold">{[overdue ? `${overdue} overdue` : '', notConfirmed ? `${notConfirmed} not confirmed` : ''].filter(Boolean).join(' · ') || 'None overdue'}</p>}
    <p className="mb-3 text-sm text-muted-foreground"><strong className="font-semibold text-foreground">Overdue</strong> means no report {PESTEC_RESPONSE_TARGET_DAYS} days after sending. <strong className="font-semibold text-foreground">Not confirmed</strong> means Pestec didn’t confirm receipt within {PESTEC_ACK_BUSINESS_DAYS} business days.</p>
    <WorkList
      rows={rows} rowKey={row => row.requestId} csvName="pestec-awaiting" searchHint="Search address, request, complaint…"
      empty="Every request sent to Pestec has a report back."
      searchText={row => [row.requestNumber, row.complaintId, row.zipCode, row.locationOfSewer].join(' ')}
      columns={[
        ...requestColumns<AwaitingRow>(row => [row.locationOfSewer, row.zipCode].filter(Boolean).join(' ')),
        { header: 'Sent', cell: row => formatDay(row.sentDay), csv: row => row.sentDay, sort: row => row.sentDay, className: 'whitespace-nowrap' },
        { header: 'Due', cell: row => formatDay(row.dueBy), csv: row => row.dueBy, sort: row => row.dueBy, className: 'whitespace-nowrap' },
        { header: 'Waiting', cell: row => <span className="tabular-nums">{plural(row.daysWaiting, 'day')}</span>, csv: row => row.daysWaiting, sort: row => row.daysWaiting, className: 'whitespace-nowrap text-right' },
        { header: 'Status', cell: row => <AwaitingFlags row={row} />, csv: row => [row.overdue ? 'Overdue' : '', row.acknowledgementLate ? 'Not confirmed' : '', row.acknowledged ? 'Receipt confirmed' : ''].filter(Boolean).join('; ') || 'Waiting' },
      ]}
      card={row => (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <RequestAddress row={row} />
            <p className="text-xs text-muted-foreground">Sent {formatDay(row.sentDay)} · due {formatDay(row.dueBy)}</p>
            <AwaitingFlags row={row} />
          </div>
          <span className="shrink-0 text-right"><span className="block text-xl font-semibold tabular-nums">{row.daysWaiting}</span><span className="text-xs text-muted-foreground">days</span></span>
        </div>
      )}
    />
    </>
  );
}

function FindingCounts({ row }: { row: ReviewRow }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {row.obstructed > 0 && <Flag tone="caution">{row.obstructed} obstructed</Flag>}
      {row.missingHardware > 0 && <Flag tone="caution">{row.missingHardware} missing wire/PVC</Flag>}
      {row.mosquito > 0 && <Flag tone="danger"><Bug className="h-3 w-3" aria-hidden="true" />{row.mosquito} mosquito</Flag>}
    </div>
  );
}

function ReviewList({ rows, isSupervisor }: { rows: ReviewRow[]; isSupervisor: boolean }) {
  const actions = (row: ReviewRow) => <VisitReviewActions visitId={row.visitId} status={row.reviewStatus} note={row.reviewNote} isSupervisor={isSupervisor} subject={row.requestNumber || 'Pestec report'} />;
  return (
    <>
    <p className="mb-3 text-sm text-muted-foreground">Pestec visit reports waiting for a supervisor to mark reviewed or flag for follow-up.</p>
    <WorkList
      rows={rows} rowKey={row => row.visitId} csvName="pestec-to-review" cardsUntil="xl" searchHint="Search address, request, technician…"
      empty="All Pestec reports have been reviewed."
      searchText={row => [row.requestNumber, row.complaintId, row.locationOfSewer, row.zipCode, row.technician, row.visitType, row.reviewStatus].join(' ')}
      columns={[
        ...requestColumns<ReviewRow>(),
        { header: 'Responded', cell: row => formatDay(row.dateResponded), csv: row => row.dateResponded, sort: row => row.dateResponded, className: 'whitespace-nowrap' },
        { header: 'Visit', cell: row => <><span className="block">{row.visitType || <Blank />}</span>{row.technician && <span className="text-xs text-muted-foreground">{row.technician}</span>}</>, csv: row => [row.visitType, row.technician].filter(Boolean).join(' · ') },
        { header: 'Locations', cell: row => <span className="tabular-nums">{row.locations}</span>, csv: row => row.locations, sort: row => row.locations, className: 'text-right' },
        { header: 'Findings', cell: row => <FindingCounts row={row} />, csv: row => `${row.obstructed} obstructed; ${row.missingHardware} missing hardware; ${row.mosquito} mosquito` },
        { header: 'Review', cell: row => <div className="space-y-2">{row.reviewStatus === 'Needs follow-up' && <Flag tone={NEEDS_FOLLOW_UP_BADGE.tone}>{NEEDS_FOLLOW_UP_BADGE.label}</Flag>}<ReviewNote status={row.reviewStatus} note={row.reviewNote} /><div className="flex flex-wrap gap-2">{actions(row)}</div></div>, csv: row => row.reviewStatus, className: 'w-[25rem] min-w-[25rem]' },
      ]}
      card={row => (
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-3">
            <RequestAddress row={row} />
            {row.reviewStatus === 'Needs follow-up' && <Flag tone={NEEDS_FOLLOW_UP_BADGE.tone}>{NEEDS_FOLLOW_UP_BADGE.label}</Flag>}
          </div>
          <p className="text-sm">{row.visitType || 'Visit'} · responded {formatDay(row.dateResponded) || 'on an unknown date'} · {plural(row.locations, 'location')}</p>
          {row.technician && <p className="text-xs text-muted-foreground">{row.technician}</p>}
          <FindingCounts row={row} />
          <ReviewNote status={row.reviewStatus} note={row.reviewNote} />
          <div className="flex flex-wrap gap-2">{actions(row)}</div>
        </div>
      )}
    />
    </>
  );
}

const findingColumns = (extra: Column<FindingRow>[]): Column<FindingRow>[] => [
  { header: 'Request', csv: row => row.requestNumber, csvOnly: true },
  { header: 'Complaint', csv: row => row.complaintId, csvOnly: true },
  { header: 'Location', className: 'min-w-[13rem]', cell: row => <RequestAddress row={row} at={row.location} />, csv: row => row.location || row.locationOfSewer },
  { header: 'Request address', csv: row => row.locationOfSewer, csvOnly: true },
  { header: 'Responded', cell: row => formatDay(row.dateResponded), csv: row => row.dateResponded, sort: row => row.dateResponded, className: 'whitespace-nowrap' },
  { header: 'Structure', cell: row => row.structure || <Blank />, csv: row => row.structure },
  ...extra,
];

function SewerList({ rows, rangeLabel, obstructed, missingHardware }: { rows: FindingRow[]; rangeLabel: string; obstructed: number; missingHardware: number }) {
  const obstruction = (row: FindingRow) => (row.obstructed ? [row.obstructionTypes.join(', ') || 'Obstructed', row.obstructionNotes].filter(Boolean).join(' · ') : '');
  const hardware = (row: FindingRow) => (row.missingHardware.length ? `Missing ${row.missingHardware.map(item => (item === 'Wire' ? 'wire' : item)).join(' and ')}${row.hardwareReplaced ? ' (replaced)' : ''}` : '');
  return (
    <>
    {rows.length > 0 && <p className="mb-3 text-sm text-muted-foreground">In the last {rangeLabel}: {obstructed} obstructed · {missingHardware} missing wire or PVC, not replaced.</p>}
    <WorkList
      rows={rows} rowKey={row => row.locationId} csvName="pestec-sewer-problems" searchHint="Search address, request, structure…"
      empty={`No obstructed manholes or catch basins, and no missing wire or PVC in the last ${rangeLabel}.`}
      searchText={row => [row.requestNumber, row.complaintId, row.location, row.locationOfSewer, row.zipCode, row.structure, obstruction(row), hardware(row)].join(' ')}
      columns={findingColumns([
        { header: 'Obstruction', cell: row => obstruction(row) || <Blank>None</Blank>, csv: obstruction },
        { header: 'Hardware', cell: row => (hardware(row) ? <Flag tone={row.hardwareReplaced ? 'quiet' : 'caution'}>{hardware(row)}</Flag> : <Blank>Nothing missing</Blank>), csv: hardware },
      ])}
      card={row => (
        <div className="space-y-1.5">
          <div className="flex items-start justify-between gap-3"><RequestAddress row={row} at={row.location} /><span className="shrink-0 text-xs text-muted-foreground">{formatDay(row.dateResponded)}</span></div>
          {row.structure && <p className="text-sm font-medium">{row.structure}</p>}
          {obstruction(row) && <p className="text-sm text-muted-foreground">Obstructed: {obstruction(row)}</p>}
          {hardware(row) && <Flag tone={row.hardwareReplaced ? 'quiet' : 'caution'}>{hardware(row)}</Flag>}
        </div>
      )}
    />
    </>
  );
}

function MosquitoList({ rows, rangeLabel }: { rows: FindingRow[]; rangeLabel: string }) {
  return (
    <>
    <p className="mb-3 text-sm text-muted-foreground">Manholes and catch basins where Pestec reported mosquitoes or standing water in the last {rangeLabel}.</p>
    <WorkList
      rows={rows} rowKey={row => row.locationId} csvName="pestec-mosquitoes" searchHint="Search address, request, structure…"
      empty={`No mosquitoes reported in the last ${rangeLabel}.`}
      searchText={row => [row.requestNumber, row.complaintId, row.location, row.locationOfSewer, row.zipCode, row.structure, row.mosquitoesSeen, row.mosquitoLevel].join(' ')}
      columns={findingColumns([
        { header: 'Seen', cell: row => row.mosquitoesSeen, csv: row => row.mosquitoesSeen },
        { header: 'Amount', cell: row => (row.mosquitoLevel ? <Flag tone={levelTone(row.mosquitoLevel)}>{row.mosquitoLevel}</Flag> : <Blank />), csv: row => row.mosquitoLevel },
        { header: 'Standing water', cell: row => row.standingWater || <Blank />, csv: row => row.standingWater },
      ])}
      card={row => (
        <div className="space-y-1.5">
          <div className="flex items-start justify-between gap-3"><RequestAddress row={row} at={row.location} /><span className="shrink-0 text-xs text-muted-foreground">{formatDay(row.dateResponded)}</span></div>
          {row.structure && <p className="text-sm font-medium">{row.structure}</p>}
          <div className="flex flex-wrap items-center gap-2 text-sm"><Bug className="h-4 w-4 text-destructive" />{row.mosquitoesSeen}{row.mosquitoLevel && <Flag tone={levelTone(row.mosquitoLevel)}>{row.mosquitoLevel}</Flag>}</div>
          {row.standingWater && <p className="text-xs text-muted-foreground">Standing water: {row.standingWater}</p>}
        </div>
      )}
    />
    </>
  );
}

function ProductList({ rows, rangeLabel }: { rows: ProductRow[]; rangeLabel: string }) {
  const amount = (value: number | null, unit: string) => (value === null ? 'Not recorded' : `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}${unit ? ` ${unit}` : ''}`);
  return (
    <>
    <p className="mb-3 text-sm text-muted-foreground">Total rodenticide placed and eaten by product in the last {rangeLabel}.</p>
    <WorkList
      rows={rows} rowKey={row => `${row.product}|${row.unit}`} csvName="pestec-bait-used" searchHint="Search bait product…"
      empty={`No baited locations in the last ${rangeLabel}.`}
      searchText={row => `${row.product} ${row.unit}`}
      columns={[
        { header: 'Bait product', cell: row => <span className="font-medium">{row.product}</span>, csv: row => row.product },
        { header: 'Locations', cell: row => <span className="tabular-nums">{row.locations}</span>, csv: row => row.locations, sort: row => row.locations, className: 'text-right' },
        // No sorting by amount: each, blocks, oz and lb can't be ranked against each other.
        { header: 'Placed', cell: row => <span className="tabular-nums">{amount(row.placed, row.unit)}</span>, csv: row => row.placed ?? '', className: 'text-right' },
        { header: 'Undiluted', cell: row => <span className="tabular-nums">{amount(row.undilutedOz, 'oz')}</span>, csv: row => row.undilutedOz ?? '', className: 'text-right' },
        { header: 'Eaten', cell: row => <span className="tabular-nums">{amount(row.consumed, row.unit)}</span>, csv: row => row.consumed ?? '', className: 'text-right' },
        { header: 'Unit', csv: row => row.unit, csvOnly: true },
      ]}
      card={row => (
        <div className="flex items-start justify-between gap-3">
          <div><p className="font-medium">{row.product}</p><p className="text-xs text-muted-foreground">{plural(row.locations, 'location')}</p></div>
          <p className="text-right text-sm tabular-nums">{amount(row.placed, row.unit)} placed<br />{row.undilutedOz !== null && <>{amount(row.undilutedOz, 'oz')} undiluted<br /></>}<span className="text-muted-foreground">{amount(row.consumed, row.unit)} eaten</span></p>
        </div>
      )}
    />
    </>
  );
}
