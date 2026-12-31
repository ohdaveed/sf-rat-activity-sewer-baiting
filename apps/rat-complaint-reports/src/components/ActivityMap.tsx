import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { Loader } from '@googlemaps/js-api-loader';
import { useMinWidth } from './complaint-section';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ExternalLink,
  History,
  ListTodo,
  Locate,
  LocateFixed,
  MapPin,
  Navigation,
  RotateCcw,
  X,
  Target,
} from 'lucide-react';
import { Loading } from '@project/components/ui/loading';
import { FilterChip } from '@project/components/ui/filter-chip';
import { SegmentedButtons } from '@project/components/ui/segmented-buttons';
import { Banner } from '@project/components/ui/banner';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { Card } from '@project/components/ui/card';
import { SearchBar } from '@project/components/ui/search-bar';
import { Skeleton } from '@project/components/ui/skeleton';
import { FieldError } from '@project/components/ui/text-field';
import { Disclosure } from '@project/components/ui/disclosure';
import { treatmentPointLabel } from '../lib/locations';
import { idText } from '../lib/structure-ids';
import { formatDay } from '../lib/dates';
import { AddressLink, addressLinkClass } from './AddressLink';
import { FilterSelect } from './FilterSelect';
import { PlainTooltip } from './PlainTooltip';
import { RichTooltip } from './RichTooltip';
import { RequestLink } from './RequestSupport';
import { getMyAccess } from '../lib/reports.functions';
import { complaintStatusLabel, complaintStatusTone, DELIVERY_BADGES, levelTone, treatedTone } from '../lib/status';
import { DEFAULT_MAP_FILTERS, awaitsRequest, baitingRequestsNote, filterMapData, filtersForPins, isDefaultMapFilters, levelForPest } from '../lib/map-filters';
import { clusterStacks, groupBySharedGps, listOf, opensAsList, type GpsStack, type MapBounds, type MapRenderNode } from '../lib/map-clustering';
import { directionsFromHere } from '../lib/directions-from-here';
import {
  MAP_COLORS,
  foundSpotUrl,
  pestPinUrl,
  pestReports,
  pinPest,
  repeatCountOf,
  type PinPest,
  recordLabel,
  PIN_SVG_PATHS,
  directionsUrl,
  googleMapsUrl,
  layerLabel,
  pinFillColor,
  recordTarget,
  recordTitle,
} from '../lib/map-pins';
import type { FailureStatus } from '../lib/treatment-failures';
import { MAP_LAYERS, MAP_LEVELS, MAP_PESTS, MAP_RANGES } from '../lib/activity-map.types';
import {
  DEFAULT_AREA_MEASURE,
  NEIGHBORHOODS,
  areaMeasureLabels,
  breakLabels,
  busyCells,
  cellBreaks,
  cellCorners,
  completeSince,
  defaultRangeFor,
  metersPerPixel,
  nearestCell,
  previousWindow,
  rangeDays,
  recordsForMeasure,
  summarizeAreas,
  type MapView,
} from '../lib/map-areas';
import { addDays } from '../lib/pestec-timing';
import { requestPestecLabel } from '../lib/baiting-logic';
import { SF_ADDRESSES_ONLY, attachAddressSearch, type AddressSpot } from '../lib/address-search';
import { FOUND_ZOOM, NEAR_ME_ZOOM, findPhone, nearMeHint, opensNearPhone, type NearMePlace, type NearMeProblem } from '../lib/map-start';
import { AreaControls, AreaLegend, AreaPanel, AreaTable, ViewPicker, useAreaPolygons, useAreaShapes, type AreaShape, type AreaViewState } from './ActivityAreas';
import type { ActivityMapPayload, MapFilterState, MapLayer, MapRange, MapRecord } from '../lib/activity-map.types';
import { LevelText } from './LevelText';
import { MapKeyEntry } from './MapKeyEntry';

const SF_CENTER = { lat: 37.7749, lng: -122.4194 };
const SF_DEFAULT_ZOOM = 12;
/** A grid cell is about 90 pixels wide here, with the blocks around it in view. */
const CELL_ZOOM = FOUND_ZOOM.grid;

const RANGE_LABELS: Record<MapRange, { full: string; short: string }> = {
  '30': { full: '30 days', short: '30d' },
  '90': { full: '90 days', short: '90d' },
  '180': { full: '6 months', short: '6m' },
  '365': { full: '12 months', short: '12m' },
  all: { full: 'All time', short: 'All' },
};

const LAYER_META: Record<MapLayer, { plural: string; legendFill: string }> = {
  complaints: { plural: 'Complaints', legendFill: MAP_COLORS.complaint },
  areas: { plural: 'Activity', legendFill: MAP_COLORS.moderate },
  requests: { plural: 'Baiting requests', legendFill: MAP_COLORS.low },
  pestec: { plural: 'Treatment visits', legendFill: MAP_COLORS.unset },
};

type SelectedState = {
  stack: GpsStack;
  focusedId: string | null;
};

const MAP_BUTTON = 'pointer-events-auto inline-flex min-h-tap cursor-pointer items-center gap-1.5 rounded border bg-surface/95 px-md font-label text-label-md text-foreground shadow-md transition hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1';

/** Where the try to open the map around the phone stands. */
type NearMe = { state: 'off' | 'finding' | 'found' } | { state: 'failed'; problem: NearMeProblem; moved: boolean };

type GoogleMapInstance = google.maps.Map;
type GoogleMarkerInstance = google.maps.Marker;


/** Which complaints a pest or level filter keeps. */
function complaintsNote(pest: string, level: string) {
  if (pest === 'Rats' && !level) return 'Complaints shown are about rats or mice, or have rat activity or a baiting request.';
  if (pest === 'Mosquitoes' || pest === 'Cockroaches') return `Complaints shown have ${pest === 'Mosquitoes' ? 'mosquito' : 'cockroach'} activity logged${level ? ' at this level' : ''}.`;
  return 'Complaints shown have activity or a baiting request at this level.';
}

function readBounds(map: GoogleMapInstance): MapBounds | null {
  const bounds = map.getBounds();
  if (!bounds) return null;
  const ne = bounds.getNorthEast();
  const sw = bounds.getSouthWest();
  return { north: ne.lat(), south: sw.lat(), east: ne.lng(), west: sw.lng() };
}

/** `outlined` marks the activity that backs the chosen request. */
function makeMarkerIcon(node: MapRenderNode, selected: boolean, outlined: boolean): google.maps.Symbol | google.maps.Icon {
  // On the marker's right corner, clear of its number: mosquitoes at the top, cockroaches at the bottom.
  const anchorFor = (size: number) => (node.badge ? new google.maps.Point(size / 2 - 17, size / 2 + (node.pest === 'Mosquitoes' ? 15 : -15)) : new google.maps.Point(size / 2, size / 2));
  const items = node.type === 'single' ? [node.item] : node.items;
  const plainStroke = items.some(repeatCountOf) ? MAP_COLORS.repeat : MAP_COLORS.stroke;
  if (node.type !== 'single' && node.pest) {
    const size = (selected ? 44 : 38) - (node.badge ? 12 : 0);
    return {
      url: pestPinUrl(node.pest, { ring: selected || outlined ? MAP_COLORS.selectedStroke : undefined, count: Math.max(...items.map(repeatCountOf)), total: node.count }),
      scaledSize: new google.maps.Size(size * 1.5, size),
      anchor: anchorFor(size),
    };
  }
  if (node.type === 'cluster') {
    const scale = node.count >= 100 ? 20 : node.count >= 10 ? 17 : 15;
    return {
      path: google.maps.SymbolPath.CIRCLE,
      fillColor: MAP_COLORS.brand,
      fillOpacity: 0.94,
      strokeColor: outlined ? MAP_COLORS.selectedStroke : plainStroke,
      strokeWeight: outlined ? 3.5 : 2.5,
      scale,
    };
  }
  if (node.type === 'stack') {
    return {
      path: google.maps.SymbolPath.CIRCLE,
      fillColor: MAP_COLORS.complaint,
      fillOpacity: 0.96,
      strokeColor: selected || outlined ? MAP_COLORS.selectedStroke : plainStroke,
      strokeWeight: selected || outlined ? 3.5 : 2.5,
      scale: 13,
    };
  }
  const { pest } = node;
  if (pest) {
    const size = (selected ? 40 : 32) - (node.badge ? 6 : 0);
    return {
      url: pestPinUrl(pest, { ring: selected || outlined ? MAP_COLORS.selectedStroke : undefined, count: repeatCountOf(node.item) }),
      scaledSize: new google.maps.Size(size, size),
      anchor: anchorFor(size),
    };
  }
  const silhouette = PIN_SVG_PATHS[node.item.kind];
  // Activity that has gone to Pestec fades back, so what still needs a request stands out.
  const faded = node.item.kind === 'areas' && !awaitsRequest(node.item);
  return {
    path: silhouette.mapPath,
    fillColor: pinFillColor(node.item),
    fillOpacity: faded ? 0.4 : 0.96,
    strokeColor: selected || outlined ? MAP_COLORS.selectedStroke : plainStroke,
    strokeWeight: selected || outlined ? 3 : 2,
    scale: selected ? 1.2 : 1,
    anchor: new google.maps.Point(silhouette.anchor[0], silhouette.anchor[1]),
  };
}

