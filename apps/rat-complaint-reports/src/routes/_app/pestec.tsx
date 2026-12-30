import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { queryOptions, useSuspenseQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { getPestecDashboard, rangeDaysSchema } from '../../lib/pestec-dashboard.functions';
import type { DashboardRange } from '../../lib/pestec-dashboard.types';
import { DASHBOARD_TABS, PestecDashboardLoading, PestecDashboardView } from '../../components/PestecDashboard';

const dashboardQuery = (rangeDays: DashboardRange) => queryOptions({
  queryKey: ['pestecTreatmentVisits', 'dashboard', rangeDays],
  queryFn: () => getPestecDashboard({ data: { rangeDays } }),
  staleTime: 30_000,
});

// Period and tab live in the address (e.g. /pestec?range=30&tab=sewer), so links and Back keep them.
const searchSchema = z.object({
  range: z.coerce.number().pipe(rangeDaysSchema).optional().catch(undefined),
  tab: z.enum(DASHBOARD_TABS).optional().catch(undefined),
});

export const Route = createFileRoute('/_app/pestec')({
  validateSearch: search => searchSchema.parse(search),
  head: () => ({ meta: [{ title: 'Pestec results · SF Vector Activity and Treatment Tracker' }] }),
  loaderDeps: ({ search }) => ({ range: search.range ?? 90 }),
  loader: ({ context, deps }) => context.queryClient.query(dashboardQuery(deps.range)),
  pendingComponent: PestecDashboardLoading,
  component: PestecDashboardPage,
});

function PestecDashboardPage() {
  const navigate = useNavigate({ from: Route.fullPath });
  const { range = 90, tab = 'awaiting' } = Route.useSearch();
  const { data } = useSuspenseQuery(dashboardQuery(range));
  return (
    <PestecDashboardView
      data={data} range={range} tab={tab}
      onRangeChange={next => navigate({ search: prev => ({ ...prev, range: next === 90 ? undefined : next }), replace: true, resetScroll: false })}
      onTabChange={next => navigate({ search: prev => ({ ...prev, tab: next === 'awaiting' ? undefined : next }), replace: true, resetScroll: false })}
    />
  );
}
