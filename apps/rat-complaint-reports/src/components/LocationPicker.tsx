import { useEffect, useRef, useState } from 'react';
import { Loader } from '@googlemaps/js-api-loader';
import { MapPin } from 'lucide-react';
import { toast } from 'sonner';
import { SearchBar } from '@project/components/ui/search-bar';
import { isInSf, OUTSIDE_SF } from '../lib/sf-bounds';
import { MAP_COLORS } from '../lib/map-pins';
import { findPhone, PICKER_BLOCK_ZOOM, pickerAutoTarget, type NearMePlace } from '../lib/map-start';
import { BUSINESS_TYPES, isCityOwnerProperty, isNamedPlace, locationTypeForTypes, type LocationType } from '../lib/place-type';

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
export type MapPinItem = { id: string; label: string; latitude: number; longitude: number; /** Can't be dragged. */ locked?: boolean };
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
  /** Zooms to block level around the user in San Francisco when opening with no pin or center. Never drops a pin. */
  autoLocate?: boolean;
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

/** Only a place's own result is checked by name: see isNamedPlace. */
const placeNameOf = (result: GeocodeResult | undefined) => (isNamedPlace(result?.types) ? result?.formatted_address : '');

function locationTypeFor(results: GeocodeResult[]): LocationType {
  if (results.some(result => isCityOwnerProperty(result.types, placeNameOf(result)))) return 'City Owned Property';
  if (results.some(result => result.types?.some(type => type === 'park' || type === 'campground'))) return 'Park';
  if (businessResult(results)) return 'Business';
  if (results.some(result => result.types?.some(type => type === 'route' || type === 'intersection'))) return 'Street / Sidewalk';
  return locationTypeForTypes(results[0]?.types, placeNameOf(results[0]));
}

/** Says so when the point is outside the city, where no pin can go. */
function refused(latitude: number, longitude: number) {
  if (isInSf(latitude, longitude)) return false;
  toast.error(OUTSIDE_SF, { id: 'outside-sf' });
  return true;
}

/** Runs once when signal returns. Returns a way to stop waiting. A map that already loaded never waits, so a dropped signal can't reload it. */
function whenBackOnline(run: () => void) {
  window.addEventListener('online', run, { once: true });
  return () => window.removeEventListener('online', run);
}

function getPlaceDetails(service: PlacesServiceLike, placeId: string) {
  return new Promise<PlaceDetailsLike | null>(resolve => {
    service.getDetails({ placeId, fields: ['name', 'formatted_phone_number', 'website'] }, resolve);
  });
}

