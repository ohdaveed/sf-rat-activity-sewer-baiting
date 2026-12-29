import { useState } from 'react';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { ChevronDown, Download, ExternalLink } from 'lucide-react';
import { tableHeadClass } from '@project/components/lib/choice-styles';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { formatDay } from '../lib/dates';
import { downloadCsv } from '../lib/download-csv';
import { REPEAT_COLUMNS, type RepeatBasin } from '../lib/repeat-basins';
import { isDemoText } from '../lib/review-board';
import { listRepeatBasins } from '../lib/treatment-failures.functions';
import { RichTooltip } from './RichTooltip';

/** Catch basins that keep having larvae or pupae. */
export const repeatBasinsQuery = queryOptions({ queryKey: ['review', 'repeat-basins'], queryFn: () => listRepeatBasins(), staleTime: 30_000 });

export const visibleBasins = (basins: readonly RepeatBasin[], hideDemo: boolean) => basins.filter(basin => !hideDemo || !isDemoText(basin.sightings[0].location));

export function RepeatBasins({ hideDemo = false }: { hideDemo?: boolean }) {
  const basins = useQuery(repeatBasinsQuery);
  if (basins.isError) {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-md rounded-lg border bg-surface p-lg font-body text-body-sm">
        Could not load repeat catch basins.
        <Button type="button" variant="outline" className="min-h-tap font-label text-label-md" onClick={() => void basins.refetch()}>Try again</Button>
      </div>
    );
  }
  if (basins.isPending) return <div className="animate-pulse space-y-3" aria-label="Loading repeat catch basins"><div className="h-5 w-80 max-w-full rounded bg-muted" /><div className="h-40 rounded-lg bg-muted" /></div>;
  const data = visibleBasins(basins.data, hideDemo);
  return (
    <div>
      <h2 className="sr-only font-headline text-headline-sm">Repeat catch basins</h2>
      <div className="mb-md flex flex-wrap items-center justify-between gap-sm">
        <p className="font-body text-body-sm text-muted-foreground">Larvae or pupae in the same catch basin on 2 or more days in the last 12 months.</p>
        {data.length > 0 && <Button type="button" variant="outline" className="min-h-tap font-label text-label-md" onClick={() => downloadCsv('repeat-catch-basins', REPEAT_COLUMNS, data)}><Download className="mr-2 h-4 w-4" aria-hidden="true" />Download spreadsheet</Button>}
      </div>
      {data.length === 0 ? (
        <p className="rounded-lg border border-dashed bg-surface p-2xl text-center font-body text-body-sm text-muted-foreground">No catch basin has had larvae or pupae twice in the last 12 months.</p>
      ) : (
        <div className="overflow-hidden rounded-lg border bg-surface">
          <table className="block w-full text-left font-body text-body-sm lg:table">
            <caption className="sr-only">Repeat catch basins, worst first</caption>
            <thead className="hidden lg:table-header-group">
              <tr className={tableHeadClass}>
                {['Location', 'Times', 'Last found', 'Found', 'Reports to Pestec'].map(heading => <th key={heading} scope="col" className="px-3 py-2 font-medium">{heading}</th>)}
                <th scope="col" className="px-3 py-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="block divide-y lg:table-row-group">{data.map(basin => <BasinRow key={basin.key} basin={basin} />)}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const foundText = (stages: string[]) => stages.join(', ') || 'Larvae';
const toldText = (status: string) => (status === 'Waiting' ? 'Pestec not told yet' : status === 'Sent' ? 'Pestec told' : status);

function BasinRow({ basin }: { basin: RepeatBasin }) {
  const [open, setOpen] = useState(false);
  const [latest] = basin.sightings;
  const waiting = basin.sightings.filter(item => item.status === 'Waiting').length;
  const datesId = `basin-dates-${latest.activityId}`;
  const cell = 'min-w-0 lg:table-cell lg:px-3 lg:py-2 lg:align-top';
  const wideOnly = 'hidden lg:table-cell lg:px-3 lg:py-2 lg:align-top';
  const told = waiting ? `${waiting} not sent yet` : 'All sent';
  return (
    <>
      <tr className="grid grid-cols-1 gap-y-1.5 p-md lg:table-row">
        <th scope="row" className={`${cell} text-left font-normal`}>
          <span className="block break-words font-label text-label-md font-semibold">{latest.location}</span>
          <span className="block break-words font-body text-body-sm text-muted-foreground lg:text-label-sm">{[basin.place, latest.crossStreet && `Near ${latest.crossStreet}`, latest.zipCode].filter(Boolean).join(' · ')}</span>
          <span className="mt-xs block break-words font-body text-body-sm tabular-nums lg:hidden">{[`Last found ${formatDay(latest.dateObserved)}`, foundText(latest.lifeStages), told].join(' · ')}</span>
          {!basin.confirmed && <span className="mt-xs block font-body text-body-sm">A corner or map pin is missing, or the corner isn’t clear, so check whether these are the same catch basin.</span>}
        </th>
        <td className={cell}>
          <span className="inline-flex items-center gap-1.5">
            <Badge tone={basin.confirmed ? 'danger' : 'caution'} className="tabular-nums">{basin.confirmed ? `${basin.times} times` : `Possible repeat, ${basin.times} times`}</Badge>
            <RichTooltip title="Confirmed vs possible" description="Confirmed means 2+ days in 12 months at the same pinned corner. Possible means a corner or pin is missing, so verify manually." label="About repeat catch basins" />
          </span>
        </td>
        <td className={`${wideOnly} whitespace-nowrap tabular-nums`}>{formatDay(latest.dateObserved) || '-'}</td>
        <td className={wideOnly}>{foundText(latest.lifeStages)}</td>
        <td className={`${wideOnly} whitespace-nowrap tabular-nums`}>{told}</td>
        <td className={`${cell} lg:w-px lg:whitespace-nowrap`}>
          <div className="flex flex-wrap items-center gap-sm lg:flex-nowrap lg:justify-end">
            <Button type="button" variant="outline" className="min-h-tap font-label text-label-md" aria-expanded={open} aria-controls={open ? datesId : undefined} aria-label={`Dates for ${latest.location}`} onClick={() => setOpen(current => !current)}>
              Dates<ChevronDown className={`ml-1 h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
            </Button>
            {latest.latitude !== null && latest.longitude !== null && (
              <a href={`https://www.google.com/maps/search/?api=1&query=${latest.latitude},${latest.longitude}`} target="_blank" rel="noopener noreferrer" aria-label={`Map for ${latest.location}`} className="inline-flex min-h-tap items-center gap-1 px-sm font-label text-label-md text-link underline underline-offset-4">Map<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /></a>
            )}
          </div>
        </td>
      </tr>
      {open && (
        <tr id={datesId} className="block border-t-0 lg:table-row">
          <td colSpan={6} className="block px-md pb-md lg:table-cell">
            <ul className="divide-y rounded-lg bg-muted px-md">
              {basin.sightings.map(item => (
                <li key={item.activityId} className="break-words py-sm font-body text-body-sm">
                  <span className="font-medium tabular-nums">{formatDay(item.dateObserved)}</span>
                  <span className="text-muted-foreground"> · {[foundText(item.lifeStages), item.level, item.pesticide ? `We applied ${item.pesticide}` : 'No pesticide applied', toldText(item.status)].filter(Boolean).join(' · ')}</span>
                </li>
              ))}
            </ul>
          </td>
        </tr>
      )}
    </>
  );
}
