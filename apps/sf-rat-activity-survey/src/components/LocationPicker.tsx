import { useEffect, useRef, useState } from 'react';
import { Loader } from '@googlemaps/js-api-loader';
import { MapPin, Search } from 'lucide-react';
import { Input } from '@project/components/ui/input';

type Point = { latitude: number; longitude: number; address?: string; zipCode?: string };
type Props = { value?: { latitude?: number | null; longitude?: number | null }; onChange: (point: Point) => void };
type LatLngLike = { lat(): number; lng(): number };
type MapEventLike = { latLng?: LatLngLike | null };
type MapLike = { addListener: (event: string, handler: (event: MapEventLike) => void) => void; setCenter: (point: unknown) => void; setZoom: (zoom: number) => void };
type MarkerLike = { setPosition: (point: unknown) => void; addListener: (event: string, handler: (event: MapEventLike) => void) => void };
const SF_CENTER = { lat: 37.7749, lng: -122.4194 };

export function LocationPicker({ value, onChange }: Props) {
  const mapElement = useRef<HTMLDivElement>(null);
  const searchElement = useRef<HTMLInputElement>(null);
  const map = useRef<MapLike | null>(null);
  const marker = useRef<MarkerLike | null>(null);
  const onChangeRef = useRef(onChange);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  onChangeRef.current = onChange;
  const apiKey = import.meta.env.VITE_GOOGLEMAPS_API_KEY;

  useEffect(() => {
    if (!apiKey || !mapElement.current) {
      setLoading(false);
      setError('Google Maps is not available for this app.');
      return;
    }
    let mounted = true;
    const loader = new Loader({ apiKey, version: 'weekly' });
    loader.importLibrary('maps').then(async ({ Map }) => {
      if (!mounted || !mapElement.current) return;
      const start = value?.latitude != null && value.longitude != null ? { lat: value.latitude, lng: value.longitude } : SF_CENTER;
      const instance = new Map(mapElement.current, { center: start, zoom: value?.latitude != null ? 16 : 12, mapTypeControl: false, streetViewControl: false, fullscreenControl: true });
      map.current = instance;
      const mapsApi = (window as unknown as { google: { maps: { Marker: new (options: Record<string, unknown>) => MarkerLike } } }).google.maps;
      marker.current = new mapsApi.Marker({ map: instance, position: value?.latitude != null && value.longitude != null ? start : undefined, draggable: true });
      const commit = (lat: number, lng: number) => {
        marker.current?.setPosition({ lat, lng });
        onChangeRef.current({ latitude: lat, longitude: lng });
      };
      instance.addListener('click', event => {
        if (event.latLng) commit(event.latLng.lat(), event.latLng.lng());
      });
      marker.current.addListener('dragend', event => {
        if (event.latLng) commit(event.latLng.lat(), event.latLng.lng());
      });
      if (searchElement.current) {
        const places = await loader.importLibrary('places');
        if (!mounted || !searchElement.current) return;
        const autocomplete = new places.Autocomplete(searchElement.current, { fields: ['formatted_address', 'geometry', 'address_components'], componentRestrictions: { country: 'us' } });
        autocomplete.addListener('place_changed', () => {
          const place = autocomplete.getPlace();
          const point = place.geometry?.location;
          if (!point) return;
          instance.setCenter(point);
          instance.setZoom(17);
          marker.current?.setPosition(point);
          const zipCode = place.address_components?.find(part => part.types.includes('postal_code'))?.long_name;
          onChangeRef.current({ latitude: point.lat(), longitude: point.lng(), address: place.formatted_address, zipCode });
        });
      }
      setLoading(false);
    }).catch(error => {
      console.error('Google Maps failed to load.', error);
      if (mounted) { setLoading(false); setError('Could not load the map. You can still enter the address manually.'); }
    });
    return () => { mounted = false; };
  }, [apiKey]);

  useEffect(() => {
    if (value?.latitude == null || value.longitude == null || !map.current || !marker.current) return;
    const position = { lat: value.latitude, lng: value.longitude };
    marker.current.setPosition(position);
    map.current.setCenter(position);
  }, [value?.latitude, value?.longitude]);

  return (
    <div className="space-y-2">
      <label className="relative block">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input ref={searchElement} className="pl-9" placeholder="Search a San Francisco address" aria-label="Search a map address" />
      </label>
      <div className="relative h-64 overflow-hidden rounded-xl border bg-muted sm:h-72">
        <div ref={mapElement} className="h-full w-full" />
        {loading && <div className="absolute inset-0 grid place-items-center bg-background/75 text-sm text-muted-foreground">Loading map…</div>}
        {error && <div className="absolute inset-x-3 top-3 flex items-center gap-2 rounded-lg bg-background/95 px-3 py-2 text-xs text-muted-foreground"><MapPin className="h-4 w-4 shrink-0" />{error}</div>}
      </div>
      <p className="text-xs text-muted-foreground">Search for an address, or tap the map to place the pin. The coordinates are saved with this report.</p>
    </div>
  );
}
