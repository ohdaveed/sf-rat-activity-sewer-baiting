/// <reference types="bun-types/test" />
import { describe, expect, it, mock } from 'bun:test';

// Runs the real count against pretend rows.
let spots: Array<Record<string, unknown>> = [];
let failures: Array<Record<string, unknown>> = [];
mock.module('zitejs/db', () => ({
  zite: {
    sql: async ({ query }: { query: string }) => ({ rows: query.includes('"TreatmentFailures"') ? failures : query.includes('AS "locationRecordId"') ? spots : [] }),
    auth: { findAllUsers: async () => ({ records: [] }) },
  },
}));
const { loadReviewNavCount } = await import('./attention.server');

const spot = (id: string, location: string, locationRecordId = '', extra = {}) => ({
  id, location, locationRecordId, signsObserved: ['Droppings'], pestsObserved: ['Rats'], treatmentPoint: 'Catch basin', sentRequests: 0, ...extra,
});

describe('the number beside Review', () => {
  it('counts each location once, and each pin that has none', async () => {
    spots = [spot('a1', '884 47th Ave', 'l1'), spot('a2', '27 Ocean Ave', 'l2'), spot('a3', '27 Ocean Ave', 'l2'), spot('a4', 'DEMO corner'), spot('a5', 'Noriega St')];
    failures = [];
    expect(await loadReviewNavCount()).toEqual({ count: 4 });
  });
  it('leaves out what Review does not list', async () => {
    spots = [spot('a1', '884 47th Ave', 'l1', { treatmentPoint: 'None' })];
    expect(await loadReviewNavCount()).toEqual({ count: 0 });
  });
});
