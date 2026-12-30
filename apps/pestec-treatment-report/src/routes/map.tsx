import { createFileRoute } from '@tanstack/react-router';
import { queryOptions, useSuspenseQuery } from '@tanstack/react-query';
import { MapPinOff } from 'lucide-react';
import { Skeleton } from '@project/components/ui/skeleton';
import { Loading } from '@project/components/ui/loading';
import { Card } from '@project/components/ui/card';
import { z } from 'zod';
import { PageShell } from '../components/PageShell';
import { SiteMap } from '../components/SiteMap';
import { getPestecMap, type MapLinkParams } from '../lib/activity-map.functions';

const searchSchema = z.object({
  v: z.coerce.number().int().optional().catch(undefined),
  sig: z.string().optional().catch(undefined),
});

const toLink = ({ v, sig }: z.infer<typeof searchSchema>): MapLinkParams | null => (v && v > 0 && sig && /^[0-9a-f]{64}$/.test(sig) ? { v, sig } : null);

const mapQuery = (link: MapLinkParams) => queryOptions({ queryKey: ['pestec-map', link], queryFn: () => getPestecMap({ data: link }), staleTime: 60_000 });

export const Route = createFileRoute('/map')({
  validateSearch: searchSchema,
  // The link is the key to this page, so other sites are told only which site it came from. Google needs that much to accept its map key.
  head: () => ({ meta: [{ title: 'Activity map · SF DPH' }, { name: 'robots', content: 'noindex, nofollow' }, { name: 'referrer', content: 'strict-origin' }] }),
  headers: () => ({ 'Cache-Control': 'private, no-store' }),
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => {
    const link = toLink(deps);
    if (link) await context.queryClient.query(mapQuery(link));
  },
  component: MapPage,
  pendingComponent: () => <Shell><Loading label="Loading the activity map"><Skeleton className="h-11" /><Skeleton className="h-80" /></Loading></Shell>,
});

const Shell = ({ children }: { children: React.ReactNode }) => (
  <PageShell wide title="Pestec activity map" footer="Report treatment results from the button in each baiting request email. Reports are public records.">{children}</PageShell>
);

function MapPage() {
  const link = toLink(Route.useSearch());
  return <Shell>{link ? <LoadedMap link={link} /> : <MapLinkProblem off={false} />}</Shell>;
}

function LoadedMap({ link }: { link: MapLinkParams }) {
  const { data } = useSuspenseQuery(mapQuery(link));
  return data.status === 'ok' ? <SiteMap sites={data.sites} /> : <MapLinkProblem off={data.status === 'off'} />;
}

function MapLinkProblem({ off }: { off: boolean }) {
  return (
    <Card asChild className="p-6 text-center">
      <section>
        <MapPinOff className="mx-auto h-10 w-10 text-muted-foreground" aria-hidden="true" />
        <h1 className="mt-3 text-xl font-bold">{off ? 'This map link no longer works' : 'This map link isn’t valid'}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{off ? 'DPH replaced it or turned it off. Ask your DPH contact for the new link.' : 'Check that you opened the whole link. If it still doesn’t work, ask your DPH contact for a new one.'}</p>
      </section>
    </Card>
  );
}
