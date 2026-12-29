import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { SearchBar } from '@project/components/ui/search-bar';
import type { MapActivityAreaItem } from '../lib/activity-map.types';
import { formatDay } from '../lib/dates';
import { feetBetween, treatmentPointLabel } from '../lib/locations';
import { signLabels } from '../lib/sign-levels';
import { findSources, type SourcePoint } from '../lib/source-request';
import { levelTone } from '../lib/status';

const PAGE = 6;
const FEET_PER_MILE = 5280;
const awayText = (feet: number) => (feet < 1000 ? `${Math.round(feet)} feet away` : `${(feet / FEET_PER_MILE).toFixed(1)} miles away`);

/** For activity with no location, unless told otherwise. The server refuses it, so say so here and not after Send. */
export const FixInReview = ({ id, children = 'Choose its location in Review first' }: { id: string; children?: string }) => (
  <Link to="/review" search={{ area: id }} className="inline-flex min-h-11 items-center text-sm text-link underline underline-offset-2">{children}</Link>
);

export const sourceTitle = (item: MapActivityAreaItem) => `${treatmentPointLabel(item.treatmentPoint)}, ${item.location || 'no address'}`;
export function sourceDetail(item: MapActivityAreaItem, from: SourcePoint | null): string {
  const feet = from && feetBetween(from, item);
  return [signLabels(item.signsObserved, {}).join(', '), formatDay(item.dateDay), feet === null ? '' : awayText(feet)].filter(Boolean).join(' · ');
}

/** Finds any logged activity a baiting request can start from, near the pin or not. */
export function SourcePicker({ areas, center, chosenId, truncated, onPick }: {
  areas: MapActivityAreaItem[];
  center: SourcePoint | null;
  chosenId?: string;
  truncated: boolean;
  onPick: (item: MapActivityAreaItem) => void;
}) {
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const found = findSources(areas, center, search);
  const rows = found.slice(0, limit);
  return (
    <div className="space-y-3">
      <SearchBar value={search} onValueChange={next => { setSearch(next); setLimit(PAGE); }} placeholder="Address, ZIP or Complaint ID" aria-label="Search logged activity" />
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {found.length === 0
          ? search.trim() ? 'No logged activity matches that search.' : 'No logged activity is waiting for a baiting request.'
          : `Showing ${rows.length} of ${found.length.toLocaleString('en-US')}, ${center ? 'nearest' : 'newest'} first. Activity already on a request isn’t listed.`}
      </p>
      {rows.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {rows.map(item => {
            const words = (
              <>
                <span className="min-w-0 flex-1 font-body">
                  <span className="block break-words text-base font-medium">{sourceTitle(item)}</span>
                  <span className="block text-body-sm text-muted-foreground">{sourceDetail(item, center)}</span>
                </span>
                {item.activityLevel && <Badge tone={levelTone(item.activityLevel)} className="shrink-0">{item.activityLevel}</Badge>}
              </>
            );
            return (
              <li key={item.id}>
                {item.locationRecordId ? (
                  <button type="button" aria-pressed={item.id === chosenId} onClick={() => onPick(item)} className={`flex min-h-[72px] w-full items-start gap-3 p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${item.id === chosenId ? 'bg-secondary' : 'hover:bg-primary/[0.08] active:bg-primary/10'}`}>{words}</button>
                ) : (
                  <div className="p-3">
                    <div className="flex items-start gap-3">{words}</div>
                    <FixInReview id={item.id} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {found.length > limit && <Button type="button" variant="outline" className="h-11 w-full" onClick={() => setLimit(current => current + PAGE)}>Show more</Button>}
      {truncated && <p className="text-xs text-muted-foreground">There is more activity than the map can load, so older activity may be missing here.</p>}
    </div>
  );
}
