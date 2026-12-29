import { useState } from 'react';
import { Badge } from '@project/components/ui/badge';
import { Checkbox } from '@project/components/ui/checkbox';
import { NativeSelect } from '@project/components/ui/native-select';
import { MAP_RANGES, type MapActivityAreaItem, type MapRange } from '../lib/activity-map.types';
import { formatDay } from '../lib/dates';
import { feetBetween } from '../lib/locations';
import { DEFAULT_SUPPORT_FEET, DEFAULT_SUPPORT_RANGE, MAX_SUPPORTING, SUPPORT_FEET, supportingCandidates, type SourcePoint } from '../lib/source-request';
import { Field } from './field-controls';
import { levelTone } from '../lib/status';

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
          <NativeSelect id="support-feet" value={feet} onChange={event => setFeet(Number(event.target.value))}>
            {SUPPORT_FEET.map(option => <option key={option} value={option}>{feetLabel(option)}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Dates" htmlFor="support-range">
          <NativeSelect id="support-range" value={range} onChange={event => setRange(event.target.value as MapRange)}>
            {MAP_RANGES.map(option => <option key={option} value={option}>{RANGES[option]}</option>)}
          </NativeSelect>
        </Field>
      </div>
      {rows.length === 0 ? <p className="rounded-lg border p-4 text-sm text-muted-foreground">No other activity within {feet.toLocaleString('en-US')} feet.</p> : (
        <ul className="divide-y rounded-lg border">
          {rows.map(area => {
            const checked = value.includes(area.id);
            return (
              <li key={area.id}>
                <label className={`flex min-h-[72px] cursor-pointer items-start gap-3 p-3 transition-colors ${checked ? 'bg-secondary' : 'hover:bg-primary/[0.08] active:bg-primary/10'}`}>
                  <Checkbox className="mt-[3px]" checked={checked} disabled={!checked && full} onCheckedChange={next => onChange(next === true ? [...value, area.id] : value.filter(id => id !== area.id))} />
                  <span className="min-w-0 flex-1 font-body">
                    <span className="block break-words text-base font-medium">{area.location || 'No address'}</span>
                    <span className="block text-body-sm text-muted-foreground">{[area.signsObserved.join(', ') || 'Rodent activity', formatDay(area.dateDay), `${Math.round(area.feet).toLocaleString('en-US')} feet away`].filter(Boolean).join(' · ')}</span>
                    {area.state === 'sent' && <span className="mt-1 block text-body-sm font-medium text-foreground">Already sent</span>}
                  </span>
                  {area.activityLevel && <Badge tone={levelTone(area.activityLevel)} className="shrink-0">{area.activityLevel}</Badge>}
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