export function ActivityMapView({
  data,
  filters,
  onFiltersChange,
  areaView,
  onAreaViewChange,
  linkView,
}: {
  data: ActivityMapPayload;
  filters: MapFilterState;
  onFiltersChange: (next: MapFilterState) => void;
  areaView: AreaViewState;
  /** Pass filters too when both change at once, so one doesn't undo the other. */
  onAreaViewChange: (next: AreaViewState, filters?: MapFilterState) => void;
  /** The view the link asked for, if it named one. */
  linkView?: MapView;
}) {
  const mapElement = useRef<HTMLDivElement>(null);
  const mapBox = useRef<HTMLDivElement>(null);
  const goToMap = useRef(false);
  /** The cell the Busy grid cells tile was asked to show, until its panel has the focus. */
  const [goToCell, setGoToCell] = useState<string | null>(null);
  const mapRef = useRef<GoogleMapInstance | null>(null);
  const markersRef = useRef<GoogleMarkerInstance[]>([]);

  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState('');
  const [viewport, setViewport] = useState<{ zoom: number; bounds: MapBounds | null }>({
    zoom: SF_DEFAULT_ZOOM,
    bounds: null,
  });
  const [selected, setSelected] = useState<SelectedState | null>(null);
  const [selectedArea, setSelectedArea] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [nearMe, setNearMe] = useState<NearMe>({ state: 'off' });
  const [me, setMe] = useState<NearMePlace | null>(null);
  // A new object each time, so asking again moves the map again.
  const [nearTarget, setNearTarget] = useState<NearMePlace | null>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  /** The address someone searched for, until they clear the box. Only a mark on this map: nothing is saved. */
  const [found, setFound] = useState<(AddressSpot & { label: string }) | null>(null);
  const [searchProblem, setSearchProblem] = useState<'' | 'pick' | 'off'>('');
  /** Set once the person has moved the map or picked something, so a late location doesn't take it away. */
  const placed = useRef(false);
  const alive = useRef(true);
  // Phones put the map first and the number tiles under it. Matches Tailwind's `sm`.
  const wide = useMinWidth(640);
  const access = useQuery({ queryKey: ['supervisors', 'me'], queryFn: () => getMyAccess(), staleTime: 60_000 });

  const apiKey = import.meta.env.VITE_GOOGLEMAPS_API_KEY;

  const filtered = useMemo(() => filterMapData(data, filters), [data, filters]);
  const stacks = useMemo(() => groupBySharedGps(filtered.visibleMapped), [filtered.visibleMapped]);
  const { view, measure } = areaView;
  const areaMode = view !== 'pins';
  const nodes = useMemo(
    () => (areaMode ? [] : clusterStacks(stacks, viewport.zoom, viewport.bounds)),
    [areaMode, stacks, viewport.zoom, viewport.bounds],
  );

  // Area views count one kind of record. The other filters still apply; the dates are cut in summarizeAreas.
  const measured = useMemo(
    () => recordsForMeasure(filterMapData(data, { ...filters, range: 'all', repeats: false, needsAction: false, layers: [measure] }).visibleRecords, measure),
    [data, filters, measure],
  );
  const { pest, level } = filters;
  const cells = useMemo(
    () => summarizeAreas(measured, { today: data.today, range: filters.range, by: 'grid', pest, level }),
    [measured, data.today, filters.range, pest, level],
  );
  const places = useMemo(
    () => (view === 'neighborhoods' ? summarizeAreas(measured, { today: data.today, range: filters.range, by: 'neighborhoods', pest, level }) : []),
    [view, measured, data.today, filters.range, pest, level],
  );
  // Only the newest records of each kind are loaded, so say when a period reaches back past them.
  const loadedSince = completeSince(data[measure], data.truncated[measure]);
  const days = rangeDays(filters.range);
  const before = previousWindow(data.today, filters.range);
  const countsCutOff = Boolean(loadedSince && (!days || addDays(data.today, -(days - 1)) < loadedSince));
  const compareNote = !before
    ? 'All time has no period before it.'
    : loadedSince && before.from < loadedSince
      ? `Older records are not loaded (they start ${formatDay(loadedSince)}), so this period can't be compared.`
      : '';
  const compare = areaView.compare && !compareNote;
  const { shapes, rateLimits } = useAreaShapes(view === 'neighborhoods' ? places : cells, { view, range: filters.range, compare });
  const selectedShape = areaMode ? shapes.find(shape => shape.key === selectedArea) ?? null : null;
  const areaTotals = useMemo(
    () => ({ now: shapes.reduce((sum, s) => sum + s.now, 0), before: shapes.reduce((sum, s) => sum + s.before, 0), areas: shapes.filter(s => s.now > 0).length }),
    [shapes],
  );
  const period = {
    now: days ? `last ${RANGE_LABELS[filters.range].full}` : 'all time',
    before: `the ${RANGE_LABELS[filters.range].full} before`,
  };
  const measureLabels = areaMeasureLabels(measure, pest);
  const pickArea = useCallback((key: string) => {
    placed.current = true;
    setSelectedArea(key);
  }, []);
  useAreaPolygons(mapRef.current, { ready: mapReady, view, compare, shapes, selectedKey: selectedArea, onSelect: pickArea });
  // Cells are about 12 pixels wide with the whole city in view, so a tap within 24 pixels of one picks it.
  const cellNearTap = useRef<(lat: number, lng: number, zoom: number) => string | null>(() => null);
  cellNearTap.current = (lat, lng, zoom) => (view === 'grid' ? nearestCell(shapes.filter(shape => shape.fill), lat, lng, 24 * metersPerPixel(zoom)) : null);

  const changeAreaView = (next: AreaViewState, nextFilters?: MapFilterState) => {
    if (next.view !== view) {
      setSelected(null);
      setSelectedArea(null);
    }
    onAreaViewChange(next, nextFilters);
  };
  // From the table: the panel sits above it, so move there and say what was picked.
  const pickAreaFromTable = (key: string) => {
    placed.current = true;
    setSelectedArea(key);
    const shape = shapes.find(item => item.key === key);
    if (shape) mapRef.current?.panTo(shape.center);
    requestAnimationFrame(() => document.getElementById('area-panel-heading')?.focus());
  };
  const showCell = (cell: { key: string; center: { lat: number; lng: number } }) => {
    // With the filters, so the Grid shows the dates the tile counted.
    changeAreaView({ ...areaView, view: 'grid' }, filters);
    placed.current = true;
    setSelected(null);
    setSelectedArea(cell.key);
    mapRef.current?.setCenter(cell.center);
    mapRef.current?.setZoom(CELL_ZOOM);
    setGoToCell(cell.key);
  };
  const showPinsIn = (area: AreaShape) => {
    placed.current = true;
    const map = mapRef.current;
    if (map) {
      const bounds = new google.maps.LatLngBounds();
      if (view === 'neighborhoods') {
        const box = NEIGHBORHOODS.find(n => n.name === area.key)?.box;
        if (box) {
          bounds.extend({ lat: box.south, lng: box.west });
          bounds.extend({ lat: box.north, lng: box.east });
        }
      } else {
        cellCorners(area.key).forEach(corner => bounds.extend(corner));
      }
      if (!bounds.isEmpty()) map.fitBounds(bounds, 24);
    }
    goToMap.current = true;
    changeAreaView({ ...areaView, view: 'pins' }, filtersForPins(filters, measure));
  };

  const goToAddress = useRef<(spot: AddressSpot | null) => void>(() => {});
  goToAddress.current = spot => {
    const label = searchBox.current?.value.trim() ?? '';
    if (!label) return;
    setSearchProblem(spot ? '' : 'pick');
    setFound(spot && { ...spot, label });
    if (!spot) return;
    placed.current = true;
    // Close an open pin or cell: its "Request baiting here" is for that place, not this address.
    setSelected(null);
    setSelectedArea(null);
    // "Showing the whole city" is no longer true.
    setNearMe(now => (now.state === 'finding' ? now : { state: 'off' }));
    mapRef.current?.setCenter(spot);
    mapRef.current?.setZoom(FOUND_ZOOM[view]);
    // Leaving the box closes the phone's keyboard, which covers the map.
    mapBox.current?.scrollIntoView({ block: 'nearest' });
    mapBox.current?.focus({ preventScroll: true });
  };

  /** `asked` is a tap on Near me. A map moved while the phone was being found stays where it was put. */
  const findMe = (asked: boolean) => {
    // A tap on Near me asks to move the map. Only what happens after the tap counts as moving it since.
    if (asked) placed.current = false;
    setNearMe({ state: 'finding' });
    void findPhone().then(result => {
      if (!alive.current) return;
      if (!result.ok) {
        setNearMe({ state: 'failed', problem: result.problem, moved: placed.current || found !== null });
        return;
      }
      setMe(result.place);
      if (placed.current) {
        setNearMe({ state: 'off' });
        return;
      }
      setNearMe({ state: 'found' });
      setNearTarget({ ...result.place });
    });
  };

  // On a phone, open on Pins around the phone. The citywide map shows while the phone is found, so nothing waits on it.
  useEffect(() => {
    alive.current = true;
    if (opensNearPhone({ phone: !window.matchMedia('(min-width: 640px)').matches, linkView })) findMe(false);
    return () => {
      alive.current = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!nearTarget || view === 'pins') return;
    setSelectedArea(null);
    onAreaViewChange({ ...areaView, view: 'pins' });
  }, [nearTarget]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || !nearTarget) return;
    map.setCenter(nearTarget);
    map.setZoom(NEAR_ME_ZOOM);
  }, [mapReady, nearTarget]);

  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || !me) return;
    const marker = new google.maps.Marker({
      map,
      position: me,
      title: 'You are here',
      clickable: false,
      zIndex: 3000,
      icon: { path: google.maps.SymbolPath.CIRCLE, scale: 8, fillColor: MAP_COLORS.me, fillOpacity: 1, strokeColor: MAP_COLORS.stroke, strokeWeight: 3 },
    });
    return () => marker.setMap(null);
  }, [mapReady, me]);

  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || !found) return;
    const marker = new google.maps.Marker({
      map,
      position: { lat: found.lat, lng: found.lng },
      title: `Address you searched: ${found.label}`,
      clickable: false,
      zIndex: 2500,
      icon: { url: foundSpotUrl(), scaledSize: new google.maps.Size(40, 40), anchor: new google.maps.Point(20, 20) },
    });
    return () => marker.setMap(null);
  }, [mapReady, found]);

  // "Show pins here" sits under the map on phones and goes away with its panel, so move to the map it changed.
  useEffect(() => {
    if (view !== 'pins' || !goToMap.current) return;
    goToMap.current = false;
    mapBox.current?.scrollIntoView({ block: 'center' });
    mapBox.current?.focus({ preventScroll: true });
  }, [view]);

  // The view can still be changing to Grid when the tile is tapped, so wait for the cell's panel.
  useEffect(() => {
    if (!goToCell || selectedShape?.key !== goToCell) return;
    setGoToCell(null);
    mapBox.current?.scrollIntoView({ block: 'center' });
    document.getElementById('area-panel-heading')?.focus({ preventScroll: true });
  }, [goToCell, selectedShape]);

  // Keep selected stack in sync with active filters (close sheet if filtered out).
  useEffect(() => {
    setSelected(prev => {
      if (!prev) return null;
      const updated = stacks.find(stack => stack.key === prev.stack.key);
      if (!updated) return null;
      const stillFocused = prev.focusedId && updated.items.some(item => `${item.kind}:${item.id}` === prev.focusedId);
      return {
        stack: updated,
        focusedId: updated.items.length === 1 ? `${updated.items[0].kind}:${updated.items[0].id}` : stillFocused ? prev.focusedId : null,
      };
    });
  }, [stacks]);

  // Close selection sheet on Escape for keyboard accessibility.
  useEffect(() => {
    if (!selected) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelected(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selected]);

  // Load Google Maps once.
  useEffect(() => {
    if (!apiKey || !mapElement.current) {
      setMapError('Google Maps is not connected for this app. The filters and summary numbers still work.');
      return;
    }
    let mounted = true;
    const loader = new Loader({ apiKey, version: 'weekly' });
    loader
      .importLibrary('maps')
      .then(({ Map }) => {
        if (!mounted || !mapElement.current) return;
        const instance = new Map(mapElement.current, {
          center: SF_CENTER,
          zoom: SF_DEFAULT_ZOOM,
          mapTypeControl: false,
          streetViewControl: false,
          // Google's full screen shows only the map itself. The details of a tapped pin and the Show all pins and Near me
          // buttons sit beside it, so they would be hidden and a tap on a pin would seem to do nothing.
          fullscreenControl: false,
          clickableIcons: false,
          gestureHandling: 'greedy',
        });
        mapRef.current = instance;
        const moved = () => {
          placed.current = true;
        };
        instance.addListener('dragstart', moved);
        // The map sets its own zoom while it loads, so only count changes after that.
        google.maps.event.addListenerOnce(instance, 'idle', () => instance.addListener('zoom_changed', moved));
        instance.addListener('idle', () => {
          if (!mounted) return;
          const zoom = instance.getZoom() ?? SF_DEFAULT_ZOOM;
          setViewport({ zoom, bounds: readBounds(instance) });
        });
        instance.addListener('click', (event: google.maps.MapMouseEvent) => {
          if (!mounted) return;
          placed.current = true;
          setSelected(null);
          setSelectedArea(event.latLng ? cellNearTap.current(event.latLng.lat(), event.latLng.lng(), instance.getZoom() ?? SF_DEFAULT_ZOOM) : null);
        });
        setMapReady(true);
        // On its own, so a search that doesn't load never takes the map with it.
        loader
          .importLibrary('places')
          .then(places => {
            if (mounted && searchBox.current) attachAddressSearch(places, searchBox.current, spot => goToAddress.current(spot), SF_ADDRESSES_ONLY);
          })
          .catch(error => {
            console.error('The address search failed to load.', error);
            if (mounted) setSearchProblem('off');
          });
      })
      .catch(error => {
        console.error('Google Maps failed to load.', error);
        if (mounted) setMapError('Could not load Google Maps. Check your connection and reload the page.');
      });

    return () => {
      mounted = false;
      markersRef.current.forEach(marker => marker.setMap(null));
      markersRef.current = [];
      mapRef.current = null;
    };
  }, [apiKey]);

  // Render clustered markers whenever nodes or selection change.
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;

    const focused = selected?.stack.items.find(item => `${item.kind}:${item.id}` === selected.focusedId);
    const supporting = new Set(focused?.kind === 'requests' ? focused.supportingIds : []);
    const backsRequest = (item: MapRecord) => item.kind === 'areas' && supporting.has(item.id);

    markersRef.current.forEach(marker => marker.setMap(null));
    markersRef.current = nodes.map(node => {
      const outlined = supporting.size > 0 && (node.type === 'single' ? backsRequest(node.item) : node.items.some(backsRequest));
      const isSelected = Boolean(
        selected
        && ((node.type === 'single' && node.stack.key === selected.stack.key)
          || (node.type === 'stack' && node.stack.key === selected.stack.key)),
      );

      const label: google.maps.MarkerLabel | undefined =
        node.type !== 'single' && !node.pest
          ? {
              text: String(node.count),
              color: MAP_COLORS.stroke,
              fontSize: node.count >= 100 ? '11px' : '12px',
              fontWeight: '600',
            }
          : undefined;

      const title =
        node.type === 'cluster'
          ? `${node.count} ${node.pest ? pestReports(node.pest) : 'records'} in this area: click to zoom in`
          : node.type === 'stack'
            ? `${node.count} ${node.pest ? pestReports(node.pest) : 'records'} at this location: click to choose`
            : `${recordLabel(node.item, node.pest)}: ${recordTitle(node.item)}${node.item.kind === 'areas' ? ` (${areaStateLabel(node.item)})` : ''}`;

      const marker = new google.maps.Marker({
        map,
        position: { lat: node.latitude, lng: node.longitude },
        title,
        icon: makeMarkerIcon(node, isSelected, outlined),
        label,
        zIndex: isSelected ? 2000 : outlined ? 1500 : node.pest ? 1100 : node.type === 'cluster' ? 1000 : node.type === 'stack' ? 900 : 100,
      });

      marker.addListener('click', () => {
        placed.current = true;
        if (node.type === 'cluster') {
          if (opensAsList(node, map.getZoom() ?? 0)) {
            setSelected({ stack: listOf(node), focusedId: null });
            return;
          }
          const bounds = new google.maps.LatLngBounds(
            { lat: node.bounds.south, lng: node.bounds.west },
            { lat: node.bounds.north, lng: node.bounds.east },
          );
          google.maps.event.addListenerOnce(map, 'bounds_changed', () => {
            const nextZoom = map.getZoom();
            if (typeof nextZoom === 'number' && nextZoom > 17) map.setZoom(17);
          });
          map.fitBounds(bounds, 64);
          return;
        }

        if (node.type === 'stack') {
          setSelected({ stack: node.stack, focusedId: null });
          return;
        }

        setSelected({ stack: node.stack, focusedId: `${node.item.kind}:${node.item.id}` });
      });

      return marker;
    });
  }, [mapReady, nodes, selected]);

  const toggleLayer = (layer: MapLayer) => {
    const exists = filters.layers.includes(layer);
    const nextLayers = exists
      ? filters.layers.filter(item => item !== layer)
      : MAP_LAYERS.filter(item => item === layer || filters.layers.includes(item));
    onFiltersChange({ ...filters, layers: nextLayers });
  };

  const fitResults = () => {
    placed.current = true;
    const map = mapRef.current;
    if (!map) return;
    if (areaMode || !stacks.length) {
      map.setCenter(SF_CENTER);
      map.setZoom(SF_DEFAULT_ZOOM);
      return;
    }
    if (stacks.length === 1) {
      map.setCenter({ lat: stacks[0].latitude, lng: stacks[0].longitude });
      map.setZoom(16);
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    for (const stack of stacks) {
      bounds.extend({ lat: stack.latitude, lng: stack.longitude });
    }
    map.fitBounds(bounds, 48);
  };

  const anyTruncated =
    data.truncated.complaints
    || data.truncated.areas
    || data.truncated.requests
    || Boolean(data.truncated.pestec);
  const hasFiltersActive = areaMode
    ? Boolean(filters.pest || filters.level || filters.tech || filters.range !== defaultRangeFor(view) || measure !== DEFAULT_AREA_MEASURE || areaView.compare)
    : !isDefaultMapFilters(filters);
  const resetFilters = () => changeAreaView({ view, measure: DEFAULT_AREA_MEASURE, compare: false }, { ...DEFAULT_MAP_FILTERS, range: defaultRangeFor(view) });
  // Turning it on also shows the activity layer, or nothing would appear.
  const toggleRepeats = () => onFiltersChange({ ...filters, repeats: !filters.repeats, layers: MAP_LAYERS.filter(item => item === 'areas' || filters.layers.includes(item)) });
  // Treatment visits never need action, so with only those on, the other layers come on too.
  const toggleNeedsAction = () => onFiltersChange({
    ...filters,
    needsAction: !filters.needsAction,
    layers: filters.layers.some(layer => layer !== 'pestec') ? filters.layers : [...DEFAULT_MAP_FILTERS.layers],
  });
  // On phones the whole panel folds, so the button counts every filter that isn't at its default.
  const sameLayers = [...filters.layers].sort().join() === [...DEFAULT_MAP_FILTERS.layers].sort().join();
  const foldedFilterCount = [
    filters.pest, filters.level, filters.tech,
    ...(areaMode ? [measure !== DEFAULT_AREA_MEASURE, areaView.compare] : [filters.repeats, filters.needsAction, !sameLayers]),
  ].filter(Boolean).length;
  const shows = (layer: MapLayer) => (areaMode ? measure === layer : filters.layers.includes(layer));
  const filterNotes = [
    !areaMode && filters.needsAction && 'Needs action shows work from all dates, not only the date range.',
    (pest || level) && shows('complaints') && complaintsNote(pest, level),
    (pest === 'Mosquitoes' || pest === 'Cockroaches') && shows('requests') && 'Baiting requests are only for rats and mice, so none match this pest.',
  ].filter((note): note is string => Boolean(note));
  const resetButton = hasFiltersActive && (
    <Button type="button" variant="ghost" size="sm" onClick={resetFilters} className="ml-auto min-h-tap gap-1.5 font-label text-label-md text-link hover:text-link">
      <RotateCcw className="h-4 w-4" aria-hidden="true" />
      Reset filters
    </Button>
  );
  const pickView = (next: MapView) => {
    placed.current = true;
    changeAreaView({ ...areaView, view: next });
  };
  const viewPicker = <ViewPicker value={view} onChange={pickView} />;
  const areaControls = areaMode && <AreaControls state={areaView} onChange={changeAreaView} compareNote={compareNote} />;
  const busy = busyCells(cells, filters.range);
  const busyFrom = cellBreaks(filters.range)[3];
  const rangePicker = <RangePicker value={filters.range} onChange={range => onFiltersChange({ ...filters, range })} />;
  const isSupervisor = Boolean(access.data?.isSupervisor);
  const requestButton = isSupervisor && (
    <Button asChild className="pointer-events-auto min-h-tap font-label text-label-md sm:shadow-md">
      <Link to="/map/request"><Target className="h-4 w-4" aria-hidden="true" />Request baiting</Link>
    </Button>
  );
  const historyButton = isSupervisor && (
    <Button asChild variant="outline" className="min-h-tap bg-surface font-label text-label-md">
      <Link to="/map/history"><History className="h-4 w-4" aria-hidden="true" />Area history</Link>
    </Button>
  );
  const { openComplaints, baitingRequests, requestsNotSent } = filtered.kpis;
  const scope = days ? `Last ${RANGE_LABELS[filters.range].full}` : 'All time';
  const kpiTiles = (
    <div className="grid grid-cols-3 gap-sm sm:gap-md">
      <StatTile label="Open complaints" scope="All dates" value={openComplaints} note={openComplaints > 0 ? 'Still need a visit' : 'None need a visit'} />
      <StatTile label="Baiting requests" scope={scope} value={baitingRequests} note={baitingRequestsNote(baitingRequests, requestsNotSent)} alert={requestsNotSent > 0} />
      <StatTile
        label="Busy grid cells"
        labelInfo={(
          <RichTooltip
            title="Busy grid cells"
            description="City blocks grouped into equal grid cells. Counts reflect staff-logged records, so empty cells may simply not have been checked yet."
            label="About busy grid cells"
          />
        )}
        scope={scope}
        value={busy.length}
        note={`${busyFrom} or more ${measureLabels.plural} each`}
        action={busy[0] && {
          label: `${busy.length > 1 ? 'Show the busiest' : 'Show on map'}: ${busy[0].name}${busy[0].neighborhood ? `, ${busy[0].neighborhood}` : ''}`,
          onClick: () => showCell(busy[0]),
        }}
      />
    </div>
  );

  const foundKey = found && (
    <span className="inline-flex items-center gap-1.5">
      <img src={foundSpotUrl()} alt="" width={20} height={20} className="shrink-0" />
      Address you searched
    </span>
  );
  const keyEntry = (layer: MapLayer, content: React.ReactNode) => (
    <MapKeyEntry active={filters.layers.includes(layer)}>{content}</MapKeyEntry>
  );
  const legend = areaMode ? (
    <AreaLegend view={view} labels={measureLabels} range={filters.range} compare={compare} rateLimits={rateLimits} period={period} />
  ) : (
    <>
      {me && (
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 shrink-0 rounded-full border-2 border-white shadow" style={{ backgroundColor: MAP_COLORS.me }} aria-hidden="true" />
          You are here
        </span>
      )}
      {keyEntry('complaints', <><PinGlyph layer="complaints" fill={MAP_COLORS.complaint} />Complaint</>)}
      {keyEntry('areas', <span className="inline-flex max-w-full flex-wrap items-center gap-x-3 gap-y-1">
        <span className="inline-flex items-center gap-1.5"><PinGlyph layer="areas" fill={MAP_COLORS.moderate} />Activity<RichTooltip title="Solid vs. faded activity pins" description="Solid pins need a baiting request, or are on one that has not been sent yet. Faded pins do not: the request was sent, another request covers them, or there was nothing for Pestec to treat." label="About activity pin colors" /></span>
        <span className="inline-flex items-center gap-1.5"><PestGlyph pest="Mosquitoes" />Mosquito activity</span>
        <span className="inline-flex items-center gap-1.5"><PestGlyph pest="Cockroaches" />Cockroach activity</span>
        <span className="inline-flex items-center gap-1.5"><img src={pestPinUrl('Mosquitoes', { total: 5 })} alt="" width={30} height={20} className="shrink-0" />Several reports, zoom in to separate</span>
        <span className="inline-flex items-center gap-1.5"><PestGlyph pest="Mosquitoes" count={2} />Repeat catch basin</span>
      </span>)}
      {keyEntry('requests', <><PinGlyph layer="requests" fill={MAP_COLORS.low} />Baiting request</>)}
      {keyEntry('pestec', <span className="inline-flex max-w-full flex-wrap items-center gap-x-3 gap-y-1">
        <span className="inline-flex items-center gap-1.5"><TreatmentVisitGlyph />Treatment visit (color shows result)</span>
        <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1"><span>Level / treatment result:</span><Swatch color={MAP_COLORS.low} label="Low / Baited" /><Swatch color={MAP_COLORS.moderate} label="Moderate / Obstructed" /><Swatch color={MAP_COLORS.high} label="High / Mosquitoes" /><Swatch color={MAP_COLORS.unset} label="Unknown" /></span>
      </span>)}
      <span className="hidden text-border sm:inline" aria-hidden="true">|</span>
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-grid h-4 w-4 place-items-center rounded-full text-[10px] font-semibold text-white" style={{ backgroundColor: MAP_COLORS.brand }} aria-hidden="true">5</span>
        Cluster / shared GPS
      </span>
    </>
  );

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-md">
        <h1 className="min-w-0 font-headline text-headline-md tracking-tight sm:text-headline-lg">Activity map</h1>
        {wide ? (
          <div className="flex flex-wrap items-center gap-sm">
            {/* Without a map there is no frame to hold it. */}
            {mapError && requestButton}
            {historyButton}
            {rangePicker}
          </div>
        ) : (
          <Button type="button" variant="outline" aria-expanded={filtersOpen} aria-controls="map-filter-panel" onClick={() => setFiltersOpen(open => !open)} className="min-h-tap shrink-0 px-md font-label text-label-md tabular-nums">
            Filters{foldedFilterCount > 0 && ` (${foldedFilterCount})`}
            <ChevronDown className={filtersOpen ? 'rotate-180' : ''} aria-hidden="true" />
          </Button>
        )}
      </header>

      {wide && kpiTiles}

      {/* Always in this place, because Google's list of addresses stays tied to this one box. */}
      {!mapError && (
        <div className="max-w-[720px] space-y-xs">
          <SearchBar
            ref={searchBox}
            aria-label="Search for an address"
            aria-describedby={searchProblem ? 'map-search-problem' : undefined}
            aria-invalid={searchProblem === 'pick' || undefined}
            placeholder="Search a San Francisco address"
            disabled={searchProblem === 'off'}
            onFocus={event => event.currentTarget.select()}
            onValueChange={value => {
              setSearchProblem('');
              if (!value) setFound(null);
            }}
          />
          {searchProblem && <FieldError id="map-search-problem" className="px-lg">{searchProblem === 'pick' ? 'Choose an address from the list.' : 'The address search didn’t load. You can still move the map.'}</FieldError>}
          <p role="status" className="sr-only">{found && `The map is at ${found.label}.`}</p>
        </div>
      )}

      {!wide && (
        <div className="space-y-3">
          {viewPicker}
          <div className="space-y-xs">
            <p className="font-label text-label-sm font-medium text-muted-foreground">Date range</p>
            {rangePicker}
          </div>
        </div>
      )}

      <div id="map-filter-panel" className={`${filtersOpen ? '' : 'hidden sm:block'} space-y-3 rounded-lg border bg-surface p-md panel-shadow`}>
        {(wide || areaMode) && (
          <div className="flex flex-wrap items-end gap-x-lg gap-y-sm sm:items-center">
            {wide && viewPicker}
            {areaControls}
            {!wide && resetButton}
          </div>
        )}
        {!areaMode && (
          <div className="space-y-3" role="group" aria-label="Map layers and focus filters">
            <div className="space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-x-md">
                <span className="font-label text-label-sm font-medium text-muted-foreground">Layers</span>
                <span className="font-label text-label-sm tabular-nums text-muted-foreground">{filters.layers.length} of {MAP_LAYERS.length} shown</span>
              </div>
              <div className="flex flex-wrap items-center gap-sm">
                {MAP_LAYERS.map(layer => {
                  const active = filters.layers.includes(layer);
                  const count = filtered.layerCounts[layer].mapped;
                  return (
                    <FilterChip
                      key={layer}
                      on={active}
                      mark={<PinGlyph layer={layer} fill={LAYER_META[layer].legendFill} muted={!active} />}
                      onClick={() => toggleLayer(layer)}
                    >
                      <span>{LAYER_META[layer].plural}</span>
                      <span className="rounded-full bg-background/80 px-1.5 py-0.5 font-mono text-mono-sm tabular-nums text-foreground">{count.toLocaleString()}</span>
                    </FilterChip>
                  );
                })}
              </div>
            </div>
            <div className="space-y-2 border-t pt-3" role="group" aria-label="Quick map filters">
              <span className="font-label text-label-sm font-medium text-muted-foreground">Quick filters</span>
              <div className="flex flex-wrap items-center gap-sm">
                <span className="inline-flex items-center gap-1">
                  <FilterChip on={filters.needsAction} icon={<ListTodo className="h-4 w-4 shrink-0" aria-hidden="true" />} onClick={toggleNeedsAction}>Needs action</FilterChip>
                  <RichTooltip title="Needs action" description="Shows only work still to do, from all dates: open complaints, activity with no baiting request or treatment failure notice yet, and requests to send, send again or follow up with Pestec." label="About needs action" />
                </span>
                <span className="inline-flex items-center gap-1">
                  <FilterChip on={filters.repeats} mark={<PestGlyph pest="Mosquitoes" count={2} />} onClick={toggleRepeats}>Only repeat catch basins</FilterChip>
                  <RichTooltip title="Repeat catch basins" description="Shows catch basins with mosquito activity logged more than once in the last 12 months, indicating recurring failed treatment." label="About repeat catch basins" />
                </span>
                {!wide && resetButton}
              </div>
            </div>
          </div>
        )}

        <div className="space-y-2 border-t pt-3" role="group" aria-label="Narrow results">
          <span className="font-label text-label-sm font-medium text-muted-foreground">Narrow results</span>
          <div className="flex items-end gap-2.5">
            <div className="grid flex-1 grid-cols-1 gap-2.5 sm:grid-cols-3 md:gap-4">
              <FilterSelect
                id="map-filter-pest"
                label="Pest"
                value={filters.pest}
                onChange={next => onFiltersChange({ ...filters, pest: next, level: levelForPest(next, level) })}
                all="All pests"
                options={MAP_PESTS.map(item => ({ value: item, label: item }))}
              />
              <FilterSelect
                id="map-filter-level"
                label="Activity level"
                value={filters.level}
                onChange={next => onFiltersChange({ ...filters, level: next })}
                all={pest === 'Cockroaches' ? 'No levels for cockroaches' : 'All levels'}
                disabled={pest === 'Cockroaches'}
                options={MAP_LEVELS.map(item => ({ value: item, label: item }))}
              />
              <FilterSelect
                id="map-filter-tech"
                label="Technician"
                value={filters.tech}
                onChange={tech => onFiltersChange({ ...filters, tech })}
                all="All technicians"
                options={data.staff.map(member => ({ value: member.id, label: member.name }))}
              />
            </div>
            {wide && resetButton}
          </div>
          {filterNotes.map(note => <p key={note} className="text-xs text-muted-foreground">{note}</p>)}
        </div>
      </div>

      <div className="space-y-3">
        <p role="status" className={nearMe.state === 'finding' || nearMe.state === 'failed' ? 'flex items-center gap-2 text-sm text-muted-foreground' : 'sr-only'}>
          {nearMe.state === 'finding' && <><Locate className="h-4 w-4 shrink-0 animate-pulse text-primary" aria-hidden="true" />Finding your location…</>}
          {nearMe.state === 'failed' && <><Locate className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />{nearMeHint(nearMe.problem, nearMe.moved)}</>}
          {nearMe.state === 'found' && 'Showing pins near you.'}
        </p>
        <div className={areaMode ? 'grid gap-3 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start' : undefined}>
        <div ref={mapBox} role="region" aria-label="Map" tabIndex={-1} className="relative h-[60dvh] min-h-[360px] overflow-hidden rounded-lg border bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-[min(66dvh,660px)] sm:min-h-[420px]">
          <div ref={mapElement} className="h-full w-full" />

          {!mapReady && !mapError && (
            <div className="absolute inset-0 grid place-items-center bg-background/80 text-sm text-muted-foreground">
              Loading San Francisco map…
            </div>
          )}

          {mapError && (
            <Banner tone="error" className="absolute inset-x-3 top-3 p-md shadow-md">{mapError}</Banner>
          )}

          {mapReady && !mapError && (
            <div className="pointer-events-none absolute left-3 right-14 top-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={fitResults}
                className={MAP_BUTTON}
              >
                <LocateFixed className="h-4 w-4 text-primary" aria-hidden="true" />
                {!areaMode && stacks.length ? 'Show all pins' : 'Show all of SF'}
              </button>
              {!wide && (
                <button type="button" onClick={() => findMe(true)} disabled={nearMe.state === 'finding'} className={`${MAP_BUTTON} disabled:cursor-default disabled:opacity-70`}>
                  <Locate className="h-4 w-4 text-primary" aria-hidden="true" />
                  Near me
                </button>
              )}
              {wide && requestButton}
            </div>
          )}

          {mapReady && !mapError && areaMode && areaTotals.now === 0 && !(compare && areaTotals.before > 0) && (
            <div className="pointer-events-none absolute inset-x-4 bottom-4 flex justify-center">
              <Card variant="elevated" className="pointer-events-auto flex items-center gap-2 bg-card/95 px-4 py-2.5 text-sm text-muted-foreground">
                <MapPin className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <span>No {measureLabels.plural} match these filters, {period.now}.</span>
              </Card>
            </div>
          )}

          {mapReady && !mapError && !areaMode && filtered.visibleMapped.length === 0 && (
            <div className="pointer-events-none absolute inset-x-4 bottom-4 flex justify-center">
              <Card variant="elevated" className="pointer-events-auto flex items-center gap-2 bg-card/95 px-4 py-2.5 text-sm text-muted-foreground">
                <MapPin className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <span>
                  {filters.layers.length === 0
                    ? (wide ? 'Select at least one layer above to display pins.' : 'Open Filters and select at least one layer.')
                    : 'No mapped records match these filters.'}
                </span>
              </Card>
            </div>
          )}

          {selected && (
            <SelectionSheet
              selected={selected}
              onFocusItem={focusedId => setSelected(prev => (prev ? { ...prev, focusedId } : null))}
              onBackToList={() => setSelected(prev => (prev ? { ...prev, focusedId: null } : null))}
              onClose={() => setSelected(null)}
              areas={data.areas}
            />
          )}
        </div>
        {areaMode && (
          <AreaPanel
            view={view}
            labels={measureLabels}
            compare={compare}
            period={period}
            area={selectedShape}
            totals={areaTotals}
            isSupervisor={isSupervisor}
            onShowPins={showPinsIn}
            onClose={() => setSelectedArea(null)}
          />
        )}
        </div>

        {!wide && isSupervisor && <div className="flex flex-wrap gap-2">{requestButton}{historyButton}</div>}

        <div className="flex flex-wrap items-center justify-between gap-md rounded-lg border bg-surface px-md py-sm font-label text-label-sm text-muted-foreground sm:px-lg">
          {wide || areaMode ? (
            <div className="flex flex-wrap items-center gap-x-lg gap-y-sm"><span className="font-semibold text-foreground">Map key:</span>{foundKey}{legend}</div>
          ) : (
            <Disclosure look="plain" className="w-full" rowClassName="font-semibold text-foreground" label="Map key">
              <div className="flex flex-wrap items-center gap-x-lg gap-y-sm">{foundKey}{legend}</div>
            </Disclosure>
          )}
          <div className="flex flex-wrap items-center gap-md font-medium tabular-nums text-foreground" aria-live="polite">
            <span>{areaMode ? `${areaTotals.now.toLocaleString()} counted` : `${filtered.visibleMapped.length.toLocaleString()} mapped`}</span>
            {!areaMode && filtered.visibleUnmappedCount > 0 && (
              <span className="text-muted-foreground">
                {filtered.visibleUnmappedCount.toLocaleString()} without pin
              </span>
            )}
          </div>
          {areaMode && (
            <p className="w-full border-t pt-2.5 font-body text-body-sm text-foreground">
              Counts are records staff logged, so they also show where staff looked. An area with no color may not have been checked.
            </p>
          )}
        </div>

        {areaMode ? countsCutOff && loadedSince && (
          <p className="text-xs text-muted-foreground">
            Only the newest 2,000 {measureLabels.plural} are loaded, starting {formatDay(loadedSince)}. Older ones are not counted here. Pick a shorter date range for full counts.
          </p>
        ) : anyTruncated && (
          <p className="text-xs text-muted-foreground">
            Only the newest 2,000 records of each kind are loaded, so older ones may be missing.
          </p>
        )}
      </div>

      {areaMode && (
        <AreaTable view={view} labels={measureLabels} compare={compare} period={period} shapes={shapes} selectedKey={selectedArea} onSelect={pickAreaFromTable} />
      )}

      {!wide && kpiTiles}
    </div>
  );
}

