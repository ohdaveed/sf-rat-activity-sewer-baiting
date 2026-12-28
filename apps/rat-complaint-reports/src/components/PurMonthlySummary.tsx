import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { tableHeadClass } from '@project/components/lib/choice-styles';
import { Button } from '@project/components/ui/button';
import { Skeleton } from '@project/components/ui/skeleton';
import { saveFile, withExcelMark } from '../lib/csv-file';
import { getMonthlyPesticideSummary } from '../lib/mosquito-reports.functions';
import { amountText } from '../lib/pest-details';
import { SUMMARY_HEADERS, pasteRows, recentMonths, summaryCells, summaryCsv, type SummaryRow } from '../lib/pur-log';
import { CopyButton } from './CopyButton';
import { CopyNumber } from './CopyNumber';

const total = (row: SummaryRow) => (row.applications === row.noAmount ? 'Amount not recorded' : amountText(row.total, row.unit));
const missing = (row: SummaryRow) => (row.noAmount && row.noAmount < row.applications ? `Leaves out ${row.noAmount} with no amount` : '');

/** One month's pesticide by product, for the state's monthly summary report. It reads the same records as the monthly pesticide report email. */
export function PurMonthlySummary() {
  const [months] = useState(() => recentMonths());
  const [month, setMonth] = useState(months[0].value);
  const label = months.find(item => item.value === month)?.label ?? month;
  const summary = useQuery({ queryKey: ['mosquitoReports', 'summary', month], queryFn: () => getMonthlyPesticideSummary({ data: { month } }), staleTime: 30_000 });
  const rows = summary.data;
  const applications = rows?.reduce((sum, row) => sum + row.applications, 0) ?? 0;
  const counted = `${rows?.length === 1 ? '1 row' : `${rows?.length ?? 0} rows`}, ${applications === 1 ? '1 application' : `${applications} applications`}`;
  return (
    <section aria-labelledby="pur-summary-title" className="space-y-md">
      <div className="flex flex-wrap items-end justify-between gap-md">
        <div className="min-w-0">
          <h2 id="pur-summary-title" className="font-headline text-headline-sm">Pesticide applied in {label}</h2>
          <p className="font-body text-body-sm text-muted-foreground">Totals for the state’s monthly summary report (PR-ENF-060).</p>
        </div>
        <label className="block w-full sm:w-56">
          <span className="mb-1 block font-label text-label-sm font-medium text-muted-foreground">Month</span>
          <select value={month} onChange={event => setMonth(event.target.value)} className="min-h-tap w-full cursor-pointer rounded border border-input bg-surface px-md font-body text-body-md text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-body-sm">
            {months.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
      </div>
      <p role="status" className="sr-only">{rows ? (rows.length ? counted : `No pesticide recorded in ${label}.`) : ''}</p>
      {summary.isPending ? (
        <div role="status" aria-label="Loading the monthly summary" className="space-y-sm">{[0, 1, 2].map(row => <Skeleton key={row} className="h-14 w-full" />)}</div>
      ) : !rows ? (
        <div role="alert" className="rounded-lg border border-border bg-surface p-xl text-center">
          <p className="font-semibold">The monthly summary didn’t load.</p>
          <Button variant="outline" className="mt-md min-h-tap font-label text-label-md" onClick={() => void summary.refetch()}>Try again</Button>
        </div>
      ) : !rows.length ? (
        <p className="rounded-lg border border-dashed border-border bg-surface p-2xl text-center font-body text-body-sm text-muted-foreground">No pesticide recorded in {label}.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-sm">
            <CopyButton variant="secondary" className="min-h-tap" done="Rows copied. Paste them into a spreadsheet." text={() => pasteRows([SUMMARY_HEADERS, ...rows.map(summaryCells)])}>Copy all rows</CopyButton>
            <Button type="button" variant="outline" className="min-h-tap font-label text-label-md" onClick={() => saveFile(`pesticide-summary-${month}.csv`, new Blob([withExcelMark(summaryCsv(rows))], { type: 'text/csv;charset=utf-8' }))}><Download className="mr-1 h-4 w-4" aria-hidden="true" />Download CSV</Button>
          </div>
          {/* A table from 768px. On a phone each product is a block, with its headings beside the values. */}
          <div className="overflow-hidden rounded-lg border border-border bg-surface">
            <table className="block w-full font-body text-body-sm tabular-nums md:table">
              <caption className="sr-only">Pesticide applied in {label}, by product</caption>
              <thead className="sr-only md:not-sr-only md:table-header-group">
                <tr className={tableHeadClass}>
                  {['Product', 'EPA Reg. No.', 'Total amount', 'Applications'].map(name => <th key={name} scope="col" className="px-md text-left font-medium">{name}</th>)}
                  <th scope="col" className="px-md"><span className="sr-only">Copy</span></th>
                </tr>
              </thead>
              <tbody className="block divide-y divide-border md:table-row-group">
                {rows.map(row => (
                  <tr key={`${row.product}|${row.registration}|${row.unit}`} className="block px-md py-sm hover:bg-primary/[0.04] md:table-row md:p-0">
                    <th scope="row" className="block break-words text-left font-label text-label-md font-semibold md:table-cell md:px-md md:py-sm">{row.product}</th>
                    <td className="block md:table-cell md:px-md"><span aria-hidden="true" className="text-muted-foreground md:hidden">EPA Reg. No. </span>{row.registration ? <span className="inline-flex items-center">{row.registration}<CopyNumber value={row.registration} name="registration number" /></span> : 'Not recorded'}</td>
                    <td className="block md:table-cell md:px-md"><span aria-hidden="true" className="text-muted-foreground md:hidden">Total </span><span className="font-semibold">{total(row)}</span>{missing(row) && <span className="block text-muted-foreground">{missing(row)}</span>}</td>
                    <td className="block md:table-cell md:px-md"><span aria-hidden="true" className="text-muted-foreground md:hidden">Applications </span>{row.applications}</td>
                    <td className="block md:table-cell md:px-sm md:text-right"><CopyButton className="-ml-4 min-h-tap md:ml-0" done="Row copied." aria-label={`Copy row: ${row.product}`} text={() => pasteRows([summaryCells(row)])}>Copy row</CopyButton></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="font-label text-label-sm tabular-nums text-muted-foreground">{counted}</p>
        </>
      )}
      <p className="font-body text-body-sm text-muted-foreground">Amounts are in the unit staff recorded. If the state wants a weight, convert briquets and tablets from the product label. Entries marked as mistakes, test and demo locations, and places outside San Francisco are left out.</p>
    </section>
  );
}
