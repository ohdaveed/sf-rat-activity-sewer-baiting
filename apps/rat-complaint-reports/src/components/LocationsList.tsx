import { useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Label } from '@project/components/ui/label';
import { cn } from '@project/components/lib/utils';
import { formatDay } from '../lib/dates';
import { useHideDemo } from '../lib/hide-demo';
import { duplicateLocationIds, type LocationListItem } from '../lib/locations';
import { listLocations } from '../lib/locations.functions';
import { demoWord, filterCounts, filterLocations, locationIds, rowSummary, searchLocations, showingText, type KindFilter, type LocationFilters } from '../lib/locations-list';
import { useSearchText } from '../lib/use-search-text';
import { getMyAccess } from '../lib/reports.functions';
import { fieldInputClass } from './field-controls';
import { HideDemoSwitch } from './HideDemoSwitch';

const PAGE = 100;

type ListFilters = Pick<LocationFilters, 'kind' | 'toReview' | 'openComplaints'>;

// Small labels on a row. They share one shape: a pill with a border, a light fill and dark text that never wraps.
const tagClass = 'inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold leading-tight';
const toReviewClass = `${tagClass} border-primary/40 bg-secondary text-secondary-foreground`;
const demoClass = `${tagClass} border-dashed border-warning-foreground/60 bg-warning text-warning-foreground`;
const legacyClass = 'inline-flex items-center whitespace-nowrap rounded border bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground';

const pillClass = (on: boolean) => cn(
  'inline-flex min-h-11 items-center whitespace-nowrap rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
  on ? 'border-primary bg-secondary font-semibold text-secondary-foreground' : 'border-input bg-card text-foreground hover:bg-muted',
);

