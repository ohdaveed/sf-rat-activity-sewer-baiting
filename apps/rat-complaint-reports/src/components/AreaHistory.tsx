import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { Loader } from '@googlemaps/js-api-loader';
import { ArrowLeft, ArrowRight, Loader2, Lock, MapPin, Search } from 'lucide-react';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { getAreaHistory } from '../lib/activity-map.functions';
import type { MapRecord } from '../lib/activity-map.types';
import { AREA_RADII, buildAreaHistory, feetToMeters, type AreaFeet, type AreaPoint, type HistoryEntry } from '../lib/area-history';
import { formatDay } from '../lib/dates';
import { groupBySharedGps } from '../lib/map-clustering';
import { MAP_COLORS, PIN_SVG_PATHS, activityLevelBadgeClass, layerLabel, pestPinUrl, pinFillColor, pinPest, recordLabel, recordTitle, repeatCountOf } from '../lib/map-pins';
import { getMyAccess } from '../lib/reports.functions';
import { complaintStatusClass, complaintStatusLabel } from '../lib/status';
import { KpiCard, PestGlyph, PinGlyph, RecordGlyph, pestecTreatedBadgeClass } from './ActivityMap';

const SF_CENTER = { lat: 37.7749, lng: -122.4194 };
const stackKeyOf = (record: MapRecord, stacks: ReturnType<typeof groupBySharedGps>) =>
  stacks.find(stack => stack.items.some(item => item.kind === record.kind && item.id === record.id))?.key ?? '';

type Props = {
  center: AreaPoint | null;
  feet: AreaFeet;
  onChange: (next: { center: AreaPoint | null; feet: AreaFeet }) => void;
};

/** Supervisors pick an area and see its recent and older records together (spec 4.8). */
export function AreaHistory(props: Props) {
  const access = useQuery({ queryKey: ['supervisors', 'me'], queryFn: () => getMyAccess(), staleTime: 60_000 });
  if (access.isPending) {
    return <div className="animate-pulse space-y-4" aria-label="Loading area history"><div className="h-10 w-64 rounded bg-muted" /><div className="h-96 rounded-lg bg-muted" /></div>;
  }
  if (access.isError) {
    return (
      <div className="mx-auto max-w-3xl rounded-lg border bg-card p-6 text-center">
        <p className="font-semibold">Could not check your access.</p>
        <Button variant="outline" className="mt-4 h-11" onClick={() => void access.refetch()}>Try again</Button>
      </div>
    );
  }
  if (!access.data.isSupervisor) {
    return (
      <p className="mx-auto flex max-w-3xl items-start gap-3 rounded-lg border bg-card p-5 text-sm">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        Only supervisors see area history. Ask a supervisor to add you in Settings.
      </p>
    );
  }
  return <AreaHistoryView {...props} />;
}

