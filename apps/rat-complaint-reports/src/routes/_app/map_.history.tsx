import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { z } from 'zod';
import { AreaHistory } from '../../components/AreaHistory';
import { DEFAULT_AREA_FEET, isAreaFeet } from '../../lib/area-history';
import { getAreaHistory } from '../../lib/activity-map.functions';
import { getMyAccess } from '../../lib/reports.functions';

const searchSchema = z.object({
  lat: z.number().min(-90).max(90).optional().catch(undefined),
  lng: z.number().min(-180).max(180).optional().catch(undefined),
  feet: z.number().refine(isAreaFeet).optional().catch(undefined),
});

export const Route = createFileRoute('/_app/map_/history')({
  validateSearch: search => searchSchema.parse(search),
  head: () => ({ meta: [{ title: 'Area history · SF Vector Activity and Treatment Tracker' }] }),
  loaderDeps: ({ search }) => ({ lat: search.lat, lng: search.lng, feet: search.feet ?? DEFAULT_AREA_FEET }),
  loader: async ({ context, deps }) => {
    const access = await context.queryClient.query({ queryKey: ['supervisors', 'me'], queryFn: () => getMyAccess(), staleTime: 60_000 }).catch(() => null);
    if (!access?.isSupervisor || deps.lat === undefined || deps.lng === undefined) return;
    await context.queryClient.query({
      queryKey: ['activityMap', 'area', deps.lat, deps.lng, deps.feet],
      queryFn: () => getAreaHistory({ data: { latitude: deps.lat!, longitude: deps.lng!, feet: deps.feet } }),
    }).catch(() => undefined);
  },
  component: AreaHistoryPage,
});

function AreaHistoryPage() {
  const { lat, lng, feet } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  return (
    <AreaHistory
      center={lat !== undefined && lng !== undefined ? { latitude: lat, longitude: lng } : null}
      feet={feet !== undefined && isAreaFeet(feet) ? feet : DEFAULT_AREA_FEET}
      onChange={next => void navigate({
        search: { lat: next.center?.latitude, lng: next.center?.longitude, feet: next.feet === DEFAULT_AREA_FEET ? undefined : next.feet },
        replace: true,
        resetScroll: false,
      })}
    />
  );
}
