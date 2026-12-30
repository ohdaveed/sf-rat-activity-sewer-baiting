import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { queryOptions, useSuspenseQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { getActivityMapData } from '../../lib/activity-map.functions';
import { MAP_LAYERS, MAP_LEVELS, MAP_PESTS, MAP_RANGES, MAP_SIGNS } from '../../lib/activity-map.types';
import type { MapFilterState, MapLayer, MapPest, MapRange } from '../../lib/activity-map.types';
import { DEFAULT_MAP_FILTERS, levelForPest } from '../../lib/map-filters';
import { AREA_MEASURES, DEFAULT_AREA_MEASURE, DEFAULT_MAP_VIEW, MAP_VIEWS, defaultRangeFor, rangeForLink } from '../../lib/map-areas';
import type { AreaViewState } from '../../components/ActivityAreas';
import { ActivityMapLoading, ActivityMapView } from '../../components/ActivityMap';

const activityMapQuery = () =>
  queryOptions({
    queryKey: ['activityMap', 'data'],
    queryFn: () => getActivityMapData(),
    staleTime: 30_000,
  });

const VALID_LAYERS = new Set<string>(MAP_LAYERS);

function parseLayers(raw: string | undefined): MapLayer[] {
  if (raw === undefined) return [...DEFAULT_MAP_FILTERS.layers];
  if (raw === 'none') return [];
  const parsed = raw
    .split(',')
    .map(item => item.trim())
    .filter((item): item is MapLayer => VALID_LAYERS.has(item));
  return parsed.length ? MAP_LAYERS.filter(layer => parsed.includes(layer)) : [...DEFAULT_MAP_FILTERS.layers];
}

function serializeLayers(layers: MapLayer[]): string | undefined {
  if (layers.length === 0) return 'none';
  if (
    layers.length === DEFAULT_MAP_FILTERS.layers.length
    && DEFAULT_MAP_FILTERS.layers.every(layer => layers.includes(layer))
  ) {
    return undefined;
  }
  return MAP_LAYERS.filter(layer => layers.includes(layer)).join(',');
}

const searchSchema = z.object({
  layers: z.string().optional().catch(undefined),
  pest: z.enum(MAP_PESTS).optional().catch(undefined),
  // Existing links with a rat-sign filter now open with the Rats filter selected.
  sign: z.enum(MAP_SIGNS).optional().catch(undefined),
  level: z.enum(MAP_LEVELS).optional().catch(undefined),
  tech: z.string().optional().catch(undefined),
  repeats: z.literal(true).optional().catch(undefined),
  action: z.literal(true).optional().catch(undefined),
  range: z.enum(MAP_RANGES).optional().catch(undefined),
  view: z.enum(MAP_VIEWS).optional().catch(undefined),
  count: z.enum(AREA_MEASURES).optional().catch(undefined),
  compare: z.literal(true).optional().catch(undefined),
});

export const Route = createFileRoute('/_app/map')({
  validateSearch: search => searchSchema.parse(search),
  head: () => ({ meta: [{ title: 'Activity map · SF Vector Activity and Treatment Tracker' }] }),
  loader: ({ context }) => context.queryClient.query(activityMapQuery()),
  pendingComponent: ActivityMapLoading,
  component: ActivityMapPage,
});

function ActivityMapPage() {
  const navigate = useNavigate({ from: Route.fullPath });
  const search = Route.useSearch();
  const { data } = useSuspenseQuery(activityMapQuery());

  const view = search.view ?? DEFAULT_MAP_VIEW;
  const pest = search.pest ?? (search.sign ? 'Rats' : '');
  const filters: MapFilterState = {
    layers: parseLayers(search.layers),
    pest,
    level: levelForPest(pest, search.level ?? ''),
    tech: search.tech ?? '',
    repeats: search.repeats ?? false,
    needsAction: search.action ?? false,
    range: search.range ?? defaultRangeFor(view),
  };

  const areaView: AreaViewState = {
    view,
    measure: search.count ?? DEFAULT_AREA_MEASURE,
    compare: search.compare ?? false,
  };

  const rangeFor = (next: MapFilterState, nextView: AreaViewState) =>
    rangeForLink({ view, nextView: nextView.view, range: filters.range, nextRange: next.range, inLink: search.range });

  const handleChange = (next: MapFilterState, nextView: AreaViewState, range: MapRange | undefined) => {
    navigate({
      search: {
        view: nextView.view === DEFAULT_MAP_VIEW ? undefined : nextView.view,
        count: nextView.measure === DEFAULT_AREA_MEASURE ? undefined : nextView.measure,
        compare: nextView.compare || undefined,
        layers: serializeLayers(next.layers),
        pest: (next.pest || undefined) as MapPest | undefined,
        sign: undefined,
        level: (next.level || undefined) as (typeof MAP_LEVELS)[number] | undefined,
        tech: next.tech || undefined,
        repeats: next.repeats || undefined,
        action: next.needsAction || undefined,
        range,
      },
      replace: true,
      resetScroll: false,
    });
  };

  return (
    <ActivityMapView
      data={data}
      filters={filters}
      onFiltersChange={next => handleChange(next, areaView, rangeFor(next, areaView))}
      areaView={areaView}
      // Changing only the view leaves a range nobody picked to the next view.
      onAreaViewChange={(nextView, nextFilters) => handleChange(nextFilters ?? filters, nextView, nextFilters ? rangeFor(nextFilters, nextView) : search.range)}
      linkView={search.view}
    />
  );
}
