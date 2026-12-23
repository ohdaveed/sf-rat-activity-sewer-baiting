import { queryOptions, useQuery } from '@tanstack/react-query';
import { Download, ExternalLink } from 'lucide-react';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { formatDay } from '../lib/dates';
import { downloadCsv } from '../lib/download-csv';
import { REPEAT_COLUMNS, type RepeatBasin } from '../lib/repeat-basins';
import { listRepeatBasins } from '../lib/treatment-failures.functions';

/** Catch basins that keep having larvae or pupae. Hidden when there are none. */
export const repeatBasinsQuery = queryOptions({ queryKey: ['review', 'repeat-basins'], queryFn: () => listRepeatBasins() });

export function RepeatBasins() {
  const basins = useQuery(repeatBasinsQuery);
  if (basins.isError) {
    return (
      <div role="alert" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4 text-sm">
        Could not load repeat catch basins.
        <Button type="button" variant="outline" className="h-11" onClick={() => void basins.refetch()}>Try again</Button>
      </div>
    );
  }
  if (!basins.data?.length) return null;
  const { data } = basins;
  return (
    <section className="mb-6" aria-labelledby="repeat-basins">
      <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="repeat-basins" className="scroll-mt-2 sm:scroll-mt-12 text-base font-semibold">Repeat catch basins ({data.length})</h2>
          <p className="text-sm text-muted-foreground">Larvae or pupae in the same catch basin on 2 or more days in the last 12 months.</p>
        </div>
        <Button type="button" variant="outline" className="h-11" onClick={() => downloadCsv('repeat-catch-basins', REPEAT_COLUMNS, data)}><Download className="mr-2 h-4 w-4" aria-hidden="true" />Download spreadsheet</Button>
      </div>
      <ul className="space-y-2">{data.map(basin => <BasinCard key={basin.key} basin={basin} />)}</ul>
    </section>
  );
}

function BasinCard({ basin }: { basin: RepeatBasin }) {
  const [latest] = basin.sightings;
  return (
    <li className="rounded-lg border bg-card p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 break-words font-semibold">{latest.location}</h3>
        <Badge variant={basin.confirmed ? 'destructive' : 'outline'}>{basin.confirmed ? `${basin.times} times` : `Possible repeat, ${basin.times} times`}</Badge>
      </div>
      <p className="mt-1 break-words text-muted-foreground">{[basin.place, latest.crossStreet && `Near ${latest.crossStreet}`, latest.zipCode].filter(Boolean).join(' · ')}</p>
      {!basin.confirmed && <p className="mt-1">A corner is missing, so check whether these are the same catch basin.</p>}
      <ul className="mt-2 divide-y border-t">
        {basin.sightings.map(item => (
          <li key={item.activityId} className="break-words py-2">
            <span className="font-medium">{formatDay(item.dateObserved)}</span>
            <span className="block text-muted-foreground">{[item.lifeStages.join(', ') || 'Larvae', item.level, item.pesticide ? `We applied ${item.pesticide}` : 'No pesticide applied', item.status === 'Waiting' ? 'Pestec not told yet' : `${item.noticeNumber}, ${item.status.toLowerCase()}`].filter(Boolean).join(' · ')}</span>
          </li>
        ))}
      </ul>
      {latest.latitude !== null && latest.longitude !== null && <a href={`https://www.google.com/maps/search/?api=1&query=${latest.latitude},${latest.longitude}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 text-link underline underline-offset-4">Map<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /></a>}
    </li>
  );
}
