/// <reference types="bun-types/test" />
import { describe, expect, it, mock } from 'bun:test';

// Runs the real count against pretend rows.
let spots: Array<Record<string, unknown>> = [];
let failures: Array<Record<string, unknown>> = [];
let addresses: Record<string, string> = {};
mock.module('zitejs/db', () => ({
  zite: {
    sql: async ({ query }: { query: string }) => ({ rows: query.includes('"TreatmentFailures"') ? failures : query.includes('AS "locationRecordId"') ? spots : [] }),
    auth: { findAllUsers: async () => ({ records: [] }) },
    locations: { findAll: async ({ filters }: { filters: { id: { in: string[] } } }) => ({ records: filters.id.in.map(id => ({ id, address: addresses[id] })) }) },
  },
}));
const { loadReviewNavCount } = await import('./attention.server');

const spot = (id: string, location: string, locationRecordId = '', extra = {}) => ({
  id, location, locationRecordId, signsObserved: ['Droppings'], pestsObserved: ['Rats'], treatmentPoint: 'Catch basin', sentRequests: 0, ...extra,
});

describe('the number beside Review', () => {
  it('counts demo records on their own, by the location’s address when the pin has a location', async () => {
    addresses = { l1: '884 47th Ave', l2: 'DEMO 27 - Ocean Ave' };
    // l1's pin says DEMO but its location doesn't, so Review keeps showing it.
    spots = [spot('a1', 'DEMO pin', 'l1'), spot('a2', '27 Ocean Ave', 'l2'), spot('a3', '27 Ocean Ave', 'l2'), spot('a4', 'TEST corner'), spot('a5', 'Noriega St')];
    failures = [];
    expect(await loadReviewNavCount()).toEqual({ count: 4, demo: 2 });
  });
  it('leaves out what Review does not list', async () => {
    addresses = { l1: 'DEMO 1' };
    spots = [spot('a1', 'DEMO 1', 'l1', { treatmentPoint: 'None' })];
    expect(await loadReviewNavCount()).toEqual({ count: 0, demo: 0 });
  });
});
