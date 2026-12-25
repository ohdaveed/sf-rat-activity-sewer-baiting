/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';

// Runs the real save and loaders against pretend tables.
let visit: Record<string, unknown> | undefined;
let updates: Array<Record<string, unknown>> = [];
let places: Array<Record<string, unknown>> = [];
mock.module('zitejs/start', () => ({ ZiteError: class extends Error { constructor(public code: string, message: string) { super(message); } } }));
mock.module('zitejs/db', () => ({
  zite: {
    sql: async ({ params }: { params: string[] }) => ({ rows: params[0] === 'boss@sfdph.org' ? [{}] : [] }),
    pestecTreatmentVisits: {
      findOne: async () => visit,
      findAll: async () => ({ records: visit ? [visit] : [] }),
      update: async ({ record }: { record: Record<string, unknown> }) => { updates.push(record); },
    },
    pestecTreatmentLocations: { findAll: async () => ({ records: places }) },
  },
}));
const { saveVisitReview } = await import('./visit-review.server');
const { loadPestecResponses, loadStaffPestecResponses } = await import('./pestec-staff.server');

const technician = { id: 'u1', email: 'tech@sfdph.org' };
const supervisor = { id: 'u2', email: 'boss@sfdph.org' };

beforeEach(() => { visit = { id: 'v1', reviewStatus: 'New' }; updates = []; places = []; });

describe('saving a review', () => {
  it('refuses a technician whose page was loaded before the report was flagged', async () => {
    visit = { id: 'v1', reviewStatus: 'Needs follow-up', reviewNote: 'Call PG&E' };
    for (const status of ['Reviewed', 'New'] as const) {
      await expect(saveVisitReview({ visitId: 'v1', status }, technician)).rejects.toThrow('Only a supervisor can clear a follow-up.');
    }
    expect(updates).toEqual([]);
  });
  it('lets anyone flag, and replace the note of a flagged report', async () => {
    await saveVisitReview({ visitId: 'v1', status: 'Needs follow-up', note: 'Call PG&E' }, technician);
    visit = { id: 'v1', reviewStatus: 'Needs follow-up', reviewNote: 'Call PG&E' };
    await saveVisitReview({ visitId: 'v1', status: 'Needs follow-up', note: 'Call again' }, technician);
    expect(updates).toMatchObject([
      { reviewStatus: 'Needs follow-up', reviewNote: 'Call PG&E', reviewedBy: ['u1'] },
      { reviewStatus: 'Needs follow-up', reviewNote: 'Call again' },
    ]);
  });
  it('keeps the note when a supervisor marks it reviewed, and clears it for New', async () => {
    visit = { id: 'v1', reviewStatus: 'Needs follow-up', reviewNote: 'Call PG&E' };
    await saveVisitReview({ visitId: 'v1', status: 'Reviewed' }, supervisor);
    await saveVisitReview({ visitId: 'v1', status: 'New' }, supervisor);
    expect(updates[0]).toMatchObject({ reviewStatus: 'Reviewed', reviewedBy: ['u2'] });
    expect(updates[0]).not.toHaveProperty('reviewNote');
    expect(updates[1]).toEqual({ reviewStatus: 'New', reviewedBy: null, reviewedAt: null, reviewNote: null });
  });
  it('treats a report with no saved status as New', async () => {
    visit = { id: 'v1', reviewStatus: '' };
    await saveVisitReview({ visitId: 'v1', status: 'Reviewed' }, technician);
    expect(updates).toHaveLength(1);
  });
  it('says when the visit is gone', async () => {
    visit = undefined;
    await expect(saveVisitReview({ visitId: 'v1', status: 'Reviewed' }, technician)).rejects.toThrow('No such treatment visit');
  });
});

describe('the follow-up note', () => {
  it('reaches staff, and never the loader Pestec’s page uses', async () => {
    visit = { id: 'v1', reviewStatus: 'Needs follow-up', reviewNote: 'Internal: call PG&E' };
    expect((await loadStaffPestecResponses(['r1']))[0]).toMatchObject({ reviewNote: 'Internal: call PG&E' });
    const forPestec = await loadPestecResponses(['r1']);
    expect(forPestec[0]).not.toHaveProperty('reviewNote');
    expect(JSON.stringify(forPestec)).not.toContain('call PG&E');
  });
});

describe('staff emails that did not go out', () => {
  const missing = async (extra: Record<string, unknown> = {}) => {
    visit = { id: 'v1', source: 'Link form', reviewStatus: 'New', submittedAt: '2026-12-20T18:00:00Z', lastEditedAt: '2026-12-20T18:00:00Z', ...extra };
    return (await loadStaffPestecResponses(['r1']))[0]!.emailsMissing;
  };
  const sentAt = '2026-12-20T18:00:05Z';
  it('names the report and the mosquito alert, each on its own', async () => {
    expect(await missing()).toEqual(['report']);
    expect(await missing({ summaryEmailedAt: sentAt })).toEqual([]);
    places = [{ id: 'l1', mosquitoesSeen: 'Larvae' }];
    expect(await missing()).toEqual(['report', 'mosquitoes']);
    expect(await missing({ summaryEmailedAt: sentAt, mosquitoAlertSentAt: sentAt })).toEqual([]);
  });
  it('says nothing while one may still be on its way, once reviewed, or for a report with no email', async () => {
    const now = new Date().toISOString();
    expect(await missing({ submittedAt: now, lastEditedAt: now })).toEqual([]);
    expect(await missing({ lastEditedAt: now })).toEqual([]);
    expect(await missing({ reviewStatus: 'Reviewed' })).toEqual([]);
    expect(await missing({ source: 'CSV import' })).toEqual([]);
  });
  it('never reaches the loader Pestec’s page uses', async () => {
    await missing();
    expect((await loadPestecResponses(['r1']))[0]).not.toHaveProperty('emailsMissing');
  });
});