export function ActivityMapLoading() {
  return (
    <Loading label="Loading the activity map">
      <Skeleton className="h-11 w-48" />
      <div className="hidden grid-cols-3 gap-3 sm:grid">
        {Array.from({ length: 3 }, (_, index) => (
          <Skeleton key={index} className="h-24 rounded-lg" />
        ))}
      </div>
      <Skeleton className="h-12 max-w-[720px] rounded-full" />
      <Skeleton className="h-11 rounded-lg sm:h-32" />
      <Skeleton className="h-[min(66dvh,660px)] min-h-[420px] rounded-lg" />
    </Loading>
  );
}

function RangePicker({ value, onChange }: { value: MapRange; onChange: (range: MapRange) => void }) {
  return (
    <SegmentedButtons
      label="Date range" mark="bar" className="grid w-full shrink-0 grid-cols-5 sm:w-auto" value={value} onChange={onChange}
      options={MAP_RANGES.map(option => ({
        value: option,
        label: <><span className="lg:hidden">{RANGE_LABELS[option].short}</span><span className="hidden lg:inline">{RANGE_LABELS[option].full}</span></>,
      }))}
      wrap={(option, button) => <PlainTooltip label={RANGE_LABELS[option.value].full} side="bottom">{button}</PlainTooltip>}
    />
  );
}

