import { useState } from 'react';
import { Badge } from '@project/components/ui/badge';
import { Checkbox } from '@project/components/ui/checkbox';
import { MAP_RANGES, type MapActivityAreaItem, type MapRange } from '../lib/activity-map.types';
import { formatDay } from '../lib/dates';
import { feetBetween } from '../lib/locations';
import { activityLevelBadgeClass } from '../lib/map-pins';
import { badgeClass } from '../lib/status';
import { DEFAULT_SUPPORT_FEET, DEFAULT_SUPPORT_RANGE, MAX_SUPPORTING, SUPPORT_FEET, supportingCandidates, type SourcePoint } from '../lib/source-request';
import { Field, nativeSelectClass } from './field-controls';

const RANGES: Record<MapRange, string> = { 30: 'Last 30 days', 90: 'Last 90 days', 180: 'Last 6 months', 365: 'Last 12 months', all: 'Any date' };
const feetLabel = (feet: number) => (feet === 1320 ? 'A quarter mile (1,320 feet)' : `${feet} feet`);

/** Tick the activity nearby that backs a request. Nothing is ticked until the supervisor does it. */
export function SupportingActivityPicker({ areas, center, today, sourceId, value, onChange }: {
  areas: MapActivityAreaItem[];
  center: SourcePoint;
  today: string;
  sourceId?: string;
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const [feet, setFeet] = useState<number>(DEFAULT_SUPPORT_FEET);
  const [range, setRange] = useState<MapRange>(DEFAULT_SUPPORT_RANGE);
  const near = supportingCandidates(areas, center, { feet, range, today, sourceId });
  // A ticked row stays in view when the filters no longer match it, so nothing is sent unseen.
  const kept = areas
    .filter(area => value.includes(area.id) && area.id !== sourceId && !near.some(item => item.id === area.id))
    .map(area => ({ ...area, feet: feetBetween(center, area) ?? 0 }));
  const rows = [...near, ...kept];
  const full = value.length >= MAX_SUPPORTING;
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Distance from the source" htmlFor="support-feet">
          <select id="support-feet" className={nativeSelectClass} value={feet} onChange={event => setFeet(Number(event.target.value))}>
            {SUPPORT_FEET.map(option => <option key={option} value={option}>{feetLabel(option)}</option>)}
          </select>
        </Field>
        <Field label="Dates" htmlFor="support-range">
          <select id="support-range" className={nativeSelectClass} value={range} onChange={event => setRange(event.target.value as MapRange)}>
            {MAP_RANGES.map(option => <option key={option} value={option}>{RANGES[option]}</option>)}
          </select>
        </Field>
      </div>
      {rows.length === 0 ? <p className="rounded-lg border p-4 text-sm text-muted-foreground">No other activity within {feet.toLocaleString('en-US')} feet.</p> : (
        <ul className="divide-y rounded-lg border">
          {rows.map(area => {
            const checked = value.includes(area.id);
            return (
              <li key={area.id}>
                <label className="flex min-h-14 cursor-pointer items-start gap-3 p-3 hover:bg-muted/50">
                  <Checkbox className="mt-0.5 h-5 w-5 shrink-0" checked={checked} disabled={!checked && full} onCheckedChange={next => onChange(next === true ? [...value, area.id] : value.filter(id => id !== area.id))} />
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="block break-words font-medium">{area.location || 'No address'}</span>
                    <span className="block text-xs text-muted-foreground">{[area.signsObserved.join(', ') || 'Rodent activity', formatDay(area.dateDay), `${Math.round(area.feet).toLocaleString('en-US')} feet away`].filter(Boolean).join(' · ')}</span>
                    {area.state === 'sent' && <span className={`${badgeClass('info')} mt-1 flex w-fit font-medium`}>Already sent</span>}
                  </span>
                  {area.activityLevel && <Badge className={`shrink-0 ${activityLevelBadgeClass(area.activityLevel)}`}>{area.activityLevel}</Badge>}
                </label>
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-xs text-muted-foreground" aria-live="polite">{value.length} ticked{full ? `. ${MAX_SUPPORTING} is the most one request can have.` : ''}</p>
    </div>
  );
}
