/// <reference types="bun-types/test" />
import { expect, it, mock } from 'bun:test';

// Loads the Review page's data from a pretend database.
const request = (id: string, pestecStatus: string | null, more: object = {}) => ({ id, requestNumber: `SBR-${id}`, locationOfSewer: `${id} Main St`, status: 'Not sent', pestecStatus, ...more });
mock.module('zitejs/db', () => ({
  zite: {
    sql: async ({ query }: { query: string }) => ({ rows: query.includes('COUNT(DISTINCT a.id) AS total') ? [{ total: '12', demo: '3' }] : [] }),
    auth: { findAllUsers: async () => ({ records: [] }) },
    locations: { findAll: async () => ({ records: [] }) },
    sewerBaitingRequests: {
      findAll: async () => ({ records: [
        request('new', null),
        request('test-sent', null, { demoSentAt: '2026-12-22T18:00:00Z' }),
        request('not-finished', 'Responded', { demoSentAt: '2026-12-22T18:00:00Z' }),
        request('treated', 'Treated', { demoSentAt: '2026-12-22T18:00:00Z' }),
        request('closed', 'Closed'),
      ] }),
    },
  },
}));
const { loadReviewBoard } = await import('./activity-review.server');

it('counts only requests still to send, as the Activity map does', async () => {
  const { saved } = await loadReviewBoard();
  expect(saved.map(item => item.id)).toEqual(['new', 'test-sent', 'not-finished']);
  expect(saved[0]).toEqual({ id: 'new', requestNumber: 'SBR-new', address: 'new Main St' });
});

it('says how much activity was sent lately, and how much of it is practice', async () => {
  expect((await loadReviewBoard()).sentLately).toEqual({ total: 12, demo: 3 });
});
