/// <reference types="bun-types/test" />
import { describe, expect, it, mock } from 'bun:test';

let answer: (call: { query: string; params: unknown[] }) => Record<string, unknown>[] = () => [];
let calls: Array<{ query: string; params: unknown[] }> = [];
mock.module('zitejs/db', () => ({ zite: { sql: async (call: (typeof calls)[number]) => { calls.push(call); return { rows: answer(call) }; } } }));
const { findQueuePage } = await import('./complaint-list.server');

/** The value the query was given for "leave out closed complaints". */
const leavesOutClosed = async (status: 'Active' | 'Active and closed' | 'Closed' | 'Needs attention' | 'Archived') => {
  calls = [];
  await findQueuePage({ userId: 'u1', who: 'all', q: 'market', status, page: 0 });
  const { query, params } = calls[0]!;
  const index = Number(/NOT \$(\d+)::boolean OR c\."status" IS DISTINCT FROM 'Closed'/.exec(query)?.[1]);
  return params[index - 1];
};

describe('the Active filter', () => {
  it('leaves out closed complaints', async () => {
    expect(await leavesOutClosed('Active')).toBe(true);
  });
  it('is the only filter that does', async () => {
    for (const status of ['Active and closed', 'Closed', 'Needs attention', 'Archived'] as const) expect(await leavesOutClosed(status)).toBe(false);
  });
  it('gives every query one value for each placeholder', async () => {
    calls = [];
    await findQueuePage({ userId: 'u1', who: 'all', q: '', status: 'Active', page: 2 });
    expect(calls).toHaveLength(2);
    for (const { query, params } of calls) expect(Math.max(...[...query.matchAll(/\$(\d+)/g)].map(match => Number(match[1])))).toBe(params.length);
  });
});

describe('a page past the end of the list', () => {
  /** 30 complaints: page 0 has 25 and page 1 the last 5. */
  const thirty = ({ query, params }: { query: string; params: unknown[] }) => {
    if (!query.includes('OFFSET')) return [{ total: 30 }];
    return Array.from({ length: 30 }, (_, index) => ({ id: `c${index}`, total: 30 })).slice(Number(params.at(-1)), Number(params.at(-1)) + 25);
  };
  const open = async (page: number) => { const found = await findQueuePage({ userId: 'u1', who: 'all', q: '', status: 'Active', page }); return [found.page, found.ids.length, found.total]; };
  it('gives the last page that has complaints', async () => {
    answer = thirty;
    expect(await open(9)).toEqual([1, 5, 30]);
    expect(await open(1)).toEqual([1, 5, 30]);
    answer = ({ query }) => (query.includes('OFFSET') ? [] : [{ total: 0 }]);
    expect(await open(9)).toEqual([0, 0, 0]);
    answer = () => [];
  });
});
