import { createFileRoute } from '@tanstack/react-router';
import { queryOptions, useSuspenseQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { getPestecRequest } from '../../lib/pestec.functions';
import type { LinkParams } from '../../lib/pestec-form';
import { TreatmentForm } from '../../components/TreatmentForm';
import { LinkProblem, PageShell } from '../../components/PageShell';

const searchSchema = z.object({
  v: z.coerce.number().int().optional().catch(undefined),
  exp: z.coerce.number().int().optional().catch(undefined),
  sig: z.string().optional().catch(undefined),
});

const requestQuery = (link: LinkParams) => queryOptions({
  queryKey: ['sewerBaitingRequests', 'pestec-link', link],
  queryFn: () => getPestecRequest({ data: link }),
  staleTime: 60_000,
});

const toLink = (requestId: string, search: z.infer<typeof searchSchema>): LinkParams | null => {
  if (!search.v || search.exp === undefined || !search.sig || !/^[0-9a-f]{64}$/.test(search.sig)) return null;
  return { requestId, v: search.v, exp: search.exp, sig: search.sig };
};

export const Route = createFileRoute('/respond/$requestId')({
  validateSearch: searchSchema,
  head: () => ({ meta: [{ title: 'Report treatment results · SF DPH' }, { name: 'robots', content: 'noindex, nofollow' }, { name: 'referrer', content: 'no-referrer' }] }),
  // Each link is private to one request: never cache the page at the edge.
  headers: () => ({ 'Cache-Control': 'private, no-store' }),
  loaderDeps: ({ search }) => search,
  loader: async ({ context, params, deps }) => {
    const link = toLink(params.requestId, deps);
    if (link) await context.queryClient.query(requestQuery(link));
  },
  component: RespondPage,
  pendingComponent: () => <PageShell><div className="animate-pulse space-y-4"><div className="h-40 rounded-2xl bg-muted" /><div className="h-64 rounded-2xl bg-muted" /></div></PageShell>,
});

function RespondPage() {
  const { requestId } = Route.useParams();
  const search = Route.useSearch();
  const link = toLink(requestId, search);
  if (!link) return <PageShell><LinkProblem kind="invalid" /></PageShell>;
  return <PageShell><LoadedForm link={link} /></PageShell>;
}

function LoadedForm({ link }: { link: LinkParams }) {
  const { data } = useSuspenseQuery(requestQuery(link));
  if (data.status !== 'ok') return <LinkProblem kind={data.status} />;
  return <TreatmentForm link={link} request={data.request} baitProducts={data.baitProducts} visits={data.visits} />;
}
