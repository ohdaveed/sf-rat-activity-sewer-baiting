import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { z } from 'zod';
import { getPestecRequest, markPestecLinkOpened } from '../../lib/pestec.functions';
import type { LinkParams } from '../../lib/pestec-form';
import { TreatmentForm } from '../../components/TreatmentForm';
import { LinkProblem, PageShell } from '../../components/PageShell';

const searchSchema = z.object({
  v: z.coerce.number().int().optional().catch(undefined),
  exp: z.coerce.number().int().optional().catch(undefined),
  sig: z.string().optional().catch(undefined),
  // Set by the baiting request email's Confirm receipt button. Not signed: it can only acknowledge.
  confirm: z.coerce.number().int().optional().catch(undefined),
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
  return <PageShell wide="computer"><LoadedForm link={link} confirm={search.confirm === 1} /></PageShell>;
}

function LoadedForm({ link, confirm }: { link: LinkParams; confirm: boolean }) {
  const { data } = useSuspenseQuery(requestQuery(link));
  const queryClient = useQueryClient();
  const refresh = async () => {
    const fresh = await queryClient.fetchQuery({ ...requestQuery(link), staleTime: 0, networkMode: 'always' });
    return fresh.status === 'ok' ? fresh.allVisits : [];
  };
  const ok = data.status === 'ok';
  // Record the open (and receipt) from the page, after it has rendered in a browser: never
  // from the loader, so mail-scanner previews and link prefetches don't count.
  const opened = useMutation({ mutationFn: () => markPestecLinkOpened({ data: { link, acknowledge: confirm } }) });
  const sent = useRef(false);
  useEffect(() => {
    if (!ok || sent.current) return;
    sent.current = true;
    opened.mutate();
  }, [ok, opened]);
  if (data.status !== 'ok') return <LinkProblem kind={data.status} />;
  const acknowledged = confirm && opened.data?.acknowledged;
  return (
    <div className="space-y-5">
      {confirm && opened.isPending && <div className="h-11 animate-pulse rounded-lg bg-muted" />}
      {acknowledged && (
        <section role="status" className="flex min-h-11 items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-primary" />
          <p className="min-w-0 font-semibold">Receipt confirmed — DPH knows you have {data.request.requestNumber}.</p>
        </section>
      )}
      {confirm && opened.isError && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">Your receipt could not be recorded. Try the Confirm receipt button again, or reply to the email.</p>}
      <TreatmentForm link={link} request={data.request} baitProducts={data.baitProducts} visits={data.visits} allVisits={data.allVisits} onRefresh={refresh} />
    </div>
  );
}
