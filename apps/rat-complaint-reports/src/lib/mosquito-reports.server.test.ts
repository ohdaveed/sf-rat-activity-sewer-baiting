/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';

// Looks at the questions the PUR Log asks a pretend database, for a technician and for a supervisor.
type Row = Record<string, unknown>;
let supervisor = false;
let asked: { query: string; params: unknown[] }[] = [];
class ZiteError extends Error { constructor(public code: string, message: string) { super(message); } }
mock.module('zitejs/start', () => ({ ZiteError }));
mock.module('zitejs/db', () => ({ zite: { sql: async (call: { query: string; params: unknown[] }) => {
  if (call.query.includes('FROM "ActivityAreas" a')) { asked.push(call); return { rows: [] as Row[] }; }
  return { rows: supervisor ? [{}] : [] };
} } }));
const { loadMosquitoReports } = await import('./mosquito-reports.server');
const load = () => loadMosquitoReports({ page: 0, query: '9-112569', purToDo: false, hideDemo: false }, { id: 'u1', email: 'tech@example.com' });

const ANY_PESTICIDE = 'AND (EXISTS (SELECT 1 FROM "ActivityAreasPesticideApplications" ap WHERE ap."activityAreasId" = a.id)';
const BY_COMPLAINT_ID = (who: string) => `ac."activityAreasId" = a.id AND (${who} OR NOT COALESCE(c."archived", false))`;

beforeEach(() => { supervisor = false; asked = []; });

describe('pesticide on archived complaints in the PUR Log', () => {
  it('shows to any staff member, because anyone can enter it in PUR', async () => {
    await load();
    expect(asked).toHaveLength(2);
    for (const { query } of asked) expect(query).toContain(ANY_PESTICIDE);
  });
  it('is not found by the archived Complaint ID, except by a supervisor or whoever logged it', async () => {
    await load();
    for (const { query, params } of asked) {
      expect(query).toContain(BY_COMPLAINT_ID('a."addedBy"->>0 = $2'));
      expect(params).toEqual(['9-112569', 'u1']);
    }
    supervisor = true; asked = [];
    await load();
    for (const { query, params } of asked) {
      expect(query).toContain(BY_COMPLAINT_ID('true'));
      expect(params).toEqual(['9-112569']);
    }
  });
});
