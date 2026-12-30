import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { toast } from 'sonner';
import { Skeleton } from '@project/components/ui/skeleton';
import { Loading } from '@project/components/ui/loading';
import { EmptyState } from '@project/components/ui/empty-state';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { cn } from '@project/components/lib/utils';
import { type ReviewSpot } from '../lib/activity-groups';
import { AddressLink, addressLinkClass, TAP_AREA } from './AddressLink';
import { PinSummary } from './PinSummary';
import { formatDay } from '../lib/dates';
import type { LocationSummary, NearbyLocation } from '../lib/locations';
import { assignActivityLocation } from '../lib/locations.functions';
import { closestMatchFirst, quickMatch } from '../lib/review-board';
import { levelTone } from '../lib/status';
import { AssignLocation, locationChoicesQuery, nearbyDetail } from './LocationChoice';
import { LoggedActivityEdits } from './LoggedActivityDialog';

/** Activity the app couldn't file under a location. The closest matches come first, each with one tap to accept it. */
export function NeedsLocation({ spots, focusId }: { spots: ReviewSpot[]; focusId?: string }) {
  const choices = useQuery(locationChoicesQuery);
  if (!spots.length) return <EmptyState>Every pin has a location.</EmptyState>;
  // Sorting needs the locations, so wait for them and don't let the rows jump around.
  if (choices.isPending) return <Loading label="Loading locations" className="space-y-sm"><Skeleton className="h-20" /><Skeleton className="h-20" /></Loading>;
  const matches = new Map(spots.map(spot => [spot.id, quickMatch(spot, choices.data ?? [])]));
  // The pin the supervisor came for goes first.
  const ordered = closestMatchFirst(spots, spot => (spot.id === focusId ? -1 : matches.get(spot.id)?.feet ?? null));
  const matched = [...matches.values()].filter(Boolean).length;
  return (
    <div>
      <h2 className="sr-only font-headline text-headline-sm">Needs a location</h2>
      <p className="mb-md font-body text-body-sm text-muted-foreground">
        The app couldn’t match this activity to a location. Choose where it belongs before a request can be prepared.
        {matched > 0 && ' Pins with a location close by are first.'}
      </p>
      {/* Cards in a row are the same height, until one opens its list of locations. */}
      <ul className="card-grid has-[[data-choosing]]:items-start">
        {ordered.map(spot => <PinRow key={spot.id} spot={spot} match={matches.get(spot.id) ?? null} startOpen={spot.id === focusId} />)}
      </ul>
    </div>
  );
}

/** A pin has no location to open yet, so its address opens the complaint it was logged for, or else what is recorded around it. */
function PinAddress({ spot }: { spot: ReviewSpot }) {
  const words = spot.location || 'No address';
  if (!spot.complaintIds.length && spot.latitude !== null && spot.longitude !== null) {
    return <Link to="/map/history" search={{ lat: spot.latitude, lng: spot.longitude }} className={cn(addressLinkClass(), TAP_AREA)}>{words}</Link>;
  }
  return <AddressLink to="/complaints/$id" recordId={spot.complaintIds[0]}>{words}</AddressLink>;
}

function PinRow({ spot, match, startOpen }: { spot: ReviewSpot; match: NearbyLocation<LocationSummary> | null; startOpen: boolean }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(startOpen);
  const panelId = `assign-${spot.id}`;
  // The address is what people know. A location without one goes by its ID.
  const place = match && (match.address || match.locationId);
  const accept = useMutation({
    mutationFn: () => assignActivityLocation({ data: { activityIds: [spot.id], locationRecordId: match!.id } }),
    onSuccess: async () => {
      toast.success(`Filed under ${place}.`);
      await Promise.all(['review', 'locations', 'activityMap', 'complaints'].map(name => queryClient.invalidateQueries({ queryKey: [name] })));
    },
    onError: error => toast.error(error instanceof Error ? error.message : 'Could not save the location.'),
  });
  return (
    // Built like the cards under Ready to review, so the two tabs read the same way.
    <li data-choosing={open || undefined} className="flex min-w-0 flex-col rounded-lg bg-surface">
      <div className="flex items-start gap-md p-lg">
        <div className="min-w-0 flex-1">
          <h3><PinAddress spot={spot} /></h3>
          <p className="mt-0.5 break-words font-body text-body-sm text-muted-foreground">Logged by {spot.technicianName || 'someone not recorded'}</p>
        </div>
        {spot.activityLevel && <Badge tone={levelTone(spot.activityLevel)}>{spot.activityLevel}</Badge>}
      </div>
      <div className="mx-lg mb-lg flex-1 rounded bg-surface-container-low px-md py-sm font-body text-body-sm tabular-nums">
        <h4 className="mb-xs font-label text-label-md font-semibold">Visited {formatDay(spot.dateObserved.slice(0, 10)) || 'on an unknown date'}</h4>
        {/* Only supervisors open Review. */}
        <LoggedActivityEdits spot={spot} user={{ id: '', isSupervisor: true }}>
          <PinSummary spot={spot} />
        </LoggedActivityEdits>
        {match && <p className="mt-xs break-words">Closest location: <Link to="/locations/$id" params={{ id: match.id }} className="font-medium text-link underline underline-offset-2">{place}</Link> · {nearbyDetail(match)}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-sm px-lg pb-lg">
        {match && <Button type="button" className="h-auto min-h-tap whitespace-normal font-label text-label-md" disabled={accept.isPending} aria-label={`File under ${place}: ${spot.location}`} onClick={() => accept.mutate()}>{accept.isPending ? 'Saving…' : `File under ${place}`}</Button>}
        <Button type="button" variant="outline" className="min-h-tap font-label text-label-md" aria-expanded={open} aria-controls={open ? panelId : undefined} aria-label={`${match ? 'Choose another location' : 'Choose a location'} for ${spot.location}`} onClick={() => setOpen(current => !current)}>
          {match ? 'Choose another' : 'Choose a location'}<ChevronDown className={`ml-1 h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </Button>
      </div>
      {open && <div id={panelId} className="border-t p-lg"><AssignLocation spot={spot} /></div>}
    </li>
  );
}
