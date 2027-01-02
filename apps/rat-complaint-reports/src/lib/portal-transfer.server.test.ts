/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';

type Row = Record<string, unknown>;
let rows: Row[] = [];
let asked = '';
mock.module('zitejs/db', () => ({ zite: { sql: async ({ query, params }: { query: string; params: unknown[] }) => {
  asked = query;
  const offset = Number(params[0] ?? 0);
  const limit = Number(query.match(/LIMIT (\d+)/)?.[1] ?? 0);
  return { rows: rows.slice(offset, offset + limit) };
} } }));
const { loadPortalTransfers } = await import('./portal-transfer.server');

const record = (index: number, entered: boolean): Row => ({
  id: `application-${index}`, activityId: `activity-${index}`, product: index % 2 ? 'FourStar Briquet' : 'CocoBear Oil',
  registration: '83362-3-AA', amount: 1, unit: index % 2 ? 'Briquets' : 'fl oz', appliedAt: '2026-12-29',
  applicator: 'Staff member', location: 'Test location', locationComments: '', corrections: null,
  purHistory: entered ? JSON.stringify([{ inPur: { product: 'Example', registration: '83362-3-AA', amount: 1, unit: 'Briquets' }, by: 'Staff', at: '2026-12-30T12:00:00.000Z' }]) : null,
});

beforeEach(() => { rows = Array.from({ length: 120 }, (_, index) => record(index, index % 2 === 0)); });

describe('portal transfer paging', () => {
  it('returns only applications not marked in PUR and resumes at the next matching record', async () => {
    const first = await loadPortalTransfers({ cursor: 0, all: false });
    expect(first.records).toHaveLength(50);
    expect(first.records.every(item => item.id.endsWith('1') || item.id.endsWith('3') || item.id.endsWith('5') || item.id.endsWith('7') || item.id.endsWith('9'))).toBe(true);
    expect(first).toMatchObject({ hasMore: true, nextCursor: 100 });
    const second = await loadPortalTransfers({ cursor: first.nextCursor!, all: false });
    expect(second.records).toHaveLength(10);
    expect(second).toMatchObject({ hasMore: false, nextCursor: null });
  });

  it('shows entered records in All mode and paginates the matching application rows', async () => {
    const first = await loadPortalTransfers({ cursor: 0, all: true });
    expect(first.records).toHaveLength(50);
    expect(first.records.some(item => item.purHistory.length > 0)).toBe(true);
    expect(first).toMatchObject({ hasMore: true, nextCursor: 50 });
  });

  it('offers only what the monthly PUR summary counts: staff work in San Francisco, not practice and not a mistake', async () => {
    await loadPortalTransfers({ cursor: 0, all: true });
    for (const rule of [`NOT COALESCE(p."enteredByMistake", false)`, `"staff"."pesticideApplicationsId" = p.id`, `COALESCE(p."location", '') NOT ILIKE 'TEST%'`, `COALESCE(p."location", '') NOT ILIKE 'DEMO%'`, `LIKE '941%'`]) expect(asked).toContain(rule);
  });
});
