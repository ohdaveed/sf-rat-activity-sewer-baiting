import { useId, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@project/components/ui/button';
import type { ReviewSpot } from '../lib/activity-groups';
import { kindOfType, nearbyLocations, typeForPin, type LocationSummary } from '../lib/locations';
import { assignActivityLocation, listLocationChoices } from '../lib/locations.functions';
import { retryOnlyWithSignal } from '../lib/offline-loads';
import { generateSubmissionKey } from '../lib/offline-queue';
import { PlainTooltip } from './PlainTooltip';

export type LocationOption = { value: string; title: string; detail: string };

const feet = (value: number) => (value < 20 ? 'right here' : `${Math.round(value / 10) * 10} ft away`);
/** What kind of location it is and how far away, such as "Private property · 40 ft away". */
export const nearbyDetail = (location: LocationSummary & { feet: number }) => [location.type, feet(location.feet)].filter(Boolean).join(' · ');

export const nearbyOption = (location: LocationSummary & { feet: number }): LocationOption => ({
  value: `id:${location.id}`,
  title: location.address || 'No address',
  detail: [location.locationId, nearbyDetail(location)].filter(Boolean).join(' · '),
});

export const locationChoicesQuery = { queryKey: ['locations', 'choices'], queryFn: () => listLocationChoices(), staleTime: 60_000, retry: retryOnlyWithSignal };

/** Pick which location something belongs to. */
export function LocationRadios({ name, legend, options, value, hint, error, onChange }: { name: string; legend: string; options: LocationOption[]; value: string; hint?: string; error?: string; onChange: (value: string) => void }) {
  const errorId = useId();
  return (
    <fieldset className="min-w-0" aria-describedby={error ? errorId : undefined}>
      <legend className="mb-1.5 text-sm font-semibold">{legend}</legend>
      {hint && <p className="mb-1.5 text-xs text-muted-foreground">{hint}</p>}
      <div className="divide-y rounded-lg border bg-background">
        {options.map(option => (
          <label key={option.value} className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2 text-sm focus-within:ring-2 focus-within:ring-ring">
            <input type="radio" name={name} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} className="h-5 w-5 shrink-0 accent-primary" />
            <span className="min-w-0">
              <span className="block break-words font-medium">{option.title}</span>
              {option.detail && <span className="block text-xs text-muted-foreground">{option.detail}</span>}
            </span>
          </label>
        ))}
      </div>
      {error && <p id={errorId} role="alert" className="mt-1.5 text-label-sm font-medium text-destructive">{error}</p>}
    </fieldset>
  );
}

/**
 * A pin's location, laid out like Needs a location on Review: the answer on one line, and the list behind a button.
 * While there is no answer the list is open.
 */
export function PinLocation({ name, options, value, hint, error, onChange }: { name: string; options: LocationOption[]; value: string; hint?: string; error?: string; onChange: (value: string) => void }) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const chosen = options.find(option => option.value === value);
  // Answered from the open list: leave the list alone, so it doesn't move and the keyboard keeps its place.
  const [answeredHere, setAnsweredHere] = useState(false);
  if (!chosen || answeredHere) return <LocationRadios name={name} legend="Which location is this?" options={options} value={value} hint={hint} error={error} onChange={next => { setAnsweredHere(true); onChange(next); }} />;
  return (
    <div>
      <h3 className="font-label text-label-sm font-semibold text-muted-foreground">Location</h3>
      <p className="mt-xs break-words font-body text-body-sm tabular-nums"><span className="font-medium">{chosen.title}</span>{chosen.detail && ` · ${chosen.detail}`}</p>
      {hint && <p className="mt-xs font-body text-body-sm text-muted-foreground">{hint}</p>}
      {options.length > 1 && (
        <Button type="button" variant="outline" className="mt-md min-h-tap font-label text-label-md" aria-expanded={open} aria-controls={open ? panelId : undefined} aria-label={`Choose another location instead of ${chosen.title}`} onClick={() => setOpen(current => !current)}>
          Choose another<ChevronDown className={`ml-1 h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </Button>
      )}
      {open && options.length > 1 && <div id={panelId} className="mt-md"><LocationRadios name={name} legend="Which location is this?" options={options} value={value} onChange={onChange} /></div>}
    </div>
  );
}

/** Files logged activity under a location, or moves it to another one. */
export function AssignLocation({ spot, onDone }: { spot: ReviewSpot; onDone?: () => void }) {
  const queryClient = useQueryClient();
  const choices = useQuery(locationChoicesQuery);
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [newKey] = useState(generateSubmissionKey);
  const nearby = nearbyLocations(spot, choices.data ?? []).filter(location => location.id !== spot.locationRecordId);
  const type = typeForPin({ location: spot.location, locationType: '', treatmentPoint: spot.treatmentPoint });
  const options = [
    ...nearby.slice(0, 8).map(nearbyOption),
    { value: 'new', title: `New location: ${spot.location}`, detail: type },
  ];
  const save = async () => {
    setSaving(true);
    try {
      await assignActivityLocation({ data: {
        activityIds: [spot.id],
        ...(value === 'new'
          ? { newLocation: { key: newKey, kind: kindOfType(type), type, address: spot.location, crossStreet: spot.crossStreet || undefined, zipCode: spot.zipCode || undefined, latitude: spot.latitude, longitude: spot.longitude } }
          : { locationRecordId: value.slice(3) }),
      } });
      await Promise.all(['review', 'locations', 'activityMap', 'complaints'].map(name => queryClient.invalidateQueries({ queryKey: [name] })));
      toast.success('Location saved.');
      onDone?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the location.');
    } finally {
      setSaving(false);
    }
  };
  if (choices.isError) return <p className="text-sm">Could not load the locations. <Button type="button" variant="link" className="h-11 px-1 text-link underline" onClick={() => void choices.refetch()}>Try again</Button></p>;
  if (choices.isPending) return <div className="h-24 animate-pulse rounded-lg bg-muted" aria-label="Loading locations" />;
  return (
    <div className="space-y-3">
      <LocationRadios name={`assign-${spot.id}`} legend="Which location is this?" options={options} value={value} onChange={setValue} />
      <PlainTooltip label="Select a location above to save" disabled={Boolean(value)} wrapDisabled>
        <Button type="button" className="h-11" disabled={!value || saving} onClick={() => void save()}>{saving ? 'Saving…' : 'Save location'}</Button>
      </PlainTooltip>
    </div>
  );
}