/** A number above the map. `scope` says which dates it counts, because one tile ignores the date range. */
function StatTile({ label, labelInfo, scope, value, note, alert = false, action }: {
  label: string;
  labelInfo?: React.ReactNode;
  scope: string;
  value: number;
  note: string;
  alert?: boolean;
  action?: { label: string; onClick: () => void };
}) {
  const className = `block w-full rounded-lg border px-sm py-sm text-left panel-shadow sm:px-md sm:py-md ${alert ? 'border-accent bg-accent/35' : 'bg-surface'}`;
  // Spans only, because the tile can be a button.
  const content = (
    <>
      <span className="flex flex-wrap items-baseline justify-between gap-x-sm font-label text-label-sm">
        <span className="inline-flex items-center gap-1 font-semibold text-foreground">{label}{labelInfo}</span>
        <span className="hidden text-muted-foreground sm:inline">{scope}</span>
      </span>
      <span className="mt-0.5 flex flex-wrap items-baseline gap-x-sm">
        <span className="font-headline text-headline-md tabular-nums text-foreground">{value.toLocaleString()}</span>
        <span className={`font-label text-label-sm tabular-nums ${alert ? 'font-medium text-foreground' : 'text-muted-foreground'}`}>{note}</span>
      </span>
    </>
  );
  if (!action) return <div className={className}>{content}</div>;
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={action.onClick}
      onKeyDown={e => {
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          action.onClick();
        }
      }}
      className={`${className} cursor-pointer transition hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1`}
    >
      {content}
      <span className="mt-0.5 flex items-center gap-1 font-label text-label-sm font-medium text-link underline underline-offset-2">
        <span className="min-w-0 truncate">{action.label}</span>
        <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      </span>
    </div>
  );
}

