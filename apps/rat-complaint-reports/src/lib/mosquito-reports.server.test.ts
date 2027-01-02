/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';

// Looks at the questions the PUR Log asks a pretend database, for a technician and for a supervisor.
type Row = Record<string, unknown>;
let supervisor = false;
let asked: { query: string; params: unknown[] }[] = [];
let pesticide: Row[] = [];
class ZiteError extends Error { constructor(public code: string, message: string) { super(message); } }
mock.module('zitejs/start', () => ({ ZiteError }));
mock.module('zitejs/db', () => ({ zite: { sql: async (call: { query: string; params: unknown[] }) => {
  if (call.query.includes('FROM "ActivityAreas" a')) { asked.push(call); return { rows: call.query.includes('COUNT(*)') ? [{ total: '120', toDoTotal: '53', enteredTotal: '20', blockedTotal: '1', untreatedTotal: '42' }] : [] as Row[] }; }
  if (call.query.includes('FROM "PesticideApplications" p')) return { rows: pesticide };
  return { rows: supervisor ? [{}] : [] };
} } }));
const { loadMosquitoReports } = await import('./mosquito-reports.server');
const load = () => loadMosquitoReports({ page: 0, query: '9-112569' }, { id: 'u1', email: 'tech@example.com' });

const ANY_PESTICIDE = 'AND (EXISTS (SELECT 1 FROM "ActivityAreasPesticideApplications" ap WHERE ap."activityAreasId" = a.id)';
const BY_COMPLAINT_ID = (who: string) => `ac."activityAreasId" = a.id AND (${who} OR NOT COALESCE(c."archived", false))`;

beforeEach(() => { supervisor = false; asked = []; pesticide = []; });

describe('the count of reports entered in PUR', () => {
  const user = { id: 'u1', email: 'tech@example.com' };
  const base = { page: 0, query: '' };
  const countCall = () => asked.find(({ query }) => query.includes('COUNT(*)'))!;
  /** What the counting question counts as to do. */
  const toDoFilter = () => countCall().query.match(/"untreatedTotal", COUNT\(\*\) FILTER \(WHERE (.*?)\) AS "toDoTotal"/s)?.[1].trim();
  const IN_TO_DO = 'a.id = ANY(ARRAY(SELECT jsonb_array_elements_text($3::jsonb)::uuid))';
  beforeEach(() => {
    const line = { product: 'FourStar Briquet', registration: '83362-3', amount: 1, unit: 'Briquets', mistake: false };
    // The second one was entered by mistake and never put in PUR, so nothing is left to do for it.
    const inPur = JSON.stringify([{ inPur: { product: line.product, registration: line.registration, amount: 1, unit: 'Briquets' }, by: 'Ana', at: '2026-12-20T18:00:00.000Z' }]);
    pesticide = [{ ...line, activityId: 'due' }, { ...line, activityId: 'done', mistake: true }, { ...line, activityId: 'entered', purHistory: inPur }, { ...line, activityId: 'blocked', registration: ' ' }];
  });

  it('comes from the database, not from the reports on the page', async () => {
    const result = await loadMosquitoReports(base, user);
    expect(result.records).toEqual([]);
    expect(result.toDoTotal).toBe(53);
    expect(result.enteredTotal).toBe(20);
    expect(result.blockedTotal).toBe(1);
    expect(toDoFilter()).toBe(IN_TO_DO);
    expect(countCall().params).toEqual(['', 'u1', '["due"]', '["blocked"]', '["entered"]']);
  });
  it('is the same with a search, on another page and with a filter on', async () => {
    await loadMosquitoReports({ ...base, page: 2, query: 'edna', missingEpa: true }, user);
    expect(toDoFilter()).toBe(IN_TO_DO.replace('$3', '$4'));
    expect(countCall().params[3]).toBe('["due"]');
  });
  it('sends each question only the values it uses, because the database refuses one it cannot place', async () => {
    for (const report of [undefined, '00000000-0000-4000-8000-000000000001']) for (const more of [{}, { technician: 'u7' }, { missingEpa: true }, { untreated: true }, { applied: '7d' as const }, { technician: 'u7', applied: 'last_month' as const }]) {
      asked = [];
      await loadMosquitoReports({ ...base, report, ...more }, user);
      expect(asked).toHaveLength(2);
      for (const { query, params } of asked) {
        const used = new Set([...query.matchAll(/\$(\d+)/g)].map(match => Number(match[1])));
        expect([...used].sort((a, b) => a - b)).toEqual(params.map((_, index) => index + 1));
      }
    }
  });
});

