import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { queryOptions, useSuspenseQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { listBaitingRequests } from '../../../lib/baiting.functions';
import { getMyAccess } from '../../../lib/reports.functions';
import {
  BAITING_LEVELS,
  BAITING_PESTEC_STATUS_FILTERS,
  BAITING_RANGES,
  BAITING_SIGNS,
  BAITING_SORT_FIELDS,
  BAITING_STATUS_FILTERS,
} from '../../../lib/baiting.types';
import type { BaitingListFilters } from '../../../lib/baiting.types';
import { BaitingRequestsListView, BaitingRequestsLoading } from '../../../components/BaitingRequestsList';

const searchSchema = z.object({
  who: z.enum(['mine', 'all']).optional().catch(undefined),
  q: z.string().optional().catch(undefined),
  status: z.enum(BAITING_STATUS_FILTERS).optional().catch(undefined),
  pestecStatus: z.enum(BAITING_PESTEC_STATUS_FILTERS).optional().catch(undefined),
  sign: z.enum(BAITING_SIGNS).optional().catch(undefined),
  level: z.enum(BAITING_LEVELS).optional().catch(undefined),
  tech: z.string().optional().catch(undefined),
  range: z.enum(BAITING_RANGES).optional().catch(undefined),
  sortBy: z.enum(BAITING_SORT_FIELDS).optional().catch(undefined),
  sortDir: z.enum(['asc', 'desc']).optional().catch(undefined),
  page: z.coerce.number().int().min(0).optional().catch(undefined),
});

function toFilters(search: z.infer<typeof searchSchema>): BaitingListFilters {
  return {
    who: search.who ?? 'all',
    q: search.q ?? '',
    status: search.status ?? 'All',
    pestecStatus: search.pestecStatus ?? 'All',
    sign: search.sign ?? '',
    level: search.level ?? '',
    tech: search.tech ?? '',
    range: search.range ?? 'all',
    sortBy: search.sortBy ?? 'dateObserved',
    sortDir: search.sortDir ?? 'desc',
    page: search.page ?? 0,
  };
}

const baitingListQuery = (filters: BaitingListFilters) =>
  queryOptions({
    queryKey: ['baiting', 'list', filters],
    queryFn: () =>
      listBaitingRequests({
        data: {
          ...filters,
          sign: filters.sign as '' | (typeof BAITING_SIGNS)[number],
          level: filters.level as '' | (typeof BAITING_LEVELS)[number],
        },
      }),
    staleTime: 30_000,
  });

export const Route = createFileRoute('/_app/baiting-requests/')({
  validateSearch: search => searchSchema.parse(search),
  head: () => ({ meta: [{ title: 'Baiting requests · SF Vector Activity and Treatment Tracker' }] }),
  loaderDeps: ({ search }) => toFilters(search),
  loader: async ({ context, deps }) => {
    await Promise.all([
      context.queryClient.query(baitingListQuery(deps)).catch(() => undefined),
      context.queryClient.query({ queryKey: ['supervisors', 'me'], queryFn: () => getMyAccess(), staleTime: 60_000 }).catch(() => undefined),
    ]);
  },
  pendingComponent: BaitingRequestsLoading,
  component: BaitingRequestsPage,
});

function BaitingRequestsPage() {
  const navigate = useNavigate({ from: Route.fullPath });
  const search = Route.useSearch();
  const filters = toFilters(search);
  const { data } = useSuspenseQuery(baitingListQuery(filters));

  const handleChange = (next: BaitingListFilters) => {
    navigate({
      search: {
        who: next.who === 'all' ? undefined : next.who,
        q: next.q.trim() ? next.q : undefined,
        status: next.status === 'All' ? undefined : next.status,
        pestecStatus: next.pestecStatus === 'All' ? undefined : next.pestecStatus,
        sign: (next.sign || undefined) as (typeof BAITING_SIGNS)[number] | undefined,
        level: (next.level || undefined) as (typeof BAITING_LEVELS)[number] | undefined,
        tech: next.tech || undefined,
        range: next.range === 'all' ? undefined : next.range,
        sortBy: next.sortBy === 'dateObserved' ? undefined : next.sortBy,
        sortDir: next.sortDir === 'desc' ? undefined : next.sortDir,
        page: next.page === 0 ? undefined : next.page,
      },
      replace: true,
      resetScroll: false,
    });
  };

  return <BaitingRequestsListView data={data} filters={filters} onFiltersChange={handleChange} />;
}