/** Every property and street spot, with the ones that have unsent activity first. */
export function LocationsList({ query, onQueryChange, filters, onFiltersChange }: {
  query: string;
  onQueryChange: (query: string | undefined) => void;
  filters: ListFilters;
  onFiltersChange: (filters: ListFilters) => void;
}) {
  const locations = useQuery({ queryKey: ['locations', 'list'], queryFn: () => listLocations() });
  const access = useQuery({ queryKey: ['supervisors', 'me'], queryFn: () => getMyAccess(), staleTime: 60_000 });
  // Only supervisors can merge locations.
  const duplicates = useMemo(() => (access.data?.isSupervisor ? duplicateLocationIds(locations.data ?? []) : []), [access.data, locations.data]);
  const [search, setSearch] = useSearchText(query, onQueryChange);
  const [shown, setShown] = useState(PAGE);
  const [hideDemo, setHideDemo] = useHideDemo();

  const all = locations.data ?? [];
  const demoCount = useMemo(() => all.filter(location => demoWord(location)).length, [all]);
  const hiding = hideDemo && demoCount > 0;
  // The buttons count what the search found, so a count never promises rows the search has already ruled out.
  const searched = useMemo(() => searchLocations(all, { search, hideDemo: hiding }), [all, search, hiding]);
  const counts = useMemo(() => filterCounts(searched), [searched]);
  const found = useMemo(() => filterLocations(all, { ...filters, search, hideDemo: hiding }), [all, filters, search, hiding]);
  const filtering = Boolean(search.trim() || filters.kind || filters.toReview || filters.openComplaints);
  const change = (next: Partial<ListFilters>) => { onFiltersChange({ ...filters, ...next }); setShown(PAGE); };
  const kinds: Array<{ id: KindFilter | undefined; label: string; count: number }> = [
    { id: undefined, label: 'All', count: counts.all },
    { id: 'property', label: 'Property', count: counts.property },
    { id: 'street', label: 'Street spot', count: counts.street },
  ];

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
      <Input id="location-search" type="search" className={fieldInputClass} maxLength={100} placeholder="Location ID, address or block/lot" value={search} onChange={event => { setSearch(event.target.value); setShown(PAGE); }} />

      {locations.data && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Type of location" className="flex flex-wrap gap-2">
            {kinds.map(kind => (
              <button key={kind.label} type="button" aria-pressed={filters.kind === kind.id} className={pillClass(filters.kind === kind.id)} onClick={() => change({ kind: kind.id })}>
                {kind.label} <span className="ml-1.5 font-normal text-muted-foreground">{kind.count}</span>
              </button>
            ))}
          </div>
          <div role="group" aria-label="Show only" className="flex flex-wrap gap-2">
            <button type="button" aria-pressed={Boolean(filters.toReview)} className={pillClass(Boolean(filters.toReview))} onClick={() => change({ toReview: !filters.toReview })}>
              To review <span className="ml-1.5 font-normal text-muted-foreground">{counts.toReview}</span>
            </button>
            <button type="button" aria-pressed={Boolean(filters.openComplaints)} className={pillClass(Boolean(filters.openComplaints))} onClick={() => change({ openComplaints: !filters.openComplaints })}>
              Open complaints <span className="ml-1.5 font-normal text-muted-foreground">{counts.openComplaints}</span>
            </button>
          </div>
        </div>
      )}
      {demoCount > 0 && <HideDemoSwitch className="mt-1" checked={hideDemo} onChange={next => { setHideDemo(next); setShown(PAGE); }} count={demoCount} />}

      <div className="mt-3">
        {locations.isPending ? <div className="h-48 animate-pulse rounded-lg bg-muted" aria-label="Loading locations" />
          : locations.isError ? (
            <div className="rounded-lg border bg-card p-6 text-center">
              <p className="font-semibold">Could not load the locations.</p>
              <Button variant="outline" className="mt-4 h-11" onClick={() => void locations.refetch()}>Try again</Button>
            </div>
          ) : (
            <>
              <p role="status" className="mb-2 text-sm text-muted-foreground">{showingText(Math.min(shown, found.length), found.length)}</p>
              {found.length === 0 ? (
                <div className="rounded-lg border border-dashed bg-card p-8 text-center text-sm text-muted-foreground">
                  <p>{filtering ? 'No location matches. Try fewer words or filters.' : hiding ? 'Every location here is a demo or test record.' : 'No locations yet.'}</p>
                  {filtering && <Button variant="outline" className="mt-4 h-11" onClick={() => { setSearch(''); change({ kind: undefined, toReview: false, openComplaints: false }); }}>Clear search and filters</Button>}
                </div>
              ) : (
                <>
                  <ul className="divide-y rounded-lg border bg-card">
                    {found.slice(0, shown).map(location => <LocationRow key={location.id} location={location} />)}
                  </ul>
                  {found.length > shown && <Button variant="outline" className="mt-3 h-11 w-full" onClick={() => setShown(shown + PAGE)}>Show more ({found.length - shown} left)</Button>}
                </>
              )}
            </>
          )}
      </div>
    </div>
  );
}

function LocationRow({ location }: { location: LocationListItem }) {
  const { appId, legacyId } = locationIds(location);
  const demo = demoWord(location);
  return (
    <li>
      <Link to="/locations/$id" params={{ id: location.id }} className="flex min-h-14 items-center gap-3 px-4 py-3 text-sm hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="min-w-0 break-words font-semibold">{location.address || 'No address'}</span>
            {demo && <span className={demoClass}>{demo}</span>}
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-muted-foreground">
            {appId && <span className="font-mono font-medium text-foreground">{appId}</span>}
            {legacyId && <span className={legacyClass}>Legacy ID {legacyId}</span>}
            {!appId && !legacyId && <span>No ID</span>}
            <span aria-hidden="true">·</span>
            <span>{location.kind}</span>
          </span>
          <span className="mt-0.5 block text-xs text-muted-foreground">{rowSummary(location, location.lastInspected ? formatDay(location.lastInspected) : '')}</span>
        </span>
        {location.unsent > 0 && <span className={toReviewClass}>{location.unsent} to review</span>}
        <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      </Link>
    </li>
  );
}
