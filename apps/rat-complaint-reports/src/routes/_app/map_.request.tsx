import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { SourceRequest } from '../../components/SourceRequest';

const searchSchema = z.object({
  area: z.string().min(1).optional().catch(undefined),
  lat: z.number().min(-90).max(90).optional().catch(undefined),
  lng: z.number().min(-180).max(180).optional().catch(undefined),
});

export const Route = createFileRoute('/_app/map_/request')({
  validateSearch: search => searchSchema.parse(search),
  head: () => ({ meta: [{ title: 'Request sewer baiting · SF Vector Activity and Treatment Tracker' }] }),
  component: SourceRequestPage,
});

function SourceRequestPage() {
  const { area, lat, lng } = Route.useSearch();
  return <SourceRequest key={`${area}:${lat}:${lng}`} areaId={area} start={lat !== undefined && lng !== undefined ? { latitude: lat, longitude: lng } : null} />;
}