export function KpiCard({
  label,
  value,
  note,
  mono = false,
}: {
  label: string;
  value: string;
  note: string;
  mono?: boolean;
}) {
  return (
    <div
      className="rounded-lg border bg-surface p-md panel-shadow sm:p-lg"
    >
      <p className="font-label text-label-sm font-medium text-muted-foreground">{label}</p>
      <p className={`mt-1.5 font-headline text-headline-md tabular-nums text-foreground sm:text-headline-lg ${mono ? 'font-mono' : ''}`}>
        {value}
      </p>
      <p className="mt-1 font-label text-label-sm text-muted-foreground">{note}</p>
    </div>
  );
}

export function PinGlyph({ layer, fill, muted = false }: { layer: MapLayer; fill: string; muted?: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" className="shrink-0" aria-hidden="true">
      <path
        d={PIN_SVG_PATHS[layer].legendPath}
        fill={muted ? 'currentColor' : fill}
        fillOpacity={muted ? 0.25 : 1}
        stroke={muted ? 'currentColor' : '#FFFFFF'}
        strokeWidth="1.5"
      />
    </svg>
  );
}

/** Shows the colors a treatment-visit pin can use, rather than implying every visit is purple. */
export function TreatmentVisitGlyph() {
  const colors = [MAP_COLORS.low, MAP_COLORS.moderate, MAP_COLORS.high, MAP_COLORS.unset];
  const paths = ['M5 1 9 3.3v4.4L5 10 1 7.7V3.3Z', 'M15 1l4 2.3v4.4L15 10l-4-2.3V3.3Z', 'm5 11 4 2.3v4.4L5 20l-4-2.3v-4.4Z', 'm15 11 4 2.3v4.4L15 20l-4-2.3v-4.4Z'];
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" className="shrink-0" aria-hidden="true">
      {paths.map((path, index) => <path key={path} d={path} fill={colors[index]} stroke="#FFFFFF" strokeWidth="0.8" />)}
    </svg>
  );
}

