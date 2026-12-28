import { describe, expect, it, mock } from 'bun:test';

let requestRows: Array<Record<string, unknown>> = [];
/** How many rows the complaints table has. Like Zite, a query never gives more than 2,000, and only says so when it asked for more. */
let complaintCount = 0;
const capped = (query: string) => {
  const asked = Math.min(complaintCount, Number(/LIMIT (\d+)/.exec(query)![1]));
  return { rows: Array.from({ length: Math.min(asked, 2000) }, (_, n) => ({ id: `c${n}`, ...(query.includes('c."complaintType"') ? { complaintType: 'Animals and Pests / Rats' } : {}) })), truncated: asked > 2000 };
};
mock.module('zitejs/db', () => ({ zite: {
  sql: async ({ query }: { query: string }) => (query.includes('c."_311CaseNumber"') ? capped(query) : { rows: query.includes('r."observedRodentActivity"') ? requestRows : [] }),
  auth: { findAllUsers: async () => ({ records: [] }) },
} }));
mock.module('zitejs/start', () => ({ ZiteError: class extends Error {} }));
const { failureStatusOf, loadActivityMapData, stringList } = await import('./activity-map.server');
const { requestPestecLabel } = await import('./baiting-logic');

describe('stringList', () => {
  it('reads arrays, JSON arrays and plain text', () => {
    expect(stringList(['Droppings', ''])).toEqual(['Droppings']);
    expect(stringList('["Droppings","Burrows"]')).toEqual(['Droppings', 'Burrows']);
    expect(stringList('Droppings')).toEqual(['Droppings']);
    expect(stringList('')).toEqual([]);
    expect(stringList(null)).toEqual([]);
  });

  it('keeps plain text that also parses as JSON', () => {
    expect(stringList('5')).toEqual(['5']);
    expect(stringList('true')).toEqual(['true']);
    expect(stringList('"Droppings"')).toEqual(['Droppings']);
  });
});

describe('failureStatusOf', () => {
  const row = (over = {}) => failureStatusOf({ failureStatus: null, standingWaterSource: 'Catch basin', mosquitoLifeStage: ['Larvae'], otherActivity: '', ...over });

  it('waits for a notice when larvae or pupae are in a catch basin', () => {
    expect(row()).toBe('Waiting');
    expect(row({ mosquitoLifeStage: '["Pupae"]' })).toBe('Waiting');
    expect(row({ mosquitoLifeStage: null, standingWaterSource: '', otherActivity: 'Catch basin: mosquito larvae observed' })).toBe('Waiting');
    expect(row({ failureStatus: 'Sent' })).toBe('Sent');
  });

  it('is empty when Pestec has nothing to be told', () => {
    expect(row({ mosquitoLifeStage: ['Adults'] })).toBe('');
    expect(row({ standingWaterSource: 'Bucket' })).toBe('');
    expect(row({ mosquitoLifeStage: null })).toBe('');
  });
});

describe('what the map filters read', () => {
  it('loads the complaint type and whether a request has to be sent again', async () => {
    complaintCount = 1;
    requestRows = [{ id: 'r1', status: 'Sent to Pestec', needsResend: true }, { id: 'r2', status: 'Sent to Pestec', needsResend: null }];
    const data = await loadActivityMapData(undefined, new Date('2026-12-24T18:00:00Z'));
    complaintCount = 0;
    expect(data.complaints[0]!.complaintType).toBe('Animals and Pests / Rats');
    expect(data.requests.map(item => item.needsResend)).toEqual([true, false]);
  });
});

describe('a late request on the map', () => {
  const request = (over = {}) => ({ id: 'r1', status: 'Sent to Pestec', pestecStatus: 'Awaiting Pestec', sentToPestecAt: '2026-12-02T18:00:00Z', acknowledgedAt: null, firstVisitDay: null, baited: false, ...over });
  const label = async (over = {}) => {
    requestRows = [request(over)];
    return requestPestecLabel((await loadActivityMapData(undefined, new Date('2026-12-24T18:00:00Z'))).requests[0]!);
  };

  it('says Overdue or Not confirmed, and Overdue wins', async () => {
    expect(await label()).toBe('Overdue');
    expect(await label({ sentToPestecAt: '2026-12-16T18:00:00Z' })).toBe('Not confirmed');
    expect(await label({ sentToPestecAt: '2026-12-16T18:00:00Z', acknowledgedAt: '2026-12-17T18:00:00Z' })).toBe('Awaiting Pestec');
  });
  it('is never late when closed or reported', async () => {
    expect(await label({ pestecStatus: 'Closed' })).toBe('Closed');
    expect(await label({ pestecStatus: 'Responded', firstVisitDay: '2026-12-20' })).toBe('Not finished');
  });
  it('keeps the saved status for the map’s own use', async () => {
    requestRows = [request()];
    expect((await loadActivityMapData(undefined, new Date('2026-12-24T18:00:00Z'))).requests[0]!.pestecStatus).toBe('Awaiting Pestec');
  });
});

describe('the newest 2,000', () => {
  it('says when older records were left out, and only then', async () => {
    complaintCount = 2000;
    expect((await loadActivityMapData()).truncated.complaints).toBe(false);
    complaintCount = 2001;
    const { complaints, truncated } = await loadActivityMapData();
    expect([complaints.length, truncated.complaints]).toEqual([2000, true]);
    complaintCount = 0;
  });
});
