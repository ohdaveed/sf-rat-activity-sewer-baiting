import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Skeleton } from '@project/components/ui/skeleton';
import { Loading } from '@project/components/ui/loading';
import { Button } from '@project/components/ui/button';
import { Card } from '@project/components/ui/card';
import { offersNewLocation, type LocationSummary } from '../lib/locations';
import { linkComplaintLocation, suggestComplaintLocations } from '../lib/locations.functions';
import type { ComplaintSummary } from '../lib/reports.types';
import { AddressLink } from './AddressLink';
import { LocationRadios } from './LocationChoice';

const REASONS = { different_address: 'Same Location ID, different address', block_lot: 'Same block/lot', address: 'Same address', nearby: 'Nearby' } as const;

/** Shows which location a complaint belongs to, or helps staff pick one, with the map under it. */
export function ComplaintLocationCard({ complaint, location, canEdit, map }: { complaint: ComplaintSummary; location: LocationSummary | null; canEdit: boolean; map: ReactNode }) {
  const queryClient = useQueryClient();
  const [choosing, setChoosing] = useState(false);
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const open = canEdit && (choosing || !location);
  const suggestions = useQuery({ queryKey: ['locations', 'suggest', complaint.id], queryFn: () => suggestComplaintLocations({ data: { complaintId: complaint.id } }), enabled: open });
  const save = async () => {
    setSaving(true);
    try {
      await linkComplaintLocation({ data: { complaintId: complaint.id, ...(value === 'new' ? {} : { locationRecordId: value }) } });
      await Promise.all(['complaints', 'locations', 'review'].map(name => queryClient.invalidateQueries({ queryKey: [name] })));
      setChoosing(false);
      setValue('');
      toast.success('Location saved.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the location.');
    } finally { setSaving(false); }
  };
  const options = [
    ...(suggestions.data ?? []).filter(item => item.id !== location?.id).map(item => ({ value: item.id, title: item.address || item.locationId, detail: `${item.locationId} · ${REASONS[item.reason]}` })),
    ...(offersNewLocation(complaint.address, location) ? [{ value: 'new', title: `New location: ${complaint.address}`, detail: complaint.locationId ? `Uses Location ID ${complaint.locationId} if it’s free` : 'The app gives it a Location ID' }] : []),
  ];

  return (
    <Card asChild className="p-4 sm:p-6">
      <section aria-labelledby="complaint-location">
        <h2 id="complaint-location" className="font-headline text-headline-sm">Location</h2>
      {location ? (
        <div className="mt-2">
          <AddressLink to="/locations/$id" recordId={location.id}>{location.address || 'No address'}</AddressLink>
          <p className="font-mono text-mono-sm tabular-nums text-muted-foreground">{location.locationId}</p>
        </div>
      ) : <p className="mt-1 text-sm text-muted-foreground">Needs a location. Link it so its history stays together.</p>}
      {location && canEdit && !choosing && offersNewLocation(complaint.address, location) && <p className="mt-2 text-sm">This complaint’s address is {complaint.address}. If that is a different address, change the location.</p>}
      {location && canEdit && !choosing && <Button variant="outline" className="mt-3 h-11" onClick={() => setChoosing(true)}>Change location</Button>}
      {open && (
        <div className="mt-3 space-y-3">
          {suggestions.isPending ? <Loading label="Loading suggestions"><Skeleton className="h-16" /></Loading>
            : suggestions.isError ? <Button variant="outline" className="h-11" onClick={() => void suggestions.refetch()}>Could not load suggestions. Try again</Button>
              : options.length ? <LocationRadios name="complaint-location" legend="Which location is this?" options={options} value={value} onChange={setValue} />
                : <p className="text-sm text-muted-foreground">{location ? 'No other location matches or is nearby.' : 'Add an address to this complaint first.'}</p>}
          <div className="flex gap-2">
            {options.length > 0 && <Button className="h-11" disabled={!value || saving} onClick={() => void save()}>{saving ? 'Saving…' : 'Save location'}</Button>}
            {location && <Button variant="ghost" className="h-11" onClick={() => { setChoosing(false); setValue(''); }}>Cancel</Button>}
          </div>
        </div>
      )}
      <div className="mt-4">{map}</div>
      </section>
    </Card>
  );
}