describe('the PUR Log filters', () => {
  it('narrows both the list and its total by who logged the report and when pesticide was applied', async () => {
    await loadMosquitoReports({ page: 0, query: '', technician: 'u7', applied: '7d' }, { id: 'u1', email: 'tech@example.com' });
    for (const { query, params } of asked) {
      expect(query).toContain('a."addedBy"->>0 = $3');
      expect(query).toContain('>= $4::date');
      expect(query).toContain('< $5::date');
      // An entry made by mistake can still need taking out of PUR, so the dates must not hide it.
      expect(query).toContain('WHERE ap."activityAreasId" = a.id AND (p."appliedAt" AT TIME ZONE');
      // Activity logged with the older form has its product on the activity itself.
      expect(query).toContain(`(a."loggedAt" AT TIME ZONE 'America/Los_Angeles')::date >= $4::date`);
      expect(params.slice(2, 5)).toEqual(['u7', expect.stringMatching(/^\d{4}-\d\d-\d\d$/), expect.stringMatching(/^\d{4}-\d\d-\d\d$/)]);
    }
  });
});

describe('reports with nothing applied', () => {
  const user = { id: 'u1', email: 'tech@example.com' };
  const base = { page: 0, query: '' };
  /** What the page question adds after who can see it. */
  const pageCall = () => asked.find(({ query }) => query.includes('LIMIT 50'))!.query;
  const ON_LIST = `AND ((COALESCE(a."pesticideProduct", '') <> '' OR EXISTS`;
  it('stay off the list and out of its total, and are counted for the switch', async () => {
    const result = await loadMosquitoReports(base, user);
    expect(pageCall()).toContain(ON_LIST);
    expect(result.untreatedTotal).toBe(42);
  });
  it('stay on when nobody was emailed about them, because only this page says so', async () => {
    await loadMosquitoReports(base, user);
    expect(pageCall()).toMatch(/ap\."activityAreasId" = a\.id\)\) OR \(a\."mosquitoReportType" IS NOT NULL AND a\."mosquitoAlertSentAt" IS NULL/);
  });
  it('are on the list once asked for, and a link to one always opens it', async () => {
    for (const more of [{ untreated: true }, { report: '00000000-0000-4000-8000-000000000001' }]) {
      asked = [];
      await loadMosquitoReports({ ...base, ...more }, user);
      expect(pageCall()).not.toContain(ON_LIST);
    }
  });
});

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
      expect(params.slice(0, 2)).toEqual(['9-112569', 'u1']);
    }
    supervisor = true; asked = [];
    await load();
    for (const { query, params } of asked) {
      expect(query).toContain(BY_COMPLAINT_ID('true'));
      expect(params[0]).toBe('9-112569');
      expect(params).not.toContain('u1');
    }
  });
});

describe('entries that only record pesticide', () => {
  const pageQuery = async () => {
    await loadMosquitoReports({ page: 0, query: '' }, { id: 'u1', email: 'tech@example.com' });
    return asked.find(({ query }) => query.includes('ORDER BY'))!.query;
  };
  it('are never said to be missing a mosquito alert, because there is none to send', async () => {
    expect(await pageQuery()).toMatch(/\(a\."mosquitoReportType" IS NOT NULL AND a\."mosquitoAlertSentAt" IS NULL[^\n]*AS "alertMissing"/);
  });
  it('are listed by when the pesticide was applied, not after everything else', async () => {
    expect(await pageQuery()).toMatch(/ORDER BY COALESCE\(a\."mosquitoObservedAt", \(SELECT MAX\(p\."appliedAt"\).*a\."loggedAt"\) DESC/);
  });
});
