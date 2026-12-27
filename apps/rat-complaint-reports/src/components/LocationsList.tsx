import { useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Search } from 'lucide-react';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Label } from '@project/components/ui/label';
import { cn } from '@project/components/lib/utils';
import { formatDay } from '../lib/dates';
import { duplicateLocationIds, kindLabel, LOCATION_KIND_LABELS, type LocationListItem } from '../lib/locations';
import { listLocations } from '../lib/locations.functions';
import { demoWord, filterCounts, filterLocations, locationIds, rowSummary, searchLocations, showingText, type KindFilter, type LocationFilters } from '../lib/locations-list';
import { useSearchText } from '../lib/use-search-text';
import { getMyAccess } from '../lib/reports.functions';
import { fieldInputClass } from './field-controls';
import { HideDemoSwitch, useHideDemo } from './HideDemoSwitch';

const PAGE = 100;

type ListFilters = Pick<LocationFilters, 'kind' | 'toReview' | 'openComplaints'>;

// A count of what is waiting is text, not a pill: bold enough to find, in the row's own line on a phone.
const toReviewClass = 'font-semibold text-foreground';

const pillClass = (on: boolean) => cn(
  'inline-flex min-h-tap items-center whitespace-nowrap rounded-full border px-lg font-label text-label-md tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
  on ? 'border-primary bg-secondary font-semibold text-secondary-foreground' : 'border-input bg-surface text-foreground hover:bg-muted',
);

/** Every property and public street location, with the ones that have unsent activity first. */
export function LocationsList({ query, onQueryChange, filters, onFiltersChange }: {
  query: string;
  onQueryChange: (query: string | undefined) => void;
  filters: ListFilters;
  onFiltersChange: (filters: ListFilters) => void;
}) {
  const locations = useQuery({ queryKey: ['locations', 'list'], queryFn: () => listLocations(), staleTime: 30_000 });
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
    { id: 'property', label: LOCATION_KIND_LABELS.Property, count: counts.property },
    { id: 'street', label: LOCATION_KIND_LABELS['Street spot'], count: counts.street },
  ];

  return (
    <div className="mx-auto w-full max-w-[920px]">
      <header className="mb-lg">
        <h1 className="font-headline text-headline-md tracking-tight sm:text-headline-lg">Locations</h1>
        <p className="mt-xs font-body text-body-sm text-muted-foreground">Properties and public street locations, with their complaints, visits and baiting requests. New ones are added when activity is logged.</p>
      </header>
      {duplicates.length > 0 && (
        <div role="status" className="mb-lg rounded-lg bg-warning p-lg font-body text-body-sm text-warning-foreground">
          <p className="font-semibold">Some locations share a Location ID</p>
          <p className="mt-xs">Open the one you don’t want to keep and merge it into the other.</p>
          <ul className="mt-sm">
            {duplicates.map(group => (
              <li key={group.locationId} className="flex flex-wrap items-center gap-x-lg">
                <span className="font-mono text-mono-sm font-medium tabular-nums">{group.locationId}</span>
                {group.locations.map(location => (
                  <Link key={location.id} to="/locations/$id" params={{ id: location.id }} className="inline-flex min-h-tap items-center underline underline-offset-2">{location.address || 'No address'}</Link>
                ))}
              </li>
            ))}
          </ul>
        </div>
      )}
      <Label htmlFor="location-search" className="mb-1.5 block font-label text-label-md font-semibold">Search</Label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input id="location-search" type="search" className={cn(fieldInputClass, 'rounded pl-9')} maxLength={100} placeholder="Location ID, address or block/lot" value={search} onChange={event => { setSearch(event.target.value); setShown(PAGE); }} />
      </div>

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
      <HideDemoSwitch className="mt-1" hide={hideDemo} count={demoCount} onChange={next => { setHideDemo(next); setShown(PAGE); }} />

      <div className="mt-md">
        {locations.isPending ? <div className="h-48 animate-pulse rounded-lg bg-muted" aria-label="Loading locations" />
          : locations.isError ? (
            <div className="rounded-lg border bg-surface p-xl text-center">
              <p className="font-label text-label-lg font-semibold">Could not load the locations.</p>
              <Button variant="outline" className="mt-lg min-h-tap rounded font-label text-label-md" onClick={() => void locations.refetch()}>Try again</Button>
            </div>
          ) : (
            <>
              <p role="status" className="mb-sm font-body text-body-sm tabular-nums text-muted-foreground">{showingText(Math.min(shown, found.length), found.length)}</p>
              {found.length === 0 ? (
                <div className="rounded-lg border border-dashed bg-surface p-2xl text-center font-body text-body-sm text-muted-foreground">
                  <p>{filtering ? 'No location matches. Try fewer words or filters.' : hiding ? 'Every location here is a demo or test record.' : 'No locations yet.'}</p>
                  {filtering && <Button variant="outline" className="mt-lg min-h-tap rounded font-label text-label-md" onClick={() => { setSearch(''); change({ kind: undefined, toReview: false, openComplaints: false }); }}>Clear search and filters</Button>}
                </div>
              ) : (
                <>
                  <ul className="divide-y rounded-lg border bg-surface">
                    {found.slice(0, shown).map(location => <LocationRow key={location.id} location={location} />)}
                  </ul>
                  {found.length > shown && <Button variant="outline" className="mt-md min-h-tap w-full rounded font-label text-label-md tabular-nums" onClick={() => setShown(shown + PAGE)}>Show more ({found.length - shown} left)</Button>}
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
      <Link to="/locations/$id" params={{ id: location.id }} className="flex min-h-[56px] items-center gap-md px-lg py-md font-body text-body-sm hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-sm gap-y-xs">
            <span className="min-w-0 break-words font-label text-label-md font-semibold">{location.address || 'No address'}</span>
            {demo && <Badge tone="test">{demo}</Badge>}
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-xs text-muted-foreground">
            {appId && <span className="font-mono text-mono-sm font-medium tabular-nums text-foreground">{appId}</span>}
            {appId && legacyId && <span aria-hidden="true">·</span>}
            {legacyId && <span className="font-mono text-mono-sm tabular-nums">Legacy ID {legacyId}</span>}
            {!appId && !legacyId && <span>No ID</span>}
            <span aria-hidden="true">·</span>
            <span>{kindLabel(location.kind)}</span>
            {/* On a phone the count sits in this line, so the name keeps the row's full width. */}
            {location.unsent > 0 && <span aria-hidden="true" className="sm:hidden">·</span>}
            {location.unsent > 0 && <span className={cn(toReviewClass, 'font-label text-label-md tabular-nums sm:hidden')}>{location.unsent} to review</span>}
          </span>
          <span className="mt-0.5 block font-label text-label-sm tabular-nums text-muted-foreground">{rowSummary(location, location.lastInspected ? formatDay(location.lastInspected) : '')}</span>
        </span>
        {location.unsent > 0 && <span className={cn(toReviewClass, 'hidden shrink-0 font-label text-label-md tabular-nums sm:inline')}>{location.unsent} to review</span>}
        <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      </Link>
    </li>
  );
}
