import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BackLink, MAP } from './BackLink';
import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { Loader } from '@googlemaps/js-api-loader';
import { ArrowRight, Check, Link2, Loader2, LocateFixed, Lock, MapPin, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { Card } from '@project/components/ui/card';
import { Input } from '@project/components/ui/input';
import { getAreaHistory } from '../lib/activity-map.functions';
import type { MapRecord } from '../lib/activity-map.types';
import {
  AREA_KINDS, AREA_KIND_LABELS, AREA_RADII, buildAreaHistory, feetToMeters, historySections, toggleKind,
  type AreaFeet, type AreaKind, type AreaPoint, type AreaSort, type HistoryRow,
} from '../lib/area-history';
import { formatDay } from '../lib/dates';
import { groupBySharedGps } from '../lib/map-clustering';
import { MAP_COLORS, PIN_SVG_PATHS, layerLabel, pestPinUrl, pinFillColor, pinPest, recordLabel, recordTitle, repeatCountOf } from '../lib/map-pins';
import { getMyAccess } from '../lib/reports.functions';
import { DELIVERY_BADGES, complaintStatusLabel, complaintStatusTone, levelTone, pestecBadge, treatedTone, type BadgeSpec } from '../lib/status';
import { PestGlyph, PinGlyph, RecordGlyph, TreatmentVisitGlyph } from './ActivityMap';

const SF_CENTER = { lat: 37.7749, lng: -122.4194 };
const keyOf = (record: MapRecord) => `${record.kind}:${record.id}`;
const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString()} ${count === 1 ? one : many}`;

type AreaView = { center: AreaPoint | null; feet: AreaFeet; show: AreaKind[]; sort: AreaSort };
type Props = AreaView & { onChange: (next: AreaView) => void };

const SORT_LABELS: Record<AreaSort, string> = { newest: 'Newest first', oldest: 'Oldest first', place: 'Location' };
/** For "Showing only …" and the empty list. */
const KIND_PLURALS: Record<AreaKind, string> = {
  complaints: 'complaints', activity: 'activity', requests: 'baiting requests', pestec: 'treatment visits', mosquitoes: 'mosquito activity', cockroaches: 'cockroach activity',
};

/** Supervisors pick an area and see its recent and older records together (spec 4.8). */
export function AreaHistory(props: Props) {
  const access = useQuery({ queryKey: ['supervisors', 'me'], queryFn: () => getMyAccess(), staleTime: 60_000 });
  if (access.isPending) {
    return <div role="status" aria-label="Loading area history" className="animate-pulse space-y-4"><div className="h-10 w-64 rounded bg-muted" /><div className="h-96 rounded-lg bg-muted" /></div>;
  }
  if (access.isError) {
    return (
      <Card className="mx-auto max-w-3xl p-6 text-center">
        <p className="font-semibold">Could not check your access.</p>
        <Button variant="outline" className="mt-4 h-11" onClick={() => void access.refetch()}>Try again</Button>
      </Card>
    );
  }
  if (!access.data.isSupervisor) {
    return (
      <Card asChild className="mx-auto flex max-w-3xl items-start gap-3 p-5 text-sm">
        <p>
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          Only supervisors see area history. Ask a supervisor to add you in Settings.
        </p>
      </Card>
    );
  }
  return <AreaHistoryView {...props} />;
}

function AreaHistoryView({ center, feet, show, sort, onChange }: Props) {
  const mapElement = useRef<HTMLDivElement>(null);
  const searchElement = useRef<HTMLInputElement>(null);
  const listElement = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const describeRef = useRef<((point: AreaPoint) => Promise<string>) | null>(null);
  /** The search box keeps what the person picked from the list. After a tap on the map it shows the nearest address. */
  const keepSearchText = useRef(false);
  const fitArea = useRef<() => void>(() => {});
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState('');
  const [address, setAddress] = useState('');
  const [selected, setSelected] = useState('');
  const [moved, setMoved] = useState(false);
  const [copied, setCopied] = useState(false);
  const view = { center, feet, show, sort };

  const history = useQuery({
    queryKey: ['activityMap', 'area', center?.latitude, center?.longitude, feet],
    queryFn: () => getAreaHistory({ data: { latitude: center!.latitude, longitude: center!.longitude, feet } }),
    enabled: center !== null,
    staleTime: 30_000,
  });
  const area = useMemo(() => (center && history.data ? buildAreaHistory(history.data, center, feet) : null), [center, feet, history.data]);
  const showKey = show.join(',');
  // The map key narrows the map and the list together. The counts above the map always cover the whole area.
  const rows = useMemo(() => (area ? (showKey ? area.rows.filter(row => showKey.split(',').includes(row.kind)) : area.rows) : []), [area, showKey]);
  const sections = useMemo(() => historySections(rows, sort), [rows, sort]);
  const recentKeys = useMemo(() => new Set(rows.flatMap(row => row.entries).filter(entry => entry.recent).map(entry => entry.key)), [rows]);
  const stacks = useMemo(() => groupBySharedGps(rows.flatMap(row => row.entries.map(entry => entry.record))), [rows]);
  const stackOf = useMemo(() => new Map(stacks.flatMap(stack => stack.items.map(item => [keyOf(item), stack.key] as const))), [stacks]);
  const rowOf = useMemo(() => new Map(rows.flatMap(row => row.entries.map(entry => [entry.key, row.key] as const))), [rows]);
  const stacksOfRow = (row: HistoryRow) => row.entries.map(entry => stackOf.get(entry.key) ?? '');
  const selectedRow = rows.find(row => row.key === selected);
  const selectedStacks = useMemo(() => new Set(selectedRow?.entries.map(entry => stackOf.get(entry.key) ?? '')), [selectedRow, stackOf]);

  const pick = useRef<(point: AreaPoint, fromSearch: boolean) => void>(() => {});
  pick.current = (point, fromSearch) => {
    keepSearchText.current = fromSearch;
    setSelected('');
    onChange({ ...view, center: point });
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
        // "cooperative": one finger scrolls the page and two move the map, so scrolling past the map never drags it off the area.
        const instance = new Map(mapElement.current, {
          center: SF_CENTER, zoom: 12, mapTypeControl: false, streetViewControl: false, fullscreenControl: true, clickableIcons: false, gestureHandling: 'cooperative',
        });
        mapRef.current = instance;
        instance.addListener('click', (event: google.maps.MapMouseEvent) => {
          if (event.latLng) pick.current({ latitude: event.latLng.lat(), longitude: event.latLng.lng() }, false);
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
            if (point) pick.current({ latitude: point.lat(), longitude: point.lng() }, true);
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

  // The search box says where the area is, so a phone needs no extra line for it.
  useEffect(() => {
    const input = searchElement.current;
    if (!input || keepSearchText.current || document.activeElement === input) return;
    input.value = address;
  }, [address]);

  // Draw the circle and keep the map on it until the person moves the map.
  useEffect(() => {
    const map = mapRef.current;
    const element = mapElement.current;
    if (!mapReady || !map || !element || latitude === undefined || longitude === undefined) return;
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
    let away = false;
    const fit = () => {
      const bounds = circle.getBounds();
      if (!bounds) return;
      away = false;
      setMoved(false);
      map.fitBounds(bounds, 16);
    };
    fitArea.current = fit;
    fit();
    // Away from the area: part of the circle is off the map, or the map is zoomed out past what a fit would give.
    const idle = map.addListener('idle', () => {
      const [seen, bounds] = [map.getBounds(), circle.getBounds()];
      if (!seen || !bounds) return;
      const [seenSpan, span] = [seen.toSpan(), bounds.toSpan()];
      const zoomedOut = Math.min(seenSpan.lat() / span.lat(), seenSpan.lng() / span.lng()) > 2.4;
      away = zoomedOut || !seen.contains(bounds.getNorthEast()) || !seen.contains(bounds.getSouthWest());
      setMoved(away);
    });
    // A map that changes size keeps its top left corner, not its center: fit again when the page lays out again or the phone turns.
    let [width, height] = [element.clientWidth, element.clientHeight];
    const resized = new ResizeObserver(() => {
      if (element.clientWidth === width && element.clientHeight === height) return;
      [width, height] = [element.clientWidth, element.clientHeight];
      if (!away) fit();
    });
    resized.observe(element);
    return () => {
      resized.disconnect();
      idle.remove();
      circle.setMap(null);
      fitArea.current = () => {};
    };
  }, [mapReady, latitude, longitude, feet]);

  // Solid pins are recent, hollow pins are older. The color still shows the activity level.
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    const markers = stacks.map(stack => {
      const [first] = stack.items;
      const single = stack.items.length === 1;
      const recent = stack.items.some(item => recentKeys.has(keyOf(item)));
      const active = selectedStacks.has(stack.key);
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
        const key = rowOf.get(keyOf(first)) ?? '';
        setSelected(key);
        listElement.current?.querySelector(`[data-row="${key}"]`)?.scrollIntoView({ block: 'nearest' });
      });
      return marker;
    });
    return () => markers.forEach(marker => marker.setMap(null));
  }, [mapReady, stacks, recentKeys, selectedStacks, rowOf]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  const copyLink = () => navigator.clipboard.writeText(window.location.href).then(
    () => { setCopied(true); toast.success('Link copied.'); },
    () => toast.error('Could not copy. Copy the address from your browser.'),
  );

  const radiusLabel = AREA_RADII.find(radius => radius.feet === feet)?.label ?? '';
  const place = address || (center ? `${center.latitude.toFixed(5)}, ${center.longitude.toFixed(5)}` : '');
  const shownKinds = AREA_KINDS.filter(kind => (area?.kindCounts[kind] ?? 0) > 0 || show.includes(kind));
  const showAll = () => onChange({ ...view, show: [] });
  const total = area?.rows.length ?? 0;

  return (
    <div className="space-y-3 sm:space-y-6">
      <header className="sm:space-y-1">
        <div className="flex items-center justify-between gap-3">
          <BackLink record="/map/history" fallback={MAP} />
          {center && (
            <Button type="button" variant="outline" className="h-11 shrink-0 bg-card" onClick={copyLink}>
              {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Link2 className="h-4 w-4" aria-hidden="true" />}
              Copy link
            </Button>
          )}
        </div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Area history</h1>
        {/* On a phone the search box and the area size buttons already say this, so only screen readers get the sentence there. */}
        <p className={`text-sm text-muted-foreground ${center && address ? 'sr-only sm:not-sr-only' : 'pt-1'}`} aria-live="polite">
          {center ? `Within ${radiusLabel} of ${place}` : 'Search for an address or tap the map to see everything recorded there.'}
        </p>
      </header>

      <div className="flex flex-col gap-2 sm:flex-row sm:gap-3">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            ref={searchElement}
            aria-label="Search for an address"
            placeholder="Search a San Francisco address"
            className="h-11 bg-card pl-9 text-base sm:text-sm"
            onFocus={event => event.currentTarget.select()}
          />
        </div>
        <div role="group" aria-label="Area size" className="grid grid-cols-3 rounded-lg border bg-card p-0.5 sm:p-1">
          {AREA_RADII.map(radius => (
            <button
              key={radius.feet}
              type="button"
              aria-pressed={radius.feet === feet}
              onClick={() => onChange({ ...view, feet: radius.feet })}
              className={`min-h-11 cursor-pointer rounded-md px-4 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 ${radius.feet === feet ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground'}`}
            >
              {radius.label}
            </button>
          ))}
        </div>
      </div>

      {area && (
        <dl className="grid grid-cols-3 divide-x rounded-lg border bg-card panel-shadow">
          <Stat label="Rodent activity" value={area.recentActivity.toLocaleString()} unit="last 90 days" notes={[`${area.olderActivity.toLocaleString()} older`]} />
          <Stat label="Complaints" value={area.openComplaints.toLocaleString()} unit="open" notes={[`${area.closedComplaints.toLocaleString()} closed`]} />
          <Stat label="Last baited" value={formatDay(area.lastBaited) || 'Never'} notes={[plural(area.openRequests, 'open request'), plural(area.baitedVisits, 'baited visit')]} />
        </dl>
      )}

      <div className="grid gap-3 sm:gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-3">
          <div className="relative h-[45dvh] min-h-[300px] overflow-hidden rounded-2xl border bg-muted lg:h-[600px]">
            <div ref={mapElement} role="region" aria-label="Map of the area" className="h-full w-full" />
            {mapError && <p className="absolute inset-0 grid place-items-center p-6 text-center text-sm" role="alert">{mapError}</p>}
            {center && moved && !mapError && (
              <Button type="button" variant="outline" className="absolute left-2.5 top-2.5 h-11 bg-card shadow-md" onClick={() => fitArea.current()}>
                <LocateFixed className="h-4 w-4" aria-hidden="true" />
                Back to area
              </Button>
            )}
          </div>
          {area && area.rows.length > 0 && (
            <div className="space-y-2 rounded-lg border bg-card p-2.5 sm:p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground" aria-hidden="true">Show only</p>
              {/* Two even columns on a phone, so every kind shows without scrolling sideways. */}
              <div role="group" aria-label="Show only" className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                {shownKinds.map(kind => {
                  const active = show.includes(kind);
                  return (
                    <button
                      key={kind}
                      type="button"
                      aria-pressed={active}
                      onClick={() => { setSelected(''); onChange({ ...view, show: toggleKind(show, kind) }); }}
                      className={`inline-flex min-h-11 min-w-0 cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1.5 text-left text-sm font-medium leading-tight transition min-[360px]:px-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 ${
                        active ? 'border-primary bg-secondary text-secondary-foreground' : 'border-border bg-card text-foreground hover:bg-muted/60'
                      }`}
                    >
                      <KindGlyph kind={kind} />
                      <span className="min-w-0">{AREA_KIND_LABELS[kind]}</span>
                      {/* On the narrowest phones the count would push a word onto two lines, so it is left to the list's own count. */}
                      <span className="ml-auto hidden font-mono text-xs text-muted-foreground min-[360px]:inline sm:ml-0">{(area.kindCounts[kind] ?? 0).toLocaleString()}</span>
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-full" style={{ backgroundColor: MAP_COLORS.complaint }} aria-hidden="true" />Solid: last 90 days</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-full border-2 bg-white" style={{ borderColor: MAP_COLORS.complaint }} aria-hidden="true" />Hollow: older</span>
                {show.length > 0 && <Button type="button" variant="ghost" className="-my-1 ml-auto h-11 px-2.5 text-sm text-link underline underline-offset-2 hover:text-link" onClick={showAll}>Show all</Button>}
              </div>
            </div>
          )}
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
          {area && !total && <Message icon={<MapPin className="h-5 w-5" />}>Nothing recorded within {radiusLabel}. Try a larger area.</Message>}
          {area && total > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b px-4 py-2">
              <p className="text-sm font-medium" aria-live="polite">
                {rows.length === total ? plural(total, 'record') : `${rows.length.toLocaleString()} of ${plural(total, 'record')}`}
              </p>
              <label htmlFor="area-sort" className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
                <span className="shrink-0">Sort by</span>
                <select
                  id="area-sort"
                  value={sort}
                  onChange={event => onChange({ ...view, sort: event.target.value as AreaSort })}
                  className="h-11 min-w-0 cursor-pointer rounded-md border border-input bg-card px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 sm:text-sm"
                >
                  {(Object.keys(SORT_LABELS) as AreaSort[]).map(option => <option key={option} value={option}>{SORT_LABELS[option]}</option>)}
                </select>
              </label>
            </div>
          )}
          {area && total > 0 && !rows.length && (
            <Message icon={<MapPin className="h-5 w-5" />}>
              No {show.map(kind => KIND_PLURALS[kind]).join(' or ')} within {radiusLabel}.
              <Button variant="outline" className="mt-3 h-11" onClick={showAll}>Show all</Button>
            </Message>
          )}
          {sections.map(section => (
            <div key={section.key}>
              <h2 className="sticky top-0 z-10 border-b bg-muted px-4 py-2 text-sm font-semibold">{section.heading}</h2>
              <ul className="divide-y">
                {section.rows.map((row, index) => (
                  <HistoryListRow
                    key={row.key}
                    row={row}
                    byPlace={sort === 'place'}
                    heading={section.heading}
                    repeatsDay={index > 0 && section.rows[index - 1].dateDay === row.dateDay}
                    active={row.key === selected}
                    sameSpot={row.key !== selected && stacksOfRow(row).some(stack => selectedStacks.has(stack))}
                    onSelect={() => setSelected(row.key === selected ? '' : row.key)}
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

/** One number above the map. `unit` sits beside the number; each note is a line of its own on a phone. */
function Stat({ label, value, unit, notes }: { label: string; value: string; unit?: string; notes: string[] }) {
  return (
    <div className="min-w-0 px-2.5 py-2 sm:px-4 sm:py-3">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-0.5">
        {/* A date with its year is long, so it is set a size smaller to stay on one line. */}
        <span className={`font-semibold leading-tight tracking-tight text-foreground sm:text-2xl ${value.length > 7 ? 'text-base' : 'text-xl'}`}>{value}</span>
        {/* The unit stays in one piece: on a narrow phone it drops under the number, never "last 90" and "days". */}
        {unit && <> <span className="inline-block whitespace-nowrap text-xs text-foreground">{unit}</span></>}
        <span className="mt-0.5 block text-xs text-muted-foreground">
          {notes.map((note, index) => <span key={note} className="block sm:inline">{index > 0 && <span className="hidden sm:inline"> · </span>}{note}</span>)}
        </span>
      </dd>
    </div>
  );
}

function KindGlyph({ kind }: { kind: AreaKind }) {
  if (kind === 'mosquitoes') return <PestGlyph pest="Mosquitoes" />;
  if (kind === 'cockroaches') return <PestGlyph pest="Cockroaches" />;
  if (kind === 'complaints') return <PinGlyph layer={kind} fill={MAP_COLORS.complaint} />;
  if (kind === 'activity') return <PinGlyph layer="areas" fill={MAP_COLORS.moderate} />;
  if (kind === 'requests') return <PinGlyph layer={kind} fill={MAP_COLORS.low} />;
  return <TreatmentVisitGlyph />;
}

function Message({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center text-sm text-muted-foreground" role="status">
      <span className="mb-2 text-primary" aria-hidden="true">{icon}</span>
      {children}
    </div>
  );
}

const MONTH_DAY = /^(\d{4})-(\d{2})-(\d{2})/;
/** "Oct 27": the heading above already gives the year. */
function monthDay(day: string) {
  const match = MONTH_DAY.exec(day);
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
}

/** What kind of record a row is, in words. */
function rowLabel(record: MapRecord) {
  if (record.kind !== 'areas') return layerLabel(record.kind);
  if (record.noActivityObserved) return 'No activity found';
  return record.otherPestsOnly ? record.pests.join(', ') : 'Rodent activity';
}

/** Where a request stands: not sent, or what Pestec last said. */
function requestBadge(record: Extract<MapRecord, { kind: 'requests' }>): BadgeSpec {
  if (record.isTestSendOnly) return DELIVERY_BADGES.test_send;
  if (record.status !== 'Sent to Pestec') return DELIVERY_BADGES.not_sent;
  return pestecBadge(record.pestecStatus || 'Awaiting Pestec', record.baited);
}

/** "Not baited" when every point says so, or "1 Baited, 1 Not baited" as counts. */
function treatedBadges(row: HistoryRow): BadgeSpec[] {
  const counts = new Map<string, number>();
  for (const { record } of row.entries) if (record.kind === 'pestec' && record.treated) counts.set(record.treated, (counts.get(record.treated) ?? 0) + 1);
  return [...counts].map(([treated, count]) => ({ label: counts.size > 1 ? `${count} ${treated.toLowerCase()}` : treated, tone: treatedTone(treated) }));
}

function HistoryListRow({ row, byPlace, heading, repeatsDay, active, sameSpot, onSelect }: {
  row: HistoryRow;
  /** Sorted by place: the heading already names the place, and the date needs its year. */
  byPlace: boolean;
  heading: string;
  /** The row above has the same date, so this one doesn't print it again. */
  repeatsDay: boolean;
  active: boolean;
  sameSpot: boolean;
  onSelect: () => void;
}) {
  const [{ record }] = row.entries;
  const points = row.entries.length;
  const requestId = record.kind === 'requests' ? record.id : record.kind === 'complaints' ? '' : record.requestId;
  const complaintId = record.kind === 'complaints' ? record.id : record.complaintRecordId;
  const signs = record.kind === 'areas' || record.kind === 'requests' ? record.signsObserved.join(', ') : '';
  const locationRecordId = record.kind === 'areas' ? record.locationRecordId : '';
  const level = record.kind === 'areas' || record.kind === 'requests' ? record.activityLevel : '';
  const statuses: BadgeSpec[] = [
    ...(record.kind === 'complaints' ? [{ label: complaintStatusLabel(record.status), tone: complaintStatusTone(record.status) }] : []),
    ...(record.kind === 'requests' ? [requestBadge(record)] : []),
    ...treatedBadges(row),
  ];
  const day = monthDay(row.dateDay);
  const year = row.dateDay.slice(0, 4);
  const showTitle = !byPlace || row.title.trim().toLowerCase() !== heading.trim().toLowerCase();
  const hasMore = points > 1 || Boolean(requestId || complaintId || locationRecordId);
  const linkClass = 'inline-flex min-h-11 items-center gap-1 text-sm font-medium text-link underline underline-offset-2';
  return (
    <li data-row={row.key} className={`scroll-mt-12 ${active ? 'bg-secondary' : sameSpot ? 'bg-secondary/50' : ''}`}>
      <button
        type="button"
        aria-expanded={hasMore ? active : undefined}
        aria-pressed={hasMore ? undefined : active}
        onClick={onSelect}
        className="flex w-full cursor-pointer gap-3 px-4 py-3 text-left transition hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        {/* The date has its own column, so the eye runs down it. A date printed on the row above isn't printed again. */}
        <span className="w-12 shrink-0 text-sm font-medium tabular-nums leading-5">
          {!day && <span className="text-xs text-muted-foreground">No date</span>}
          {day && (repeatsDay ? <span className="sr-only">{byPlace ? formatDay(row.dateDay) : day}</span> : <>{day}{byPlace && <span className="block text-xs font-normal text-muted-foreground">{year}</span>}</>)}
        </span>
        <span className="min-w-0 flex-1 space-y-1">
          <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <RecordGlyph record={record} />
            <Badge tone="plain" className="font-medium">{rowLabel(record)}</Badge>
            {points > 1 && <Badge tone="plain">{points} points</Badge>}
            {level && <Badge tone={levelTone(level)}>{level}</Badge>}
            {statuses.map(status => <Badge key={status.label} tone={status.tone}>{status.label}</Badge>)}
          </span>
          {showTitle && <span className="block text-sm">{row.title}</span>}
          {signs && <span className="block text-xs text-muted-foreground">{signs}</span>}
        </span>
      </button>
      {active && hasMore && (
        <div className="space-y-1 pb-2 pl-[4.75rem] pr-4">
          {points > 1 && (
            <ul className="space-y-1 text-sm">
              {row.entries.map((entry, index) => entry.record.kind === 'pestec' && (
                <li key={entry.key} className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                  <Badge tone="plain">{row.pointNames[index]}</Badge>
                  {entry.record.structureType && <Badge tone="quiet">{entry.record.structureType}</Badge>}
                  {/* Words, not a pill: the row above already carries the pill. */}
                  {entry.record.treated && <Badge tone="plain">{entry.record.treated}</Badge>}
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-x-5">
            {locationRecordId && <Link to="/locations/$id" params={{ id: locationRecordId }} className={linkClass}>Open location<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>}
            {requestId && <Link to="/baiting-requests/$id" params={{ id: requestId }} className={linkClass}>Open request<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>}
            {complaintId && <Link to="/complaints/$id" params={{ id: complaintId }} className={linkClass}>Open complaint<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>}
          </div>
        </div>
      )}
    </li>
  );
}
