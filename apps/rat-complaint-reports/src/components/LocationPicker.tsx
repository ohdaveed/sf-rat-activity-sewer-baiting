import { useEffect, useRef, useState } from 'react';
import { Loader } from '@googlemaps/js-api-loader';
import { MapPin, Search } from 'lucide-react';
import { Input } from '@project/components/ui/input';

type LocationType = 'Residential' | 'Business' | 'Park' | 'City Owned Property' | 'Street / Sidewalk' | 'Other';
export type PickedPoint = {
  latitude: number;
  longitude: number;
  address?: string;
  street?: string;
  crossStreet?: string;
  zipCode?: string;
  facilityName: string;
  facilityContactPhone: string;
  facilityWebsite: string;
  locationType: LocationType;
};
export type MapPinItem = { id: string; label: string; latitude: number; longitude: number };
type Props = {
  value?: { latitude?: number | null; longitude?: number | null };
  /** The single pin was placed or moved. Not used with `pins`. */
  onChange?: (point: PickedPoint) => void;
  /** Shows several numbered pins instead of one. */
  pins?: MapPinItem[];
  /** The map was tapped or an address chosen. Returns the new pin's id. Called before the address is looked up. */
  onPinAdd?: (latitude: number, longitude: number) => string;
  onPinMove?: (id: string, latitude: number, longitude: number) => void;
  /** The address for a pin was found. */
  onPinDescribe?: (id: string, point: PickedPoint) => void;
  /** Where the map opens when there is no pin yet. */
  center?: { latitude?: number | null; longitude?: number | null };
  /** Filled with a function that looks up the address for a GPS position, or null while the map isn't loaded. */
  lookupRef?: { current: ((latitude: number, longitude: number) => Promise<PickedPoint>) | null };
  hint?: string;
};
type LatLngLike = { lat(): number; lng(): number };
type MapEventLike = { latLng?: LatLngLike | null };
type MapLike = { addListener: (event: string, handler: (event: MapEventLike) => void) => void; setCenter: (point: unknown) => void; setZoom: (zoom: number) => void };
type MarkerLike = { setMap: (map: MapLike | null) => void; setPosition: (point: unknown) => void; addListener: (event: string, handler: (event: MapEventLike) => void) => void };
type AddressComponent = { long_name: string; types: string[] };
type GeocodeResult = { address_components?: AddressComponent[]; types?: string[]; formatted_address?: string; place_id?: string };
type GeocoderLike = { geocode: (request: { location: unknown }) => Promise<{ results: GeocodeResult[] }> };
type PlaceDetailsLike = { name?: string; formatted_phone_number?: string; website?: string };
type PlacesServiceLike = { getDetails: (request: { placeId: string; fields: string[] }, callback: (place: PlaceDetailsLike | null) => void) => void };
const SF_CENTER = { lat: 37.7749, lng: -122.4194 };
const BUSINESS_TYPES = ['establishment', 'point_of_interest', 'store', 'restaurant', 'food', 'shopping_mall', 'department_store', 'bank', 'hospital', 'school', 'university', 'lodging', 'museum'];

function streetFields(components: AddressComponent[] = [], resultTypes: string[] = []) {
  const routes = components.filter(component => component.types.includes('route')).map(component => component.long_name);
  const streetNumber = components.find(component => component.types.includes('street_number'))?.long_name;
  const intersection = resultTypes.includes('intersection') || routes.length > 1;
  const address = routes[0] ? `${!intersection && streetNumber ? `${streetNumber} ` : ''}${routes[0]}` : '';
  const crossStreet = intersection ? routes[1] ?? '' : '';
  const zipCode = components.find(component => component.types.includes('postal_code'))?.long_name ?? '';
  return { address, street: routes[0] ?? '', crossStreet, zipCode };
}

function businessResult(results: GeocodeResult[]) {
  return results.find(result => result.place_id && result.types?.some(type => BUSINESS_TYPES.includes(type)));
}

function isCityOwnerProperty(types: string[] = [], placeName = '') {
  const cityOwnerTypes = ['athletic_field', 'sports_complex', 'recreational_area', 'school', 'university', 'primary_school', 'secondary_school', 'preschool'];
  const recreationFieldName = /\b(?:playing\s+fields?|playfields?|recreation(?:al)?\s+fields?|athletic\s+fields?|sports?\s+fields?|(?:soccer|baseball|softball|football|cricket|lacrosse|rugby)\s+fields?)\b/i;
  const schoolName = /\b(?:school|academy|university|college)\b/i;
  return types.some(type => cityOwnerTypes.includes(type)) || recreationFieldName.test(placeName) || schoolName.test(placeName);
}

