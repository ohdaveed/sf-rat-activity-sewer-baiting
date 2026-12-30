/// <reference types="bun-types/test" />
import { expect, it, mock } from 'bun:test';

// Requests linked to other complaints. "gone" was deleted, but its id is still on the activity.
const elsewhere = [{ id: 'sent-elsewhere', sentToPestecAt: '2026-12-22T18:00:00Z' }, { id: 'open-elsewhere', sentToPestecAt: null }];
const asked: string[][] = [];
mock.module('zitejs/db', () => ({
  zite: {
    sewerBaitingRequests: {
      findAll: async ({ filters }: { filters: { id: { in: string[] } } }) => {
        asked.push(filters.id.in);
        return { records: elsewhere.filter(request => filters.id.in.includes(request.id)) };
      },
    },
  },
}));
const { loadAreaStates } = await import('./activity-state.server');

const areas = {
  moved: { sewerBaitingRequests: ['sent-elsewhere'] },
  open: { sewerBaitingRequests: ['open-elsewhere'] },
  here: { sewerBaitingRequests: ['here'] },
  gone: { sewerBaitingRequests: ['gone'] },
  none: {},
};

it('counts a request that belongs to another complaint', async () => {
  const state = await loadAreaStates(Object.values(areas), [{ id: 'here', sentToPestecAt: '2026-12-20T18:00:00Z' }]);
  expect(state(areas.moved)).toBe('sent');
  expect(state(areas.open)).toBe('in_request');
  expect(state(areas.here)).toBe('sent');
  expect(state(areas.gone)).toBe('unsent');
  expect(state(areas.none)).toBe('unsent');
});

it('looks up only the requests the page has not read, and nothing when it has them all', async () => {
  asked.length = 0;
  await loadAreaStates([areas.here, areas.moved, areas.moved], [{ id: 'here' }]);
  expect(asked).toEqual([['sent-elsewhere']]);
  await loadAreaStates([areas.here, areas.none], [{ id: 'here' }]);
  expect(asked).toHaveLength(1);
});
