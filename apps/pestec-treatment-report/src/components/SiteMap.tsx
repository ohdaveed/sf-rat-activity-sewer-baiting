import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader } from '@googlemaps/js-api-loader';
import { Navigation } from 'lucide-react';
import { Button } from '@project/components/ui/button';
import { Card } from '@project/components/ui/card';
import { NativeSelect } from '@project/components/ui/native-select';
import { complaintDirectionsUrl, directionsUrl, MAP_COLORS, pestPinUrl } from '../../../rat-complaint-reports/src/lib/map-pins';
import { DEFAULT_FILTERS, isOnMap, MAP_RANGES, pinsFor, statusLabel, visibleSites, type BaitingSite, type BaitingStatus, type MapFilters, type MapRange, type MapSites, type Site, type SitePin } from '../lib/activity-map';
import { formatDay } from '../lib/dates';
import { spotInWords } from '../../../rat-complaint-reports/src/lib/email-map';

const SF_CENTER = { lat: 37.7749, lng: -122.4194 };

/** A square, so it differs from the round mosquito pin by shape as well as color. The mark inside says the status. */
const BAITING_PINS: Record<BaitingStatus, { color: string; mark: string }> = {
  Waiting: { color: MAP_COLORS.complaint, mark: '<path d="M16 9v7l4.5 3" />' },
  Treated: { color: MAP_COLORS.low, mark: '<path d="M10 16.5l4 4 8-9" />' },
  'Could not treat': { color: '#4A5261', mark: '<path d="M11 11l10 10M21 11L11 21" />' },
};

