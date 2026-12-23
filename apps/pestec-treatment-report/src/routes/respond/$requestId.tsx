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
  return <PageShell><LoadedForm link={link} confirm={search.confirm === 1} /></PageShell>;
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
      {confirm && opened.isPending && <div className="h-20 animate-pulse rounded-2xl bg-muted" />}
      {acknowledged && (
        <section role="status" className="flex items-start gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-4 sm:p-5">
          <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-primary" />
          <div className="min-w-0">
            <h1 className="font-bold">Thanks, DPH knows you have {data.request.requestNumber}</h1>
            <p className="mt-1 text-sm text-muted-foreground">After you bait, report what you did from this page or the Report treatment results button in the same email.</p>
          </div>
        </section>
      )}
      {confirm && opened.isError && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">Your receipt could not be recorded. Try the Confirm receipt button again, or reply to the email.</p>}
      <TreatmentForm link={link} request={data.request} baitProducts={data.baitProducts} visits={data.visits} allVisits={data.allVisits} onRefresh={refresh} />
    </div>
  );
}
