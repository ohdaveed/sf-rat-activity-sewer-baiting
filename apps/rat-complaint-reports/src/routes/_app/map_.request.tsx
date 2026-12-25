import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { SourceRequest } from '../../components/SourceRequest';
import { getActivityMapData } from '../../lib/activity-map.functions';
import { getSourceActivity, listNotesForComplaints } from '../../lib/source-request.functions';
import { getMyAccess, listPestecRecipients } from '../../lib/reports.functions';
import { needsTreatment } from '../../lib/locations';

const searchSchema = z.object({
  area: z.string().min(1).optional().catch(undefined),
  lat: z.number().min(-90).max(90).optional().catch(undefined),
  lng: z.number().min(-180).max(180).optional().catch(undefined),
});

export const Route = createFileRoute('/_app/map_/request')({
  validateSearch: search => searchSchema.parse(search),
  head: () => ({ meta: [{ title: 'Request baiting · SF Vector Activity and Treatment Tracker' }] }),
  loaderDeps: ({ search }) => ({ area: search.area }),
  loader: async ({ context, deps }) => {
    const access = await context.queryClient.query({ queryKey: ['supervisors', 'me'], queryFn: () => getMyAccess(), staleTime: 60_000 }).catch(() => null);
    if (!access?.isSupervisor) return;
    const [map] = await Promise.all([
      context.queryClient.query({ queryKey: ['activityMap', 'data'], queryFn: () => getActivityMapData() }).catch(() => null),
      context.queryClient.query({ queryKey: ['pestec', 'recipients'], queryFn: () => listPestecRecipients() }).catch(() => undefined),
    ]);
    const opened = map?.areas.find(area => area.id === deps.area);
    if (opened && opened.state === 'unsent' && !opened.coveredBy && !opened.noActivityObserved && !opened.otherPestsOnly && needsTreatment(opened.treatmentPoint) && opened.latitude !== null && opened.longitude !== null) {
      const details = await context.queryClient.query({ queryKey: ['activityMap', 'source', opened.id], queryFn: () => getSourceActivity({ data: { id: opened.id } }) }).catch(() => null);
      const complaintIds = [...new Set(details?.complaintIds ?? [])].sort().slice(0, 20);
      if (complaintIds.length) await context.queryClient.query({
        queryKey: ['complaints', 'staffNotes', complaintIds],
        queryFn: () => listNotesForComplaints({ data: { complaintIds } }),
        staleTime: 60_000,
      }).catch(() => undefined);
    }
  },
  component: SourceRequestPage,
});

function SourceRequestPage() {
  const { area, lat, lng } = Route.useSearch();
  return <SourceRequest key={`${area}:${lat}:${lng}`} areaId={area} start={lat !== undefined && lng !== undefined ? { latitude: lat, longitude: lng } : null} />;
}