function locationTypeForTypes(types: string[] = [], placeName = ''): LocationType {
  if (isCityOwnerProperty(types, placeName)) return 'City Owned Property';
  if (types.includes('park') || types.includes('campground') || /\bpark$/i.test(placeName.trim())) return 'Park';
  if (types.some(type => BUSINESS_TYPES.includes(type))) return 'Business';
  if (types.includes('route') || types.includes('intersection')) return 'Street / Sidewalk';
  return 'Residential';
}

/** A street address ("123 College Ave") is not a place name, so only a place's own result is checked by name. */
const placeNameOf = (result: GeocodeResult | undefined) =>
  (result?.types?.some(type => type === 'establishment' || type === 'point_of_interest') ? result.formatted_address : '');

function locationTypeFor(results: GeocodeResult[]): LocationType {
  if (results.some(result => isCityOwnerProperty(result.types, placeNameOf(result)))) return 'City Owned Property';
  if (results.some(result => result.types?.some(type => type === 'park' || type === 'campground'))) return 'Park';
  if (businessResult(results)) return 'Business';
  if (results.some(result => result.types?.some(type => type === 'route' || type === 'intersection'))) return 'Street / Sidewalk';
  return locationTypeForTypes(results[0]?.types, placeNameOf(results[0]));
}

function getPlaceDetails(service: PlacesServiceLike, placeId: string) {
  return new Promise<PlaceDetailsLike | null>(resolve => {
    service.getDetails({ placeId, fields: ['name', 'formatted_phone_number', 'website'] }, resolve);
  });
}

