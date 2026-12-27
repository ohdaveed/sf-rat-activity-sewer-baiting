import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@project/components/ui/button';
import { signLabels } from '../lib/sign-levels';
import type { ReviewSpot } from '../lib/activity-groups';
import { sfTimeOn } from '../lib/activity-row';
import { BackdatedPill } from './BackdatedPill';
import { formatDay } from '../lib/dates';
import type { LocationSummary, NearbyLocation } from '../lib/locations';
import { assignActivityLocation } from '../lib/locations.functions';
import { closestMatchFirst, quickMatch } from '../lib/review-board';
import { AssignLocation, locationChoicesQuery, nearbyOption } from './LocationChoice';
import { LoggedActivityEdits } from './LoggedActivityDialog';

const spotSigns = (spot: ReviewSpot) => [...spot.pests, ...signLabels(spot.signs, spot.signLevels)].join(', ') || 'No sign recorded';

/** Activity the app couldn't file under a location. The closest matches come first, each with one tap to accept it. */
export function NeedsLocation({ spots, focusId }: { spots: ReviewSpot[]; focusId?: string }) {
  const choices = useQuery(locationChoicesQuery);
  if (!spots.length) return <p className="rounded-lg border border-dashed bg-surface p-2xl text-center font-body text-body-sm text-muted-foreground">Every pin has a location.</p>;
  // Sorting needs the locations, so wait for them and don't let the rows jump around.
  if (choices.isPending) return <div className="animate-pulse space-y-2" aria-label="Loading locations"><div className="h-20 rounded-lg bg-muted" /><div className="h-20 rounded-lg bg-muted" /></div>;
  const matches = new Map(spots.map(spot => [spot.id, quickMatch(spot, choices.data ?? [])]));
  // The pin the supervisor came for goes first.
  const ordered = closestMatchFirst(spots, spot => (spot.id === focusId ? -1 : matches.get(spot.id)?.feet ?? null));
  const matched = [...matches.values()].filter(Boolean).length;
  return (
    <div>
      <h2 className="sr-only font-headline text-headline-sm">Needs a location</h2>
      <p className="mb-md font-body text-body-sm text-muted-foreground">
        The app couldn’t match this activity to a location. Choose where it belongs before it can be sent.
        {matched > 0 && ' Pins with a location close by are first.'}
      </p>
      <ul className="divide-y rounded-lg border bg-surface">
        {ordered.map(spot => <PinRow key={spot.id} spot={spot} match={matches.get(spot.id) ?? null} startOpen={spot.id === focusId} />)}
      </ul>
    </div>
  );
}

function PinRow({ spot, match, startOpen }: { spot: ReviewSpot; match: NearbyLocation<LocationSummary> | null; startOpen: boolean }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(startOpen);
  const panelId = `assign-${spot.id}`;
  const option = match && nearbyOption(match);
  const accept = useMutation({
    mutationFn: () => assignActivityLocation({ data: { activityIds: [spot.id], locationRecordId: match!.id } }),
    onSuccess: async () => {
      toast.success(`Filed under ${match!.locationId}.`);
      await Promise.all(['review', 'locations', 'activityMap', 'complaints'].map(name => queryClient.invalidateQueries({ queryKey: [name] })));
    },
    onError: error => toast.error(error instanceof Error ? error.message : 'Could not save the location.'),
  });
  return (
    <li className="p-md font-body text-body-sm sm:px-lg">
      <div className="flex flex-wrap items-center justify-between gap-x-lg gap-y-sm">
        <div className="min-w-0 flex-1 basis-64">
          <p className="break-words font-label text-label-md font-semibold">{spot.location}{spot.backdated && <>{' '}<BackdatedPill className="align-middle" /></>}</p>
          <p className="break-words font-body text-body-sm tabular-nums text-muted-foreground lg:text-label-sm">{[formatDay(spot.dateObserved), sfTimeOn(spot.dateObserved, spot.loggedAt), spotSigns(spot), spot.technicianName].filter(Boolean).join(' · ')}</p>
          {option && <p className="mt-xs break-words tabular-nums">Closest location: <span className="font-medium">{option.title}</span> · {option.detail}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-sm">
          {match && <Button type="button" className="min-h-tap rounded font-label text-label-md" disabled={accept.isPending} aria-label={`File under ${match.locationId}: ${spot.location}`} onClick={() => accept.mutate()}>{accept.isPending ? 'Saving…' : <span className="tabular-nums">File under <span className="font-mono text-mono-sm">{match.locationId}</span></span>}</Button>}
          <Button type="button" variant={match ? 'outline' : 'default'} className="min-h-tap rounded font-label text-label-md" aria-expanded={open} aria-controls={open ? panelId : undefined} aria-label={`${match ? 'Choose another location' : 'Choose a location'} for ${spot.location}`} onClick={() => setOpen(current => !current)}>
            {match ? 'Choose another' : 'Choose a location'}<ChevronDown className={`ml-1 h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
          </Button>
        </div>
      </div>
      {/* Only supervisors open Review. */}
      <LoggedActivityEdits spot={spot} user={{ id: '', isSupervisor: true }} />
      {open && <div id={panelId} className="mt-3 border-t pt-3"><AssignLocation spot={spot} /></div>}
    </li>
  );
}