function AreaHistoryView({ center, feet, onChange }: Props) {
  const mapElement = useRef<HTMLDivElement>(null);
  const searchElement = useRef<HTMLInputElement>(null);
  const listElement = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const describeRef = useRef<((point: AreaPoint) => Promise<string>) | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState('');
  const [address, setAddress] = useState('');
  const [selected, setSelected] = useState('');

  const history = useQuery({
    queryKey: ['activityMap', 'area', center?.latitude, center?.longitude, feet],
    queryFn: () => getAreaHistory({ data: { latitude: center!.latitude, longitude: center!.longitude, feet } }),
    enabled: center !== null,
  });
  const area = useMemo(() => (center && history.data ? buildAreaHistory(history.data, center, feet) : null), [center, feet, history.data]);
  const recentKeys = useMemo(() => new Set(area?.entries.filter(entry => entry.recent).map(entry => entry.key)), [area]);
  const stacks = useMemo(() => groupBySharedGps(area?.entries.map(entry => entry.record) ?? []), [area]);
  const selectedEntry = area?.entries.find(entry => entry.key === selected);
  const selectedStack = selectedEntry ? stackKeyOf(selectedEntry.record, stacks) : '';

  const pick = useRef<(point: AreaPoint) => void>(() => {});
  pick.current = point => {
    setSelected('');
    onChange({ center: point, feet });
  };

  // Load Google Maps once.
  useEffect(() => {
    const apiKey = import.meta.env.VITE_GOOGLEMAPS_API_KEY;
    if (!apiKey || !mapElement.current) {
      setMapError('Google Maps is not connected for this app.');
      return;
    }
    let mounted = true;
    const loader = new Loader({ apiKey, version: 'weekly' });
    Promise.all([loader.importLibrary('maps'), loader.importLibrary('geocoding'), loader.importLibrary('places')])
      .then(([{ Map }, { Geocoder }, places]) => {
        if (!mounted || !mapElement.current) return;
        const instance = new Map(mapElement.current, {
          center: SF_CENTER, zoom: 12, mapTypeControl: false, streetViewControl: false, fullscreenControl: true, clickableIcons: false, gestureHandling: 'greedy',
        });
        mapRef.current = instance;
        instance.addListener('click', (event: google.maps.MapMouseEvent) => {
          if (event.latLng) pick.current({ latitude: event.latLng.lat(), longitude: event.latLng.lng() });
        });
        const geocoder = new Geocoder();
        describeRef.current = async point => {
          const { results } = await geocoder.geocode({ location: { lat: point.latitude, lng: point.longitude } });
          return results[0]?.formatted_address?.split(',')[0] ?? '';
        };
        if (searchElement.current) {
          const autocomplete = new places.Autocomplete(searchElement.current, { fields: ['geometry'], componentRestrictions: { country: 'us' } });
          autocomplete.addListener('place_changed', () => {
            const point = autocomplete.getPlace().geometry?.location;
            if (point) pick.current({ latitude: point.lat(), longitude: point.lng() });
          });
        }
        setMapReady(true);
      })
      .catch(error => {
        console.error('Google Maps failed to load.', error);
        if (mounted) setMapError('Could not load Google Maps. Check your connection and reload the page.');
      });
    return () => {
      mounted = false;
      mapRef.current = null;
      describeRef.current = null;
    };
  }, []);

  const latitude = center?.latitude;
  const longitude = center?.longitude;

  // Name the area by its nearest address.
  useEffect(() => {
    setAddress('');
    if (!mapReady || latitude === undefined || longitude === undefined) return;
    let current = true;
    describeRef.current?.({ latitude, longitude })
      .then(found => { if (current) setAddress(found); })
      .catch(error => console.warn('Could not look up the address for this area.', error));
    return () => { current = false; };
  }, [mapReady, latitude, longitude]);

  // Draw the circle and zoom to it.
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || latitude === undefined || longitude === undefined) return;
    const circle = new google.maps.Circle({
      map,
      center: { lat: latitude, lng: longitude },
      radius: feetToMeters(feet),
      clickable: false,
      strokeColor: MAP_COLORS.selectedStroke,
      strokeWeight: 2,
      fillColor: MAP_COLORS.brand,
      fillOpacity: 0.06,
    });
    const bounds = circle.getBounds();
    if (bounds) map.fitBounds(bounds, 16);
    return () => circle.setMap(null);
  }, [mapReady, latitude, longitude, feet]);

  // Solid pins are recent, hollow pins are older. The color still shows the activity level.
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    const markers = stacks.map(stack => {
      const [first] = stack.items;
      const single = stack.items.length === 1;
      const recent = stack.items.some(item => recentKeys.has(`${item.kind}:${item.id}`));
      const active = stack.key === selectedStack;
      const color = single ? pinFillColor(first) : MAP_COLORS.complaint;
      const shape = PIN_SVG_PATHS[first.kind];
      const pest = pinPest(first);
      const marker = new google.maps.Marker({
        map,
        position: { lat: stack.latitude, lng: stack.longitude },
        title: `${single ? `${recordLabel(first)}: ${recordTitle(first)}` : `${stack.items.length} records at this location`} (${recent ? 'last 90 days' : 'older'})`,
        icon: single && pest ? {
          url: pestPinUrl(pest, { count: repeatCountOf(first), hollow: !recent, ring: active ? MAP_COLORS.selectedStroke : undefined }),
          scaledSize: new google.maps.Size(active ? 40 : 32, active ? 40 : 32),
          anchor: new google.maps.Point(active ? 20 : 16, active ? 20 : 16),
        } : {
          path: single ? shape.mapPath : google.maps.SymbolPath.CIRCLE,
          anchor: single ? new google.maps.Point(shape.anchor[0], shape.anchor[1]) : undefined,
          fillColor: recent ? color : MAP_COLORS.stroke,
          fillOpacity: 0.96,
          strokeColor: recent ? (active ? MAP_COLORS.selectedStroke : MAP_COLORS.stroke) : color,
          strokeWeight: active ? 4 : recent ? 2 : 3,
          scale: (single ? 1 : 13) * (active ? 1.25 : 1),
        },
        label: single ? undefined : { text: String(stack.items.length), color: recent ? MAP_COLORS.stroke : MAP_COLORS.complaint, fontSize: '12px', fontWeight: '600' },
        zIndex: active ? 2000 : recent ? 200 : 100,
      });
      marker.addListener('click', () => {
        const key = `${first.kind}:${first.id}`;
        setSelected(key);
        listElement.current?.querySelector(`[data-entry="${key}"]`)?.scrollIntoView({ block: 'nearest' });
      });
      return marker;
    });
    return () => markers.forEach(marker => marker.setMap(null));
  }, [mapReady, stacks, recentKeys, selectedStack]);

  const radiusLabel = AREA_RADII.find(radius => radius.feet === feet)?.label ?? '';
  const place = address || (center ? `${center.latitude.toFixed(5)}, ${center.longitude.toFixed(5)}` : '');

  return (
    <div className="space-y-4 sm:space-y-6">
      <header className="space-y-1">
        <Link to="/map" className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-link"><ArrowLeft className="h-4 w-4" aria-hidden="true" />Activity map</Link>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Area history</h1>
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {center ? `Within ${radiusLabel} of ${place}` : 'Search for an address or tap the map to see everything recorded there.'}
        </p>
      </header>

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input ref={searchElement} aria-label="Search for an address" placeholder="Search a San Francisco address" className="h-11 bg-card pl-9 text-base sm:text-sm" />
        </div>
        <div role="group" aria-label="Area size" className="grid grid-cols-3 rounded-lg border bg-card p-1">
          {AREA_RADII.map(radius => (
            <button
              key={radius.feet}
              type="button"
              aria-pressed={radius.feet === feet}
              onClick={() => onChange({ center, feet: radius.feet })}
              className={`min-h-11 cursor-pointer rounded-md px-4 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 sm:min-h-9 ${radius.feet === feet ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground'}`}
            >
              {radius.label}
            </button>
          ))}
        </div>
      </div>

      {area && (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <KpiCard label="Recent rodent activity" value={area.recentActivity.toLocaleString()} note="Last 90 days" />
          <KpiCard label="Older rodent activity" value={area.olderActivity.toLocaleString()} note="More than 90 days ago" />
          <KpiCard label="Complaints" value={area.complaints.toLocaleString()} note={`${area.recentComplaints.toLocaleString()} in the last 90 days`} />
          <KpiCard label="Last baited" value={formatDay(area.lastBaited) || 'Never'} note={area.lastBaited ? 'Reported by Pestec' : 'No baiting reported here'} />
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-3">
          <div className="relative h-[45dvh] min-h-[300px] overflow-hidden rounded-2xl border bg-muted lg:h-[600px]">
            <div ref={mapElement} className="h-full w-full" aria-label="Map of the area" />
            {mapError && <p className="absolute inset-0 grid place-items-center p-6 text-center text-sm" role="alert">{mapError}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border bg-card px-3 py-2.5 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-full" style={{ backgroundColor: MAP_COLORS.complaint }} aria-hidden="true" />Solid: last 90 days</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-full border-2 bg-white" style={{ borderColor: MAP_COLORS.complaint }} aria-hidden="true" />Hollow: older</span>
            {(['complaints', 'areas', 'requests', 'pestec'] as const).map(kind => (
              <span key={kind} className="inline-flex items-center gap-1.5"><PinGlyph layer={kind} fill={MAP_COLORS.unset} />{layerLabel(kind)}</span>
            ))}
            <span className="inline-flex items-center gap-1.5"><PestGlyph pest="Mosquitoes" />Mosquito activity</span>
            <span className="inline-flex items-center gap-1.5"><PestGlyph pest="Cockroaches" />Cockroach activity</span>
          </div>
        </div>

        <section aria-label="History" ref={listElement} className="rounded-lg border bg-card lg:h-[600px] lg:overflow-y-auto">
          {!center && <Message icon={<MapPin className="h-5 w-5" />}>Choose an area to see its history.</Message>}
          {center && history.isPending && <Message icon={<Loader2 className="h-5 w-5 animate-spin" />}>Loading history</Message>}
          {center && history.isError && (
            <Message icon={<MapPin className="h-5 w-5" />}>
              Could not load this area.
              <Button variant="outline" className="mt-3 h-11" onClick={() => void history.refetch()}>Try again</Button>
            </Message>
          )}
          {area && !area.entries.length && <Message icon={<MapPin className="h-5 w-5" />}>Nothing recorded within {radiusLabel}. Try a larger area.</Message>}
          {area?.years.map(({ year, entries }) => (
            <div key={year}>
              <h2 className="sticky top-0 z-10 border-b bg-muted px-4 py-2 text-sm font-semibold">{year}</h2>
              <ul className="divide-y">
                {entries.map(entry => (
                  <HistoryRow
                    key={entry.key}
                    entry={entry}
                    active={entry.key === selected}
                    sameSpot={entry.key !== selected && selectedStack !== '' && stackKeyOf(entry.record, stacks) === selectedStack}
                    onSelect={() => setSelected(entry.key === selected ? '' : entry.key)}
                  />
                ))}
              </ul>
            </div>
          ))}
        </section>
      </div>

      <p className="text-xs text-muted-foreground">
        Covers records in this app that have a map pin. Archived complaints and their activity are left out.
        {history.data && Object.values(history.data.truncated).some(Boolean) && ' This area has more records than can be shown, so the oldest are missing. Choose a smaller area.'}
      </p>
    </div>
  );
}

function Message({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center text-sm text-muted-foreground" role="status">
      <span className="mb-2 text-primary" aria-hidden="true">{icon}</span>
      {children}
    </div>
  );
}

function HistoryRow({ entry, active, sameSpot, onSelect }: { entry: HistoryEntry; active: boolean; sameSpot: boolean; onSelect: () => void }) {
  const { record, recent } = entry;
  const requestId = record.kind === 'requests' ? record.id : record.kind === 'complaints' ? '' : record.requestId;
  const complaintId = record.kind === 'complaints' ? record.id : record.complaintRecordId;
  const signs = record.kind === 'areas' || record.kind === 'requests' ? record.signsObserved.join(', ') : '';
  const locationRecordId = record.kind === 'areas' ? record.locationRecordId : '';
  const linkClass = 'inline-flex min-h-11 items-center gap-1 text-sm font-medium text-link underline underline-offset-2';
  return (
    <li data-entry={entry.key} className={`scroll-mt-12 ${active ? 'bg-secondary' : sameSpot ? 'bg-secondary/50' : ''}`}>
      <button
        type="button"
        aria-pressed={active}
        onClick={onSelect}
        className="w-full cursor-pointer space-y-1 px-4 py-3 text-left transition hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span className="flex flex-wrap items-center gap-1.5">
          <RecordGlyph record={record} />
          <span className="text-xs font-semibold">{record.kind === 'areas' && record.noActivityObserved ? 'No activity found' : record.kind === 'areas' ? (record.otherPestsOnly ? record.pests.join(', ') : 'Rodent activity') : layerLabel(record.kind)}</span>
          {(record.kind === 'areas' || record.kind === 'requests') && record.activityLevel && <Badge className={activityLevelBadgeClass(record.activityLevel)}>{record.activityLevel}</Badge>}
          {record.kind === 'complaints' && <Badge className={complaintStatusClass(record.status)}>{complaintStatusLabel(record.status)}</Badge>}
          {record.kind === 'pestec' && record.treated && <Badge className={pestecTreatedBadgeClass(record.treated)}>{record.treated}</Badge>}
          {recent && <Badge variant="outline" className="shadow-none">Recent</Badge>}
        </span>
        <span className="block text-sm">{recordTitle(record)}</span>
        <span className="block text-xs text-muted-foreground">{[formatDay(record.dateDay) || 'No date recorded', signs].filter(Boolean).join(' · ')}</span>
      </button>
      {active && (requestId || complaintId || locationRecordId) && (
        <div className="flex flex-wrap gap-x-5 px-4 pb-2">
          {locationRecordId && <Link to="/locations/$id" params={{ id: locationRecordId }} className={linkClass}>Open location<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>}
          {requestId && <Link to="/baiting-requests/$id" params={{ id: requestId }} className={linkClass}>Open request<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>}
          {complaintId && <Link to="/complaints/$id" params={{ id: complaintId }} className={linkClass}>Open complaint<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>}
        </div>
      )}
    </li>
  );
}
