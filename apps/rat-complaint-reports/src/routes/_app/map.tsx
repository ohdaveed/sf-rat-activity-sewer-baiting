import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { queryOptions, useSuspenseQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { getActivityMapData } from '../../lib/activity-map.functions';
import { MAP_LAYERS, MAP_LEVELS, MAP_RANGES, MAP_SIGNS } from '../../lib/activity-map.types';
import type { MapFilterState, MapLayer, MapRange } from '../../lib/activity-map.types';
import { DEFAULT_MAP_FILTERS } from '../../lib/map-filters';
import { ActivityMapLoading, ActivityMapView } from '../../components/ActivityMap';

const activityMapQuery = () =>
  queryOptions({
    queryKey: ['activityMap', 'data'],
    queryFn: () => getActivityMapData(),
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
  sign: z.enum(MAP_SIGNS).optional().catch(undefined),
  level: z.enum(MAP_LEVELS).optional().catch(undefined),
  tech: z.string().optional().catch(undefined),
  repeats: z.literal(true).optional().catch(undefined),
  range: z.enum(MAP_RANGES).optional().catch(undefined),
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

  const filters: MapFilterState = {
    layers: parseLayers(search.layers),
    sign: search.sign ?? '',
    level: search.level ?? '',
    tech: search.tech ?? '',
    repeats: search.repeats ?? false,
    range: (search.range ?? DEFAULT_MAP_FILTERS.range) as MapRange,
  };

  const handleFiltersChange = (next: MapFilterState) => {
    navigate({
      search: {
        layers: serializeLayers(next.layers),
        sign: (next.sign || undefined) as (typeof MAP_SIGNS)[number] | undefined,
        level: (next.level || undefined) as (typeof MAP_LEVELS)[number] | undefined,
        tech: next.tech || undefined,
        repeats: next.repeats || undefined,
        range: next.range === DEFAULT_MAP_FILTERS.range ? undefined : next.range,
      },
      replace: true,
      resetScroll: false,
    });
  };

  return <ActivityMapView data={data} filters={filters} onFiltersChange={handleFiltersChange} />;
}