function baitingPinUrl(status: BaitingStatus, { selected = false, total = 0 } = {}) {
  const { color, mark } = BAITING_PINS[status];
  const badge = total > 1 ? `<circle cx="26" cy="6" r="6" fill="${MAP_COLORS.brand}" stroke="#fff"/><text x="26" y="9.2" text-anchor="middle" font-family="Arial,sans-serif" font-size="9" font-weight="700" fill="#fff">${total > 9 ? '9+' : total}</text>` : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><rect x="4" y="4" width="24" height="24" rx="4" fill="${color}" stroke="${selected ? MAP_COLORS.brand : '#fff'}" stroke-width="${selected ? 4 : 2}"/><g fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${mark}</g>${badge}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** The most pressing status at a point wins the pin. */
const pinStatus = (sites: readonly Site[]): BaitingStatus => {
  const found = sites.flatMap(site => (site.kind === 'baiting' ? [site.status] : []));
  return found.includes('Waiting') ? 'Waiting' : found.includes('Could not treat') ? 'Could not treat' : 'Treated';
};

const siteName = (site: Site) => (site.kind === 'mosquito' ? `${site.found}, ${site.address}` : `${site.requestNumber}, ${statusLabel(site).toLowerCase()}, ${site.address}`);

export function SiteMap({ sites }: { sites: MapSites }) {
  const [filters, setFilters] = useState<MapFilters>(DEFAULT_FILTERS);
  const [selected, setSelected] = useState<string[]>([]);
  const picks = useRef<HTMLHeadingElement>(null);
  const shown = useMemo(() => visibleSites(sites, filters), [sites, filters]);
  const pins = useMemo(() => pinsFor(shown), [shown]);
  const counts = useMemo(() => {
    const all = visibleSites(sites, { ...filters, mosquito: true, baiting: true });
    return { mosquito: all.filter(site => site.kind === 'mosquito').length, baiting: all.filter(site => site.kind === 'baiting').length };
  }, [sites, filters]);
  const picked = shown.filter(site => selected.includes(site.id));
  const others = shown.filter(site => !selected.includes(site.id));
  const offMap = shown.filter(site => !isOnMap(site)).length;
  const change = (next: Partial<MapFilters>) => setFilters(current => ({ ...current, ...next }));

  // Moves focus to what was picked, so a keyboard or screen reader user isn't left on the pin.
  useEffect(() => { if (selected.length) picks.current?.focus({ preventScroll: true }); }, [selected]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Mosquito larvae and baiting sites</h1>
        <p className="mt-1 text-sm text-muted-foreground">Public catch basins where DPH found mosquito larvae or pupae, and sites DPH asked you to bait.</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <KindToggle icon={pestPinUrl('Mosquitoes')} label="Mosquito larvae" count={counts.mosquito} on={filters.mosquito} onToggle={() => change({ mosquito: !filters.mosquito })} />
        <KindToggle icon={baitingPinUrl('Waiting')} label="Baiting requests" count={counts.baiting} on={filters.baiting} onToggle={() => change({ baiting: !filters.baiting })} />
        <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
          <span>Dates</span>
          <NativeSelect value={filters.range} onChange={event => change({ range: event.target.value as MapRange })} className="w-auto">
            {Object.entries(MAP_RANGES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </NativeSelect>
        </label>
      </div>

      <Card className="overflow-hidden">
        <PinMap pins={pins} selected={selected} onSelect={setSelected} />
        <ul aria-label="Map key" className="flex flex-wrap gap-x-4 gap-y-2 border-b px-4 py-3 text-sm">
          <KeyItem icon={pestPinUrl('Mosquitoes')} label="Mosquito larvae" />
          <KeyItem icon={pestPinUrl('Mosquitoes', { count: 2 })} label="Repeat catch basin, times found" />
          {(Object.keys(BAITING_PINS) as BaitingStatus[]).map(status => <KeyItem key={status} icon={baitingPinUrl(status)} label={status === 'Waiting' ? 'Waiting for bait' : status} />)}
        </ul>
        <div className="space-y-1 border-b px-4 py-3 text-sm text-muted-foreground" aria-live="polite">
          <p>{shown.length === 1 ? '1 site' : `${shown.length} sites`}. Baiting requests still waiting show for every date range.</p>
          {offMap > 0 && <p>{offMap === 1 ? '1 site has' : `${offMap} sites have`} no map pin and {offMap === 1 ? 'is' : 'are'} only in the list.</p>}
          {sites.capped && <p>Only the first 2,000 baiting requests are included.</p>}
        </div>
        {picked.length > 0 && (
          <section className="border-b bg-secondary/60">
            <div className="flex items-center justify-between gap-3 px-4 pt-2">
              <h2 ref={picks} tabIndex={-1} className="text-base font-semibold outline-none">Selected on the map</h2>
              <Button type="button" variant="ghost" className="h-11" onClick={() => setSelected([])}>Clear</Button>
            </div>
            <ul className="divide-y">{picked.map(site => <SiteRow key={site.id} site={site} />)}</ul>
          </section>
        )}
        {others.length > 0 && <><h2 className="sr-only">{picked.length ? 'Other sites' : 'Sites'}</h2><ul className="divide-y">{others.map(site => <SiteRow key={site.id} site={site} />)}</ul></>}
        {!shown.length && <p className="p-5 text-sm text-muted-foreground">{filters.mosquito || filters.baiting ? 'No sites in this date range.' : 'Turn on mosquito larvae or baiting requests to see sites.'}</p>}
      </Card>
    </div>
  );
}

const Pin = ({ src }: { src: string }) => <img src={src} alt="" width={24} height={24} className="h-6 w-6 shrink-0" />;
const KeyItem = ({ icon, label }: { icon: string; label: string }) => <li className="flex items-center gap-2"><Pin src={icon} />{label}</li>;

function KindToggle({ icon, label, count, on, onToggle }: { icon: string; label: string; count: number; on: boolean; onToggle: () => void }) {
  return (
    <Button type="button" variant="outline" aria-pressed={on} onClick={onToggle} className={`h-11 gap-2 ${on ? 'border-primary bg-secondary text-secondary-foreground' : 'text-muted-foreground'}`}>
      <Pin src={icon} />{label} ({count}){!on && <span className="text-xs">hidden</span>}
    </Button>
  );
}

const directionsTo = (place: { address: string; latitude: number | null; longitude: number | null }) =>
  (place.latitude !== null && place.longitude !== null ? directionsUrl(place.latitude, place.longitude) : complaintDirectionsUrl({ ...place, zipCode: '' }));

function Directions({ place, name }: { place: { address: string; latitude: number | null; longitude: number | null }; name: string }) {
  const url = directionsTo(place);
  if (!url) return null;
  return (
    <Button asChild variant="outline" className="h-11">
      <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`Get directions to ${name}`}><Navigation className="mr-2 h-4 w-4" aria-hidden="true" />Get directions</a>
    </Button>
  );
}

function SiteRow({ site }: { site: Site }) {
  const mosquito = site.kind === 'mosquito';
  const facts = [
    mosquito ? `Seen ${formatDay(site.day)}` : site.sentDay && `Sent ${formatDay(site.sentDay)}`,
    !mosquito && site.dueBy && `Please treat by ${formatDay(site.dueBy)}`,
    site.level && `${mosquito ? 'Mosquito' : 'Rodent'} level: ${site.level}`,
  ].filter(Boolean).join(' · ');
  return (
    <li className="space-y-2 px-4 py-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 basis-56 gap-3">
          <Pin src={mosquito ? pestPinUrl('Mosquitoes', { count: site.times }) : baitingPinUrl(site.status)} />
          <div className="min-w-0 space-y-0.5">
            <h3 className="break-words text-base font-semibold">{site.address || 'Address not recorded'}</h3>
            <p className="font-medium">{mosquito ? `${site.found} in a catch basin` : `Baiting request: ${statusLabel(site).toLowerCase()}`}</p>
            {site.exactSpot && <p>{spotInWords(site.exactSpot)}</p>}
            {mosquito && site.times > 0 && <p className="font-medium text-destructive">Repeat catch basin: found {site.times} times in 12 months</p>}
            {!mosquito && <p>{site.requestNumber}{site.found && ` · Found: ${site.found}`}</p>}
            {!mosquito && site.instruction && <p>{site.instruction}.</p>}
            <p className="text-muted-foreground">{facts}</p>
          </div>
        </div>
        {(mosquito || site.places.length === 0) && <Directions place={site} name={site.address || siteName(site)} />}
      </div>
      {!mosquito && site.places.length > 0 && <TreatList places={site.places} />}
    </li>
  );
}

function TreatList({ places }: { places: BaitingSite['places'] }) {
  return (
    <ul className="space-y-2 pl-9">
      {places.map((place, index) => {
        const name = [place.treat, spotInWords(place.exactSpot)].filter(Boolean).join(', ');
        return (
          <li key={index} className="flex flex-wrap items-center justify-between gap-2">
            <span className="min-w-0 flex-1 basis-48"><span className="font-medium">Treat: {name}</span><span className="block text-muted-foreground">{place.address}</span></span>
            <Directions place={place} name={`${name}, ${place.address}`} />
          </li>
        );
      })}
    </ul>
  );
}

function PinMap({ pins, selected, onSelect }: { pins: SitePin[]; selected: string[]; onSelect: (ids: string[]) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<google.maps.Map | null>(null);
  const [failed, setFailed] = useState(false);
  const apiKey = import.meta.env.VITE_GOOGLEMAPS_API_KEY;

  useEffect(() => {
    if (!apiKey) { setFailed(true); return; }
    let mounted = true;
    const fail = () => { if (mounted) setFailed(true); };
    // Google calls this when it refuses the key for this address. The map would otherwise stay up as a gray error box.
    const page = window as unknown as { gm_authFailure?: () => void };
    page.gm_authFailure = fail;
    new Loader({ apiKey, version: 'weekly' }).importLibrary('maps').then(({ Map: GoogleMap }) => {
      if (mounted && container.current) setMap(new GoogleMap(container.current, { center: SF_CENTER, zoom: 12, mapTypeControl: false, streetViewControl: false, clickableIcons: false, gestureHandling: 'cooperative' }));
    }).catch(fail);
    return () => { mounted = false; delete page.gm_authFailure; };
  }, [apiKey]);

  useEffect(() => {
    if (!map) return;
    const taken = new Set(pins.map(pin => pin.key));
    const markers = pins.map(pin => {
      const active = pin.sites.some(site => selected.includes(site.id));
      const mosquito = pin.kind === 'mosquito';
      const times = Math.max(0, ...pin.sites.map(site => (site.kind === 'mosquito' ? site.times : 0)));
      // At a point with both kinds, the two pins sit side by side.
      const shared = taken.has(pin.key.replace(/^\w+/, mosquito ? 'baiting' : 'mosquito'));
      const marker = new google.maps.Marker({
        map,
        position: { lat: pin.latitude, lng: pin.longitude },
        title: pin.sites.length > 1 ? `${pin.sites.length} ${mosquito ? 'mosquito findings' : 'baiting requests'} here` : siteName(pin.sites[0]!),
        zIndex: active ? 30 : !mosquito && pinStatus(pin.sites) === 'Waiting' ? 20 : 10,
        icon: {
          url: mosquito ? pestPinUrl('Mosquitoes', { count: times, ring: active ? MAP_COLORS.selectedStroke : undefined }) : baitingPinUrl(pinStatus(pin.sites), { selected: active, total: pin.sites.length }),
          scaledSize: new google.maps.Size(active ? 40 : 32, active ? 40 : 32),
          anchor: new google.maps.Point((active ? 20 : 16) + (shared ? (mosquito ? 16 : -16) : 0), active ? 20 : 16),
        },
      });
      marker.addListener('click', () => onSelect(pin.sites.map(site => site.id)));
      return marker;
    });
    return () => markers.forEach(marker => marker.setMap(null));
  }, [map, pins, selected, onSelect]);

  useEffect(() => {
    if (!map || !pins.length) return;
    if (pins.length === 1) {
      map.setCenter({ lat: pins[0]!.latitude, lng: pins[0]!.longitude });
      map.setZoom(16);
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    pins.forEach(pin => bounds.extend({ lat: pin.latitude, lng: pin.longitude }));
    map.fitBounds(bounds, 48);
  }, [map, pins]);

  if (failed) return <p role="status" className="border-b p-5 text-sm">The map can’t load right now. Every site is in the list below, with directions.</p>;
  return <div ref={container} role="region" aria-label="Map of mosquito larvae and baiting sites" className="h-[55vh] min-h-72 w-full border-b bg-muted/40" />;
}
