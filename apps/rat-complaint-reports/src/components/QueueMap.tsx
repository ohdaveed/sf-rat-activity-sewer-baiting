import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { Loader } from '@googlemaps/js-api-loader';
import { LocateFixed, Navigation } from 'lucide-react';
import { Loading } from '@project/components/ui/loading';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { Skeleton } from '@project/components/ui/skeleton';
import { formatDay } from '../lib/dates';
import { directionsFromHere } from '../lib/directions-from-here';
import { complaintDirectionsUrl, MAP_COLORS, PIN_SVG_PATHS } from '../lib/map-pins';
import { groupBySpot, milesBetween, milesLabel, nearestFirst, type Place, type QueueMapComplaint } from '../lib/queue-map';
import { listQueueMap } from '../lib/queue-map.functions';
import { complaintStatusLabel, complaintStatusTone } from '../lib/status';

const SF_CENTER = { lat: 37.7749, lng: -122.4194 };
const ME_COLOR = MAP_COLORS.me;
/** Smaller moves are ignored, so the list doesn't reorder under someone's finger. */
const MOVED_MILES = 0.02;
/** Farther away than this, the map stays on the complaints. */
const NEARBY_MILES = 30;

export type QueueMapFilters = NonNullable<Parameters<typeof listQueueMap>[0]>['data'];

/** The page's loader and the map share this, so the loader's answer is the one the map uses. */
export const queueMapQuery = (filters: QueueMapFilters) => queryOptions({
  queryKey: ['complaints', 'map', filters],
  queryFn: () => listQueueMap({ data: filters }),
  staleTime: 30_000,
});

/** Follows the device while the map is open. The location stays on the device. */
function useMyLocation() {
  const [me, setMe] = useState<Place | null>(null);
  const [problem, setProblem] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!navigator.geolocation) {
      setProblem('This device can’t share its location.');
      return;
    }
    setProblem('');
    const watch = navigator.geolocation.watchPosition(
      ({ coords: { latitude, longitude } }) => {
        setProblem('');
        setMe(prev => (prev && milesBetween(prev, { latitude, longitude }) < MOVED_MILES ? prev : { latitude, longitude }));
      },
      error => setProblem(error.code === error.PERMISSION_DENIED
        ? 'Location is blocked. Allow it in your browser settings to see where you are.'
        : 'Your location isn’t available right now.'),
      { enableHighAccuracy: true, maximumAge: 15_000, timeout: 20_000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [attempt]);
  return { me, problem, retry: () => setAttempt(count => count + 1) };
}

/** The queue as a map: every complaint that matches the filters, where the technician is, and directions to each one. */
export function QueueMap({ filters }: { filters: QueueMapFilters }) {
  const query = useQuery(queueMapQuery(filters));
  const { me, problem, retry } = useMyLocation();
  const [selected, setSelected] = useState<string[]>([]);
  const complaints = query.data?.complaints;
  const rows = useMemo(() => nearestFirst(complaints ?? [], me), [complaints, me]);

  if (query.isPending) return <Loading label="Loading the map" className="p-lg"><Skeleton className="h-80" /></Loading>;
  if (query.isError) {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3 p-5 text-sm">
        Could not load the map.
        <Button type="button" variant="outline" className="h-11" onClick={() => void query.refetch()}>Try again</Button>
      </div>
    );
  }
  const withoutPin = rows.filter(row => row.latitude === null).length;
  const picked = rows.filter(row => selected.includes(row.id));
  const others = rows.filter(row => !selected.includes(row.id));
  return (
    <div>
      <ComplaintPins complaints={query.data.complaints} me={me} selected={selected} onSelect={setSelected} />
      <div className="space-y-1 border-b px-4 py-3 text-sm sm:px-5" aria-live="polite">
        {problem
          ? <p className="flex flex-wrap items-center justify-between gap-2">{problem}<Button type="button" variant="outline" className="h-11" onClick={retry}><LocateFixed className="mr-2 h-4 w-4" aria-hidden="true" />Try again</Button></p>
          : <p className="flex items-center gap-2 text-muted-foreground"><span className="h-3 w-3 shrink-0 rounded-full border-2 border-white shadow" style={{ backgroundColor: ME_COLOR }} aria-hidden="true" />{me ? 'You are here. Nearest complaints are first, in a straight line.' : 'Finding your location...'}</p>}
        {withoutPin > 0 && <p className="text-muted-foreground">{withoutPin === 1 ? '1 complaint has' : `${withoutPin} complaints have`} no map pin. Directions use the address.</p>}
        {query.data.capped && <p>Only the first 1,000 complaints are shown. Use the filters to narrow them down.</p>}
      </div>
      {!rows.length && <p className="p-5 text-sm text-muted-foreground">No complaints match these filters.</p>}
      {picked.length > 0 && <ul aria-label="Selected on the map" className="divide-y border-b bg-secondary/60">{picked.map(row => <ComplaintRow key={row.id} row={row} />)}</ul>}
      <ul className="divide-y">{others.map(row => <ComplaintRow key={row.id} row={row} />)}</ul>
    </div>
  );
}