export function LocationPicker({ value, onChange, pins, onPinAdd, onPinMove, onPinDescribe, center, autoLocate = false, lookupRef, hint }: Props) {
  const multiple = pins !== undefined;
  const mapElement = useRef<HTMLDivElement>(null);
  const searchElement = useRef<HTMLInputElement>(null);
  const map = useRef<MapLike | null>(null);
  const marker = useRef<MarkerLike | null>(null);
  const onChangeRef = useRef(onChange);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  /** Goes up when signal returns to a page that opened without it, so the map loads then. */
  const [attempt, setAttempt] = useState(0);
  onChangeRef.current = onChange;
  const valueRef = useRef(value);
  valueRef.current = value;
  const pinsRef = useRef(pins);
  pinsRef.current = pins;
  const centerRef = useRef(center);
  centerRef.current = center;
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
      setError('No map without signal. It will load when you’re back online. Until then, use your phone’s location.');
      return whenBackOnline(() => setAttempt(count => count + 1));
    }
    setLoading(true);
    setError('');
    let mounted = true;
    let selectionSequence = 0;
    let userMoved = false;
    let earlyPlace: NearMePlace | null = null;
    let meMarker: MarkerLike | null = null;
    const phonePromise = autoLocate ? findPhone() : null;
    if (phonePromise) {
      void phonePromise.then(result => {
        if (result.ok) earlyPlace = result.place;
      });
    }
    const hasPointNow = () =>
      (valueRef.current?.latitude != null && valueRef.current.longitude != null)
      || Boolean(pinsRef.current?.length)
      || (centerRef.current?.latitude != null && centerRef.current.longitude != null);
    const loader = new Loader({ apiKey, version: 'weekly' });
    loader.importLibrary('maps').then(async ({ Map }) => {
      if (!mounted || !mapElement.current) return;
      const open = valueRef.current?.latitude != null && valueRef.current.longitude != null
        ? valueRef.current
        : pinsRef.current?.[0] ?? centerRef.current;
      const initialAuto = !hasPointNow() && !userMoved && earlyPlace ? earlyPlace : null;
      const start = open?.latitude != null && open.longitude != null
        ? { lat: open.latitude, lng: open.longitude }
        : initialAuto ?? SF_CENTER;
      const instance = new Map(mapElement.current, { center: start, zoom: start !== SF_CENTER ? PICKER_BLOCK_ZOOM : 12, mapTypeControl: false, streetViewControl: false, fullscreenControl: true });
      map.current = instance;
      const mapsApi = (window as unknown as {
        google: {
          maps: {
            Marker: new (options: Record<string, unknown>) => MarkerLike;
            SymbolPath?: { CIRCLE: unknown };
            event?: { addListenerOnce: (target: unknown, eventName: string, handler: () => void) => void };
          };
        };
      }).google.maps;
      instance.addListener('dragstart', () => { userMoved = true; });
      if (mapsApi.event?.addListenerOnce) {
        // Ignore zoom events fired during initial map setup.
        mapsApi.event.addListenerOnce(instance, 'idle', () => {
          instance.addListener('zoom_changed', () => { userMoved = true; });
        });
      }
      if (phonePromise) {
        void phonePromise.then(result => {
          if (!mounted) return;
          if (result.ok && mapsApi.SymbolPath) {
            meMarker?.setMap(null);
            meMarker = new mapsApi.Marker({
              map: instance,
              position: result.place,
              title: 'You are here',
              clickable: false,
              zIndex: 3000,
              icon: {
                path: mapsApi.SymbolPath.CIRCLE,
                scale: 7,
                fillColor: MAP_COLORS.me,
                fillOpacity: 1,
                strokeColor: MAP_COLORS.stroke,
                strokeWeight: 2.5,
              },
            });
          }
          const target = pickerAutoTarget({ autoLocate, hasInitialPoint: hasPointNow(), userMoved, result });
          if (target && (!initialAuto || target.lat !== initialAuto.lat || target.lng !== initialAuto.lng)) {
            instance.setCenter(target);
            instance.setZoom(PICKER_BLOCK_ZOOM);
          }
        });
      }
      const [{ Geocoder }, places] = await Promise.all([loader.importLibrary('geocoding'), loader.importLibrary('places')]);
      if (!mounted) return;
      const geocoder = new Geocoder() as GeocoderLike;
      const placesService = new places.PlacesService(instance) as unknown as PlacesServiceLike;
      if (!multiple) marker.current = new mapsApi.Marker({ map: instance, position: valueRef.current?.latitude != null && valueRef.current.longitude != null ? start : undefined, draggable: true });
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
        userMoved = true;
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
        userMoved = true;
        if (event.latLng && !refused(event.latLng.lat(), event.latLng.lng())) void commit(event.latLng.lat(), event.latLng.lng());
      });
      marker.current?.addListener('dragend', event => {
        if (!event.latLng) return;
        if (!refused(event.latLng.lat(), event.latLng.lng())) return void commit(event.latLng.lat(), event.latLng.lng());
        const { latitude, longitude } = valueRef.current ?? {};
        if (latitude != null && longitude != null) marker.current?.setPosition({ lat: latitude, lng: longitude });
      });
      if (searchElement.current) {
        const autocomplete = new places.Autocomplete(searchElement.current, { fields: ['name', 'formatted_address', 'formatted_phone_number', 'website', 'geometry', 'address_components', 'types'], componentRestrictions: { country: 'us' } });
        autocomplete.addListener('place_changed', () => {
          const place = autocomplete.getPlace();
          const point = place.geometry?.location;
          if (!point || refused(point.lat(), point.lng())) return;
          userMoved = true;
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
      if (mounted) { setLoading(false); setError(pins ? 'Could not load the map. Tap Use my location, then check the pin’s address.' : 'Could not load the map. You can still enter the address manually.'); }
    });
    return () => {
      mounted = false;
      meMarker?.setMap(null);
      describeRef.current = null;
      if (lookupRef) lookupRef.current = null;
    };
  }, [apiKey, attempt]);

  const pinKey = pins?.map(pin => `${pin.id}:${pin.label}:${pin.latitude}:${pin.longitude}:${pin.locked ?? false}`).join('|');
  useEffect(() => {
    if (!pins || loading || !map.current) return;
    const mapsApi = (window as unknown as { google: { maps: { Marker: new (options: Record<string, unknown>) => MarkerLike } } }).google.maps;
    const markers = pins.map(pin => {
      const item = new mapsApi.Marker({
        map: map.current,
        position: { lat: pin.latitude, lng: pin.longitude },
        draggable: !pin.locked,
        title: `Pin ${pin.label}`,
        label: { text: pin.label, color: 'white', fontWeight: '600' },
      });
      item.addListener('dragend', event => {
        const { latLng } = event;
        if (!latLng) return;
        if (refused(latLng.lat(), latLng.lng())) return item.setPosition({ lat: pin.latitude, lng: pin.longitude });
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
      <SearchBar ref={searchElement} placeholder="Search a San Francisco address" aria-label="Search a map address" />
      <div className="relative h-64 overflow-hidden rounded-xl border bg-muted sm:h-72">
        <div ref={mapElement} className="h-full w-full" />
        {loading && <div className="absolute inset-0 grid place-items-center bg-background/75 text-sm text-muted-foreground">Loading map…</div>}
        {error && <div className="absolute inset-x-3 top-3 flex items-center gap-2 rounded-lg bg-background/95 px-3 py-2 text-xs text-muted-foreground"><MapPin className="h-4 w-4 shrink-0" />{error}</div>}
      </div>
      <p className="text-xs text-muted-foreground">{hint ?? 'Search for an address, or tap the map to place the pin. The nearest cross street is filled in from the city’s street list.'}</p>
    </div>
  );
}
