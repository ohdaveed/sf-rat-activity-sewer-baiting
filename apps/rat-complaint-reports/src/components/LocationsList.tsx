import { useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Label } from '@project/components/ui/label';
import { formatDay } from '../lib/dates';
import { duplicateLocationIds } from '../lib/locations';
import { listLocations } from '../lib/locations.functions';
import { useSearchText } from '../lib/use-search-text';
import { getMyAccess } from '../lib/reports.functions';
import { fieldInputClass } from './field-controls';

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
const PAGE = 100;

/** Every property and street spot, with the ones that have unsent activity first. */
export function LocationsList({ query, onQueryChange }: { query: string; onQueryChange: (query: string | undefined) => void }) {
  const locations = useQuery({ queryKey: ['locations', 'list'], queryFn: () => listLocations() });
  const access = useQuery({ queryKey: ['supervisors', 'me'], queryFn: () => getMyAccess(), staleTime: 60_000 });
  // Only supervisors can merge locations.
  const duplicates = useMemo(() => (access.data?.isSupervisor ? duplicateLocationIds(locations.data ?? []) : []), [access.data, locations.data]);
  const [search, setSearch] = useSearchText(query, onQueryChange);
  const [shown, setShown] = useState(PAGE);
  const found = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    return (locations.data ?? []).filter(location => {
      const text = [location.locationId, location.address, location.crossStreet, location.zipCode, location.blockLot].join(' ').toLowerCase();
      return words.every(word => text.includes(word));
    });
  }, [locations.data, search]);

  return (
    <div className="mx-auto w-full max-w-3xl">
      <header className="mb-4">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Locations</h1>
        <p className="mt-1 text-sm text-muted-foreground">Properties and street spots, with their complaints, visits and baiting requests. New ones are added when activity is logged.</p>
      </header>
      {duplicates.length > 0 && (
        <div role="status" className="mb-4 rounded-lg bg-warning p-4 text-sm text-warning-foreground">
          <p className="font-semibold">Some locations share a Location ID</p>
          <p className="mt-1">Open the one you don’t want to keep and merge it into the other.</p>
          <ul className="mt-2">
            {duplicates.map(group => (
              <li key={group.locationId} className="flex flex-wrap items-center gap-x-4">
                <span className="font-medium">{group.locationId}</span>
                {group.locations.map(location => (
                  <Link key={location.id} to="/locations/$id" params={{ id: location.id }} className="inline-flex min-h-11 items-center underline underline-offset-2">{location.address || 'No address'}</Link>
                ))}
              </li>
            ))}
          </ul>
        </div>
      )}
      <Label htmlFor="location-search" className="mb-1.5 block text-sm font-semibold">Search</Label>
      <Input id="location-search" type="search" className={`${fieldInputClass} mb-4`} maxLength={100} placeholder="Location ID, address or block/lot" value={search} onChange={event => { setSearch(event.target.value); setShown(PAGE); }} />

      {locations.isPending ? <div className="h-48 animate-pulse rounded-lg bg-muted" aria-label="Loading locations" />
        : locations.isError ? (
          <div className="rounded-lg border bg-card p-6 text-center">
            <p className="font-semibold">Could not load the locations.</p>
            <Button variant="outline" className="mt-4 h-11" onClick={() => void locations.refetch()}>Try again</Button>
          </div>
        ) : found.length === 0 ? (
          <p className="rounded-lg border border-dashed bg-card p-8 text-center text-sm text-muted-foreground">{search ? 'No location matches that search.' : 'No locations yet.'}</p>
        ) : (
          <>
            <ul className="divide-y rounded-lg border bg-card">
              {found.slice(0, shown).map(location => (
                <li key={location.id}>
                  <Link to="/locations/$id" params={{ id: location.id }} className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <span className="min-w-0">
                      <span className="block break-words font-semibold">{location.address || 'No address'}</span>
                      <span className="block text-muted-foreground">{location.locationId} · {location.kind}</span>
                      <span className="block text-xs text-muted-foreground">
                        {[plural(location.complaints, 'complaint'), plural(location.inspections, 'visit'), location.lastInspected ? `last visited ${formatDay(location.lastInspected)}` : ''].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    {location.unsent > 0 && <Badge className="shrink-0 border-transparent bg-warning text-warning-foreground shadow-none">{location.unsent} to review</Badge>}
                  </Link>
                </li>
              ))}
            </ul>
            {found.length > shown && <Button variant="outline" className="mt-3 h-11 w-full" onClick={() => setShown(shown + PAGE)}>Show more ({found.length - shown} left)</Button>}
          </>
        )}
    </div>
  );
}
