import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Banner } from '@project/components/ui/banner';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { Card } from '@project/components/ui/card';
import { Checkbox } from '@project/components/ui/checkbox';
import { AddressLink } from './AddressLink';
import type { BaitingRequestDetail } from '../lib/baiting.types';
import { formatDay } from '../lib/dates';
import { canCoverTogether, type SupportRef } from '../lib/source-request';
import { setActivityCovered } from '../lib/source-request.functions';
import { levelTone } from '../lib/status';

type Supporting = BaitingRequestDetail['supporting'][number];
const activities = (count: number) => `${count} ${count === 1 ? 'activity' : 'activities'}`;

export function RequestLink({ request }: { request: SupportRef }) {
  return <Link to="/baiting-requests/$id" params={{ id: request.id }} className="font-medium text-link underline underline-offset-2">{request.requestNumber || 'a request'}</Link>;
}

/** The activity nearby that backs a request. A supervisor can take it off Review once the request deals with it. */
export function RequestSupport({ detail }: { detail: BaitingRequestDetail }) {
  const queryClient = useQueryClient();
  const waiting = detail.supporting.filter(item => item.waiting);
  const coverable = detail.supporting.filter(item => item.coverable);
  const together = canCoverTogether(coverable.map(item => ({ id: item.id, treatmentPoint: item.treat })));
  const treated = detail.pestecStatus === 'Treated';
  const [picked, setPicked] = useState<string[]>(() => (treated ? canCoverTogether(waiting.map(item => ({ id: item.id, treatmentPoint: item.treat }))) : []));
  const [saving, setSaving] = useState(false);
  const chosen = picked.filter(id => together.includes(id));

  const save = async (activityIds: string[], covered: boolean) => {
    setSaving(true);
    try {
      await setActivityCovered({ data: { requestId: detail.id, activityIds, covered } });
      setPicked(current => current.filter(id => !activityIds.includes(id)));
      toast.success(covered ? `${activities(activityIds.length)} marked as covered.` : 'Back in Review.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save that change. Try again.');
    } finally {
      await Promise.all(['baiting', 'review', 'locations', 'activityMap', 'complaints'].map(name => queryClient.invalidateQueries({ queryKey: [name] })));
      setSaving(false);
    }
  };

  const describe = (item: Supporting) => (
    <span className="min-w-0 flex-1 font-body text-body-sm">
      <AddressLink to="/locations/$id" recordId={item.locationRecordId}>{item.address || 'No address'}</AddressLink>
      <span className="block text-muted-foreground">{[item.activity, formatDay(item.date)].filter(Boolean).join(' · ')}</span>
      {item.coveredBy && <span className="mt-0.5 block">Covered by {item.coveredBy.id === detail.id ? 'this request' : <RequestLink request={item.coveredBy} />}</span>}
    </span>
  );
  const level = (item: Supporting) => item.severity && <Badge tone={levelTone(item.severity)} className="shrink-0">{item.severity}</Badge>;
  const burrows = detail.canCover ? coverable.filter(item => !together.includes(item.id)) : [];
  const rest = detail.supporting.filter(item => !burrows.includes(item));

  return (
    <Card asChild className="p-4 sm:p-6">
    <section aria-labelledby="supporting-activity">
      <h2 id="supporting-activity" className="font-headline text-headline-sm">Supporting activity ({detail.supporting.length})</h2>
      <p className="mt-1 text-sm text-muted-foreground">{detail.supportSummary}. Pestec sees only this line, not the list.</p>
      {detail.canCover && waiting.length > 0 && (
        treated
          ? <Banner announce="off" className="mt-3 p-md">Pestec treated this location. {activities(waiting.length)} still in Review. Mark {waiting.length === 1 ? 'it' : 'them'} as covered?</Banner>
          : <p className="mt-3 text-sm">{activities(waiting.length)} still in Review. Mark activity as covered if this request deals with it.</p>
      )}
      <ul className="mt-3 divide-y rounded-lg border">
        {rest.map(item => (
          <li key={item.id}>
            {detail.canCover && together.includes(item.id) ? (
              <label className="flex min-h-[72px] cursor-pointer items-start gap-3 p-3 transition-colors hover:bg-primary/[0.08] active:bg-primary/10">
                <Checkbox className="mt-[3px]" checked={chosen.includes(item.id)} disabled={saving} onCheckedChange={next => setPicked(current => (next === true ? [...current, item.id] : current.filter(id => id !== item.id)))} />
                {describe(item)}{level(item)}
              </label>
            ) : (
              <div className="flex min-h-[72px] flex-wrap items-start gap-3 p-3">
                {describe(item)}{level(item)}
                {detail.canCover && item.coveredBy?.id === detail.id && <Button type="button" variant="outline" className="h-11 w-full sm:w-auto" disabled={saving} onClick={() => void save([item.id], false)}>Put back in Review</Button>}
              </div>
            )}
          </li>
        ))}
      </ul>
      {detail.canCover && together.length > 0 && (
        <Button type="button" className="mt-3 h-11 w-full sm:w-auto" disabled={saving || chosen.length === 0} onClick={() => void save(chosen, true)}>Mark as covered ({chosen.length})</Button>
      )}
      {burrows.length > 0 && (
        <div className="mt-5">
          <h3 className="font-label text-label-lg font-semibold">Tree well burrows</h3>
          <p className="mb-2 text-xs text-muted-foreground">Baiting a sewer doesn’t treat a burrow. Mark one as covered only if Pestec is treating it too.</p>
          <ul className="divide-y rounded-lg border">
            {burrows.map(item => (
              <li key={item.id} className="flex min-h-[72px] flex-wrap items-start gap-3 p-3">
                {describe(item)}{level(item)}
                <Button type="button" variant="outline" className="h-11 w-full sm:w-auto" disabled={saving} onClick={() => void save([item.id], true)}>Mark as covered</Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
    </Card>
  );
}