function ComplaintRow({ row }: { row: QueueMapComplaint & { miles: number | null } }) {
  const directions = complaintDirectionsUrl(row);
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm sm:px-5">
      <div className="min-w-0 flex-1 basis-52">
        <Link to="/complaints/$id" params={{ id: row.id }} className="inline-flex min-h-11 items-center break-words font-semibold text-link underline underline-offset-4">{row.address || row.complaintId}</Link>
        <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
          <Badge tone={complaintStatusTone(row.status, row.archived)}>{complaintStatusLabel(row.status)}</Badge>
          {[row.miles === null ? '' : milesLabel(row.miles), row.address && row.complaintId, row.crossStreet && `Near ${row.crossStreet}`, row.dateReceived && `Received ${formatDay(row.dateReceived)}`].filter(Boolean).join(' · ')}
        </div>
      </div>
      {directions && (
        <Button asChild variant="outline" className="h-11">
          <a href={directions} onClick={directionsFromHere} target="_blank" rel="noopener noreferrer" aria-label={`Get directions to ${row.address || row.complaintId}`}>
            <Navigation className="mr-2 h-4 w-4" aria-hidden="true" />Get directions
          </a>
        </Button>
      )}
    </li>
  );
}

function ComplaintPins({ complaints, me, selected, onSelect }: { complaints: QueueMapComplaint[]; me: Place | null; selected: string[]; onSelect: (ids: string[]) => void }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<google.maps.Map | null>(null);
  const [failed, setFailed] = useState(false);
  const spots = useMemo(() => groupBySpot(complaints), [complaints]);
  const apiKey = import.meta.env.VITE_GOOGLEMAPS_API_KEY;

  useEffect(() => {
    if (!apiKey) { setFailed(true); return; }
    let mounted = true;
    new Loader({ apiKey, version: 'weekly' }).importLibrary('maps').then(({ Map }) => {
      if (mounted && containerRef.current) setMap(new Map(containerRef.current, { center: SF_CENTER, zoom: 12, mapTypeControl: false, streetViewControl: false, clickableIcons: false, gestureHandling: 'cooperative' }));
    }).catch(() => { if (mounted) setFailed(true); });
    return () => { mounted = false; };
  }, [apiKey]);

  useEffect(() => {
    if (!map) return;
    const shape = PIN_SVG_PATHS.complaints;
    const markers = spots.map(({ latitude, longitude, items }) => {
      const active = items.some(item => selected.includes(item.id));
      const marker = new google.maps.Marker({
        map,
        position: { lat: latitude, lng: longitude },
        title: items.length > 1 ? `${items.length} complaints at ${items[0].address}` : `${items[0].complaintId}: ${items[0].address}`,
        label: items.length > 1 ? { text: String(items.length), color: MAP_COLORS.stroke, fontSize: '11px', fontWeight: '600' } : undefined,
        zIndex: active ? 20 : 10,
        icon: {
          path: shape.mapPath,
          fillColor: active ? MAP_COLORS.high : MAP_COLORS.complaint,
          fillOpacity: 0.96,
          strokeColor: MAP_COLORS.stroke,
          strokeWeight: 2,
          scale: active ? 1.6 : 1.3,
          anchor: new google.maps.Point(shape.anchor[0], shape.anchor[1]),
          labelOrigin: new google.maps.Point(0, -13),
        },
      });
      marker.addListener('click', () => onSelect(items.map(item => item.id)));
      return marker;
    });
    return () => markers.forEach(marker => marker.setMap(null));
  }, [map, spots, selected, onSelect]);

  useEffect(() => {
    if (!map || !me) return;
    const marker = new google.maps.Marker({
      map,
      position: { lat: me.latitude, lng: me.longitude },
      title: 'You are here',
      zIndex: 30,
      icon: { path: google.maps.SymbolPath.CIRCLE, scale: 8, fillColor: ME_COLOR, fillOpacity: 1, strokeColor: MAP_COLORS.stroke, strokeWeight: 3 },
    });
    return () => marker.setMap(null);
  }, [map, me]);

  // Fits once for the complaints and once more when the location arrives, then leaves the map where it was moved to.
  const located = me !== null;
  useEffect(() => {
    if (!map) return;
    const nearMe = me && (!spots.length || spots.some(spot => milesBetween(me, spot) < NEARBY_MILES)) ? [me] : [];
    const places: Place[] = [...spots, ...nearMe];
    if (!places.length) return;
    if (places.length === 1) {
      map.setCenter({ lat: places[0].latitude, lng: places[0].longitude });
      map.setZoom(15);
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    places.forEach(place => bounds.extend({ lat: place.latitude, lng: place.longitude }));
    map.fitBounds(bounds, 48);
  }, [map, spots, located]); // eslint-disable-line react-hooks/exhaustive-deps

  if (failed) return <p className="border-b p-5 text-sm text-muted-foreground">The map can’t load right now. You can still get directions below.</p>;
  return <div ref={containerRef} role="region" aria-label="Map of complaints" className="h-[55vh] min-h-72 w-full border-b bg-muted/40" />;
}