export function LocationPicker({ value, onChange, pins, onPinAdd, onPinMove, onPinDescribe, center, lookupRef, hint }: Props) {
  const multiple = pins !== undefined;
  const mapElement = useRef<HTMLDivElement>(null);
  const searchElement = useRef<HTMLInputElement>(null);
  const map = useRef<MapLike | null>(null);
  const marker = useRef<MarkerLike | null>(null);
  const onChangeRef = useRef(onChange);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  onChangeRef.current = onChange;
  const pinHandlers = useRef({ onPinAdd, onPinMove, onPinDescribe });
  pinHandlers.current = { onPinAdd, onPinMove, onPinDescribe };
  const describeRef = useRef<((latitude: number, longitude: number) => Promise<PickedPoint>) | null>(null);
  const apiKey = import.meta.env.VITE_GOOGLEMAPS_API_KEY;

  useEffect(() => {
    if (!apiKey || !mapElement.current) {
      setLoading(false);
      setError('Google Maps is not available for this app.');
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setLoading(false);
      setError('Offline mode: map tiles need a connection. Use phone GPS or enter the location below.');
      return;
    }
    let mounted = true;
    let selectionSequence = 0;
    const loader = new Loader({ apiKey, version: 'weekly' });
    loader.importLibrary('maps').then(async ({ Map }) => {
      if (!mounted || !mapElement.current) return;
      const open = value?.latitude != null && value.longitude != null ? value : pins?.[0] ?? center;
      const start = open?.latitude != null && open.longitude != null ? { lat: open.latitude, lng: open.longitude } : SF_CENTER;
      const instance = new Map(mapElement.current, { center: start, zoom: start !== SF_CENTER ? 17 : 12, mapTypeControl: false, streetViewControl: false, fullscreenControl: true });
      map.current = instance;
      const mapsApi = (window as unknown as { google: { maps: { Marker: new (options: Record<string, unknown>) => MarkerLike } } }).google.maps;
      const [{ Geocoder }, places] = await Promise.all([loader.importLibrary('geocoding'), loader.importLibrary('places')]);
      if (!mounted) return;
      const geocoder = new Geocoder() as GeocoderLike;
      const placesService = new places.PlacesService(instance) as unknown as PlacesServiceLike;
      if (!multiple) marker.current = new mapsApi.Marker({ map: instance, position: value?.latitude != null && value.longitude != null ? start : undefined, draggable: true });
      const describe = async (lat: number, lng: number): Promise<PickedPoint> => {
        let streets: { address: string; street: string; crossStreet: string; zipCode: string } = { address: '', street: '', crossStreet: '', zipCode: '' };
        let locationType: LocationType = 'Residential';
        let facilityName = '';
        let facilityContactPhone = '';
        let facilityWebsite = '';
        try {
          const response = await geocoder.geocode({ location: { lat, lng } });
          const results = response.results;
          const streetResult = results.find(item => item.types?.includes('intersection'))
            ?? results.find(item => item.address_components?.some(component => component.types.includes('route')))
            ?? results[0];
          const business = businessResult(results);
          streets = streetFields(streetResult?.address_components, streetResult?.types);
          locationType = locationTypeFor(results);
          if (business?.place_id) {
            const details = await getPlaceDetails(placesService, business.place_id);
            facilityName = details?.name ?? '';
            facilityContactPhone = details?.formatted_phone_number ?? '';
            facilityWebsite = details?.website ?? '';
            locationType = locationTypeForTypes(business.types ?? [], facilityName);
          }
        } catch (lookupError) {
          console.warn('Could not look up details for the selected map point.', lookupError);
        }
        return { latitude: lat, longitude: lng, ...streets, locationType, facilityName, facilityContactPhone, facilityWebsite };
      };
      describeRef.current = describe;
      if (lookupRef) lookupRef.current = (lat, lng) => {
        instance.setCenter({ lat, lng });
        instance.setZoom(18);
        return describe(lat, lng);
      };
      const commit = async (lat: number, lng: number) => {
        if (multiple) {
          const id = pinHandlers.current.onPinAdd?.(lat, lng);
          if (id) pinHandlers.current.onPinDescribe?.(id, await describe(lat, lng));
          return;
        }
        marker.current?.setPosition({ lat, lng });
        const sequence = ++selectionSequence;
        const point = await describe(lat, lng);
        if (mounted && sequence === selectionSequence) onChangeRef.current?.(point);
      };
      instance.addListener('click', event => {
        if (event.latLng) void commit(event.latLng.lat(), event.latLng.lng());
      });
      marker.current?.addListener('dragend', event => {
        if (event.latLng) void commit(event.latLng.lat(), event.latLng.lng());
      });
      if (searchElement.current) {
        const autocomplete = new places.Autocomplete(searchElement.current, { fields: ['name', 'formatted_address', 'formatted_phone_number', 'website', 'geometry', 'address_components', 'types'], componentRestrictions: { country: 'us' } });
        autocomplete.addListener('place_changed', () => {
          const place = autocomplete.getPlace();
          const point = place.geometry?.location;
          if (!point) return;
          selectionSequence += 1;
          instance.setCenter(point);
          instance.setZoom(17);
          marker.current?.setPosition(point);
          const streets = streetFields(place.address_components, place.types ?? []);
          const found: PickedPoint = { latitude: point.lat(), longitude: point.lng(), address: streets.address || place.formatted_address, street: streets.street, crossStreet: streets.crossStreet, zipCode: streets.zipCode, facilityName: place.name ?? '', facilityContactPhone: place.formatted_phone_number ?? '', facilityWebsite: place.website ?? '', locationType: locationTypeForTypes(place.types ?? [], place.name ?? '') };
          if (multiple) {
            const id = pinHandlers.current.onPinAdd?.(found.latitude, found.longitude);
            if (id) pinHandlers.current.onPinDescribe?.(id, found);
          } else {
            onChangeRef.current?.(found);
          }
        });
      }
      setLoading(false);
    }).catch(error => {
      console.error('Google Maps failed to load.', error);
      if (mounted) { setLoading(false); setError('Could not load the map. You can still enter the address manually.'); }
    });
    return () => {
      mounted = false;
      describeRef.current = null;
      if (lookupRef) lookupRef.current = null;
    };
  }, [apiKey]);

  const pinKey = pins?.map(pin => `${pin.id}:${pin.label}:${pin.latitude}:${pin.longitude}`).join('|');
  useEffect(() => {
    if (!pins || loading || !map.current) return;
    const mapsApi = (window as unknown as { google: { maps: { Marker: new (options: Record<string, unknown>) => MarkerLike } } }).google.maps;
    const markers = pins.map(pin => {
      const item = new mapsApi.Marker({
        map: map.current,
        position: { lat: pin.latitude, lng: pin.longitude },
        draggable: true,
        title: `Pin ${pin.label}`,
        label: { text: pin.label, color: 'white', fontWeight: '600' },
      });
      item.addListener('dragend', event => {
        const { latLng } = event;
        if (!latLng) return;
        pinHandlers.current.onPinMove?.(pin.id, latLng.lat(), latLng.lng());
        void describeRef.current?.(latLng.lat(), latLng.lng()).then(point => pinHandlers.current.onPinDescribe?.(pin.id, point));
      });
      return item;
    });
    return () => markers.forEach(item => item.setMap(null));
  }, [pinKey, loading]);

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
        <Input ref={searchElement} className="h-11 pl-9" placeholder="Search a San Francisco address" aria-label="Search a map address" />
      </label>
      <div className="relative h-64 overflow-hidden rounded-xl border bg-muted sm:h-72">
        <div ref={mapElement} className="h-full w-full" />
        {loading && <div className="absolute inset-0 grid place-items-center bg-background/75 text-sm text-muted-foreground">Loading map…</div>}
        {error && <div className="absolute inset-x-3 top-3 flex items-center gap-2 rounded-lg bg-background/95 px-3 py-2 text-xs text-muted-foreground"><MapPin className="h-4 w-4 shrink-0" />{error}</div>}
      </div>
      <p className="text-xs text-muted-foreground">{hint ?? 'Search for an address, or tap the map to place the pin. The nearest cross street is filled in from the city’s street list.'}</p>
    </div>
  );
}