export const PestGlyph = ({ pest, count }: { pest: PinPest; count?: number }) => <img src={pestPinUrl(pest, { count })} alt="" width={20} height={20} className="shrink-0" />;

/** The same picture as the record's pin on the map. */
export function RecordGlyph({ record }: { record: MapRecord }) {
  const pest = pinPest(record);
  return pest ? <PestGlyph pest={pest} count={repeatCountOf(record)} /> : <PinGlyph layer={record.kind} fill={pinFillColor(record)} />;
}

function Swatch({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

function SelectionSheet({
  selected,
  onFocusItem,
  onBackToList,
  onClose,
  areas,
}: {
  selected: SelectedState;
  onFocusItem: (focusedId: string) => void;
  onBackToList: () => void;
  onClose: () => void;
  areas: ActivityMapPayload['areas'];
}) {
  const { stack, focusedId } = selected;
  const access = useQuery({ queryKey: ['supervisors', 'me'], queryFn: () => getMyAccess(), staleTime: 60_000 });
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focused = focusedId
    ? stack.items.find(item => `${item.kind}:${item.id}` === focusedId) ?? null
    : stack.items.length === 1
      ? stack.items[0]
      : null;

  // Move focus to the sheet heading whenever the selected location or focused record changes.
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [stack.key, focusedId]);

  return (
    <aside
      aria-label={focused ? `${layerLabel(focused.kind)} details` : `${stack.items.length} records at this location`}
      className="absolute inset-x-2 bottom-2 z-10 flex max-h-[60%] flex-col overflow-hidden rounded-lg border bg-surface shadow-md sm:inset-auto sm:right-3 sm:top-3 sm:w-[380px] sm:max-h-[calc(100%-1.5rem)]"
    >
      <div className="flex items-start justify-between gap-sm border-b px-lg py-md">
        <div className="min-w-0">
          {focused && stack.items.length > 1 && (
            <button
              type="button"
              onClick={onBackToList}
              className="mb-1 inline-flex cursor-pointer items-center gap-1 font-label text-label-sm font-medium tabular-nums text-link underline underline-offset-2"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              All {stack.items.length} records here
            </button>
          )}
          <h2 ref={headingRef} tabIndex={-1} className="focus:outline-none font-headline text-headline-sm">
            {focused ? <RecordAddress record={focused} look="inherit" /> : `${stack.items.length} records at this location`}
          </h2>
          {!focused && (
            <p className="mt-0.5 font-label text-label-sm text-muted-foreground">
              Choose an address to see its details.
            </p>
          )}
        </div>
        <PlainTooltip label="Close map details" side="left">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close map details"
            className="-mr-1.5 -mt-1.5 inline-grid min-h-tap w-tap shrink-0 cursor-pointer place-items-center rounded text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </PlainTooltip>
      </div>

      <div className="flex-1 overflow-y-auto p-lg">
        {focused ? (
          <RecordDetail record={focused} lat={stack.latitude} lng={stack.longitude} areas={areas} />
        ) : (
          <ul className="divide-y">
            {stack.items.map(item => {
              const key = `${item.kind}:${item.id}`;
              return (
                <li key={key}>
                  <button
                    type="button"
                    onClick={() => onFocusItem(key)}
                    className="flex min-h-tap w-full cursor-pointer items-center justify-between gap-md py-2.5 text-left transition hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <RecordGlyph record={item} />
                        <span className="font-label text-label-sm font-semibold text-foreground">{layerLabel(item.kind)}</span>
                        {item.kind === 'complaints' && item.complaintId && (
                          <span className="font-mono text-mono-sm tabular-nums text-muted-foreground">#{item.complaintId}</span>
                        )}
                        {(item.kind === 'requests' || item.kind === 'pestec') && item.requestNumber && (
                          <span className="font-mono text-mono-sm tabular-nums text-muted-foreground">{item.requestNumber}</span>
                        )}
                        {(item.kind === 'areas' || item.kind === 'requests') && item.activityLevel && (
                          <Badge tone={levelTone(item.activityLevel)}>{item.activityLevel}</Badge>
                        )}
                        {item.kind === 'complaints' && (
                          <Badge tone={complaintStatusTone(item.status)}>{complaintStatusLabel(item.status)}</Badge>
                        )}
                        {item.kind === 'pestec' && item.treated && (
                          <Badge tone={treatedTone(item.treated)}>{item.treated}</Badge>
                        )}
                        {item.kind === 'pestec' && item.obstructed && (
                          <Badge tone="caution">Obstructed</Badge>
                        )}
                        {item.kind === 'pestec' && item.mosquitoesSeen && item.mosquitoesSeen !== 'None' && (
                          <Badge tone="caution">Mosquitoes</Badge>
                        )}
                      </div>
                      <p className={addressLinkClass()}>{recordTitle(item)}</p>
                      <p className="text-xs text-muted-foreground">
                        {[formatDay(item.dateDay), item.technicianName].filter(Boolean).join(' · ') || 'No date recorded'}
                      </p>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-link" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {!focused && (
        <div className="border-t bg-muted/40 px-lg py-sm">
          {access.data?.isSupervisor && (
            <Button asChild variant="outline" className="mb-1 min-h-tap w-full bg-surface font-label text-label-md">
              <Link to="/map/request" search={{ lat: stack.latitude, lng: stack.longitude }}><Target className="h-4 w-4" aria-hidden="true" />Request baiting here</Link>
            </Button>
          )}
          <a
            href={googleMapsUrl(stack.latitude, stack.longitude)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-tap items-center gap-1.5 font-label text-label-sm font-medium text-link underline underline-offset-2"
          >
            Open coordinates in Google Maps
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
          <a
            href={directionsUrl(stack.latitude, stack.longitude)} onClick={directionsFromHere}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-tap w-fit items-center gap-1.5 font-label text-label-sm font-medium text-link underline underline-offset-2"
          >
            Get directions
            <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      )}
    </aside>
  );
}

/** The address of a record on the map. It opens what the record belongs to. */
function RecordAddress({ record, look }: { record: MapRecord; look?: 'row' | 'inherit' }) {
  const target = recordTarget(record);
  return <AddressLink to={target?.to ?? '/complaints/$id'} recordId={target?.id} look={look}>{recordTitle(record)}</AddressLink>;
}

type MapArea = Extract<MapRecord, { kind: 'areas' }>;

/** Larvae or pupae in a catch basin mean Pestec's treatment failed, so Pestec gets a notice instead of a baiting request. */
const FAILURE_LABELS: Record<FailureStatus, string> = {
  Waiting: 'Not sent to Pestec yet',
  Sent: 'Sent to Pestec',
  Resolved: 'Resolved',
  'Not a failure': 'Not needed: not a treatment failure',
};

function areaStateLabel(area: MapArea): string {
  if (area.noActivityObserved) return 'No activity found';
  if (area.state === 'sent') return 'Sent to Pestec';
  if (area.otherPestsOnly) return 'None: no rats reported';
  if (area.coveredBy) return `Covered by ${area.coveredBy.requestNumber || 'a request'}`;
  if (area.state === 'in_request') return 'On a request, not sent';
  return area.treatmentPoint === 'None' ? 'Nothing for Pestec to treat' : 'Needs a request';
}

function RecordDetail({ record, lat, lng, areas }: { record: MapRecord; lat: number; lng: number; areas: ActivityMapPayload['areas'] }) {
  const access = useQuery({ queryKey: ['supervisors', 'me'], queryFn: () => getMyAccess(), staleTime: 60_000 });
  const canBeSource = record.kind === 'areas' && !record.noActivityObserved && !record.otherPestsOnly;
  const needsRequest = record.kind === 'areas' && record.state === 'unsent' && record.treatmentPoint !== 'None' && !record.coveredBy && !record.noActivityObserved && !record.otherPestsOnly;
  const alsoHere = needsRequest
    ? areas.filter(area => area.id !== record.id && area.state === 'unsent' && area.treatmentPoint !== 'None' && !area.coveredBy && !area.noActivityObserved && !area.otherPestsOnly && record.locationRecordId !== '' && area.locationRecordId === record.locationRecordId).length
    : 0;
  const complaintLinkId = record.kind === 'complaints' ? record.id : record.complaintRecordId;
  const subLocation = [record.crossStreet ? `Near ${record.crossStreet}` : '', record.zipCode].filter(Boolean).join(' · ');

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <RecordGlyph record={record} />
          {layerLabel(record.kind)}
        </span>
        {record.kind === 'complaints' && (
          <Badge tone={complaintStatusTone(record.status)}>{complaintStatusLabel(record.status)}</Badge>
        )}
        {(record.kind === 'areas' || record.kind === 'requests') && record.activityLevel && (
          <LevelText level={record.activityLevel} />
        )}
        {record.kind === 'requests' && (
          <RequestDeliveryBadge status={record.status} testOnly={record.isTestSendOnly} />
        )}
        {repeatCountOf(record) > 0 && <Badge tone="danger">Repeat catch basin: {repeatCountOf(record)} times in 12 months</Badge>}
        {record.kind === 'pestec' && record.treated && (
          <Badge tone={treatedTone(record.treated)}>{record.treated}</Badge>
        )}
        {record.kind === 'pestec' && record.obstructed && (
          <Badge tone="caution">Obstructed</Badge>
        )}
        {record.kind === 'pestec' && record.mosquitoesSeen && record.mosquitoesSeen !== 'None' && (
          <Badge tone="caution">
            Mosquitoes: {record.mosquitoesSeen}
            {record.mosquitoLevel ? ` (${record.mosquitoLevel})` : ''}
          </Badge>
        )}
      </div>

      {subLocation && <p className="text-xs text-muted-foreground">{subLocation}</p>}

      {needsRequest && access.data?.isSupervisor && (
        <Button asChild className="min-h-tap w-full font-label text-label-md">
          <Link to="/review" search={{ area: record.id }}>Check and send<ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" /></Link>
        </Button>
      )}
      {canBeSource && access.data?.isSupervisor && (
        <Button asChild variant="outline" className="min-h-tap w-full font-label text-label-md">
          <Link to="/map/request" search={{ area: record.id, lat, lng }}><Target className="h-4 w-4" aria-hidden="true" />Request baiting here</Link>
        </Button>
      )}
      {record.kind === 'areas' && record.failureStatus === 'Waiting' && access.data?.isSupervisor && (
        <Button asChild className="min-h-tap w-full font-label text-label-md">
          <Link to="/review" hash="treatment-failures">Go to Treatment failures<ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" /></Link>
        </Button>
      )}
      {needsRequest && alsoHere > 0 && (
        <p className="text-xs text-muted-foreground">{alsoHere} more {alsoHere === 1 ? 'pin' : 'pins'} without a request at this location.</p>
      )}

      {record.kind === 'areas' && record.state !== 'sent' && record.coveredBy && (
        <p className="text-sm">Covered by <RequestLink request={record.coveredBy} /></p>
      )}
      {record.kind === 'areas' && record.supports.some(request => request.id !== record.coveredBy?.id) && (
        <p className="text-sm">Supports {record.supports.filter(request => request.id !== record.coveredBy?.id).map((request, index) => <span key={request.id}>{index > 0 && ', '}<RequestLink request={request} /></span>)}</p>
      )}
      {record.kind === 'requests' && record.supportingIds.length > 0 && (
        <p className="text-xs text-muted-foreground">Backed by {record.supportingIds.length} {record.supportingIds.length === 1 ? 'activity' : 'activities'} nearby. Those shown on the map are outlined.</p>
      )}

      {record.kind === 'areas' && record.pestDetails.map(line => <p key={line} className="font-body text-body-sm">{line}</p>)}

      <dl className="grid grid-cols-2 gap-x-md gap-y-sm rounded border bg-muted/35 p-md font-label text-label-sm">
        {record.kind === 'complaints' && (
          <>
            <MetaRow label="Complaint ID" value={record.complaintId} mono />
            <MetaRow label="311 Case #" value={record.caseNumber311} mono />
            <MetaRow label="Received" value={formatDay(record.dateDay)} />
            <MetaRow label="Inspector" value={record.technicianName || 'Unassigned'} />
          </>
        )}
        {record.kind === 'areas' && (
          <>
            <MetaRow label="Location ID" value={record.locationRecordId ? record.locationId : ''} mono />
            <MetaRow label="Baiting request" value={areaStateLabel(record)} />
            <MetaRow label="Observed" value={formatDay(record.dateDay)} />
            <MetaRow label="Added by" value={record.technicianName} />
            <MetaRow label="Complaint ID" value={record.complaintId} mono />
            <MetaRow label="Location type" value={record.locationType} />
            {record.failureStatus && <MetaRow label="Treatment failure notice" value={FAILURE_LABELS[record.failureStatus]} />}
            {record.pests.length > 0 && <MetaRow label="Seen" value={record.pests.join(', ')} />}
          </>
        )}
        {record.kind === 'requests' && (
          <>
            <MetaRow label="Request #" value={record.requestNumber} mono />
            <MetaRow label="Observed" value={formatDay(record.dateDay)} />
            <MetaRow label="Requested by" value={record.technicianName} />
            <MetaRow label="Pestec status" value={requestPestecLabel(record)} />
          </>
        )}
        {record.kind === 'pestec' && (
          <>
            <MetaRow label="Request #" value={record.requestNumber} mono />
            <MetaRow label="Date baited" value={formatDay(record.dateDay)} />
            <MetaRow label="Structure" value={[treatmentPointLabel(record.structureType), idText(record)].filter(Boolean).join(' · ')} />
            <MetaRow label="Visit type" value={record.visitType} />
            <MetaRow label="Bait product" value={record.baitProduct} />
            <MetaRow label="Bait eaten" value={record.baitEaten} />
            <MetaRow label="Pestec technician" value={record.pestecTechnician} />
            <MetaRow label="Standing water" value={record.standingWater} />
          </>
        )}
      </dl>

      {(record.kind === 'areas' || record.kind === 'requests') && record.signsObserved.length > 0 && (
        <div>
          <p className="mb-1 font-label text-label-sm font-medium text-muted-foreground">Signs observed</p>
          <p className="text-sm text-foreground">{record.signsObserved.join(', ')}</p>
        </div>
      )}

      {record.kind === 'pestec' && record.obstructed && record.obstructionTypes.length > 0 && (
        <div>
          <p className="mb-1 font-label text-label-sm font-medium text-muted-foreground">Obstructions reported</p>
          <p className="text-sm text-foreground">{record.obstructionTypes.join(', ')}</p>
        </div>
      )}

      {record.kind === 'pestec' && record.missingHardware.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Missing hardware: <span className="font-medium text-foreground">{record.missingHardware.join(', ')}</span>
          {record.hardwareReplaced ? ' (replaced)' : ''}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-sm pt-1">
        {access.data?.isSupervisor && (
          <Button asChild variant="outline" className="min-h-tap w-full font-label text-label-md">
            <Link to="/map/history" search={{ lat, lng }}><History className="h-4 w-4" aria-hidden="true" />Area history here</Link>
          </Button>
        )}
        {record.kind === 'areas' && record.requestId && (
          <Button asChild variant="outline" className="min-h-tap w-full font-label text-label-md">
            <Link to="/baiting-requests/$id" params={{ id: record.requestId }}>Open {record.requestNumber || 'baiting request'}</Link>
          </Button>
        )}
        {complaintLinkId && (
          <Link
            to="/complaints/$id"
            params={{ id: complaintLinkId }}
            className="inline-flex min-h-tap flex-1 items-center justify-center gap-1.5 rounded bg-primary px-md font-label text-label-md text-primary-foreground transition hover:bg-link"
          >
            Open complaint
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        )}
        {record.kind === 'pestec' && !complaintLinkId && (
          <Link
            to="/pestec"
            className="inline-flex min-h-tap flex-1 items-center justify-center gap-1.5 rounded bg-primary px-md font-label text-label-md text-primary-foreground transition hover:bg-link"
          >
            Pestec results
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        )}
        <a
          href={googleMapsUrl(lat, lng)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-tap items-center justify-center gap-1.5 rounded border bg-surface px-md font-label text-label-md text-link underline underline-offset-2 transition hover:bg-secondary"
        >
          Google Maps
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
        <a
          href={directionsUrl(lat, lng)} onClick={directionsFromHere}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-tap items-center justify-center gap-1.5 rounded border bg-surface px-md font-label text-label-md text-link underline underline-offset-2 transition hover:bg-secondary"
        >
          Get directions
          <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}


/** A request on the map carries its status and whether it only ever went to a test address. */
function RequestDeliveryBadge({ status, testOnly }: { status: string; testOnly: boolean }) {
  const delivery = DELIVERY_BADGES[testOnly ? 'test_send' : status === 'Sent to Pestec' ? 'sent' : 'not_sent'];
  return <Badge tone={delivery.tone}>{delivery.label}</Badge>;
}

/** One answer, with its label above it. A question nobody answered isn't shown. */
function MetaRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  if (!value) return null;
  return (
    <div className="min-w-0">
      <dt className="font-label text-label-sm font-medium text-muted-foreground">{label}</dt>
      <dd className={`break-words font-medium tabular-nums text-foreground ${mono ? 'font-mono text-mono-sm' : ''}`}>{value}</dd>
    </div>
  );
}
