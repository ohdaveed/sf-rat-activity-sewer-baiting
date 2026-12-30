/// <reference types="bun-types/test" />
import { afterAll, beforeEach, describe, expect, it, mock } from 'bun:test';

type Row = Record<string, unknown>;
let failures: Row[] = [];
let requests: Row[] = [];
let places: Row[] = [];
let options: Row[] = [];
let recipients: Row[] = [];
let reads = 0;
const findIn = (rows: () => Row[]) => async ({ filters = {} }: { filters?: Row } = {}) => { reads += 1; return { records: rows().filter(row => Object.entries(filters).every(([key, value]) => row[key] === value)) }; };
mock.module('zitejs/db', () => ({
  zite: {
    sql: async ({ query }: { query: string }) => { reads += 1; return { truncated: false, rows: query.includes('"requestId"') ? places : query.includes('FROM "SewerBaitingRequests"') ? requests : failures }; },
    pestecOptions: { findAll: findIn(() => options) },
    emailRecipients: { findAll: findIn(() => recipients) },
  },
}));
mock.module('zitejs/start', () => ({ ZiteError: class extends Error { constructor(public code: string, message: string) { super(message); } } }));
mock.module('zitejs/email', () => ({ Email: {} }));
const { checkMapLink, loadMapSites } = await import('./activity-map.server');
const { DEFAULT_FILTERS, isOnMap, pinsFor, statusLabel, visibleSites } = await import('./activity-map');
const { MAP_LINK_LABEL, signMapLink } = await import('../../../rat-complaint-reports/src/lib/pestec-link.server');
const { addDays, sfToday } = await import('./pestec-form');

const SECRET = 's'.repeat(32);
const today = sfToday();
const ago = (days: number) => addDays(today, -days);
const SECRETS = ['Tech Name', 'STAFF NOTE', 'COMPLAINT-1', 'photo.jpg', 'CLOSE REASON'];

const larvae = (extra: Row = {}): Row => ({
  id: 'a1', status: 'Sent', location: '100 Main St', crossStreet: '1st St', zipCode: '94110', exactSpot: 'NW corner', latitude: 37.76, longitude: -122.42, dateObserved: ago(5),
  standingWaterSource: 'Catch basin', mosquitoLifeStage: ['Larvae'], mosquitoLevel: 'High', photos: [{ url: 'https://x/photo.jpg', filename: 'photo.jpg' }],
  technicianName: 'Tech Name', resolutionNote: 'STAFF NOTE', ...extra,
});
const request = (extra: Row = {}): Row => ({
  id: 'r1', requestNumber: 'SBR-1', locationOfSewer: '200 Oak St', crossStreet: '', zipCode: '94117', latitude: 37.77, longitude: -122.43, exactSpot: '', sourceType: null, areaFeet: null,
  pestsObserved: ['Rats'], observedRodentActivity: ['Droppings'], signLevels: '', activityLevel: 'Moderate', pestecStatus: null, dateObserved: ago(12), sentToPestecAt: `${ago(10)}T20:00:00Z`, demoSentAt: null,
  additionalInformation: 'STAFF NOTE', complaintIdEntered: 'COMPLAINT-1', closeReason: 'CLOSE REASON', ...extra,
});
const place = (extra: Row = {}): Row => ({
  requestId: 'r1', location: '200 Oak St', crossStreet: '', zipCode: '94117', exactSpot: 'SE corner', latitude: 37.7701, longitude: -122.4301, treatmentPoint: 'Catch basin',
  pestsObserved: ['Rats'], signsObserved: [], otherActivity: '', madeAt: `${ago(10)}T19:00:00Z`, otherRequests: null, ...extra,
});
const show = async (filters = {}) => visibleSites(await loadMapSites(), { ...DEFAULT_FILTERS, ...filters });

// Every test file shares one process, so the settings go back afterwards.
const savedEnv = { ...process.env };
afterAll(() => { process.env = savedEnv as typeof process.env; });

beforeEach(() => {
  failures = [larvae()];
  requests = [request()];
  places = [place()];
  options = [{ label: MAP_LINK_LABEL, active: true, sortOrder: 2 }];
  recipients = [];
  reads = 0;
  process.env.ZITE_PESTEC_LINK_SECRET = SECRET;
  process.env.ZITE_MAILTRAP_API_KEY = '';
  process.env.ZITE_MAILTRAP_SANDBOX_ID = '';
});

describe('the map link', () => {
  it('opens only the current version, and reads nothing for a bad signature', async () => {
    expect(await checkMapLink({ v: 2, sig: await signMapLink(SECRET, 2) })).toBe('ok');
    expect(await checkMapLink({ v: 1, sig: await signMapLink(SECRET, 1) })).toBe('off');
    reads = 0;
    expect(await checkMapLink({ v: 2, sig: 'f'.repeat(64) })).toBe('invalid');
    expect(reads).toBe(0);
  });

  it('goes by the newest link when more than one row is saved', async () => {
    options.push({ label: MAP_LINK_LABEL, active: true, sortOrder: 1 });
    expect(await checkMapLink({ v: 1, sig: await signMapLink(SECRET, 1) })).toBe('off');
    expect(await checkMapLink({ v: 2, sig: await signMapLink(SECRET, 2) })).toBe('ok');
    options[0]!.active = false;
    expect(await checkMapLink({ v: 1, sig: await signMapLink(SECRET, 1) })).toBe('off');
  });

  it('stops when the link is turned off', async () => {
    options[0]!.active = false;
    expect(await checkMapLink({ v: 2, sig: await signMapLink(SECRET, 2) })).toBe('off');
  });
});

describe('what Pestec is sent', () => {
  it('is only the named fields', async () => {
    const sites = await loadMapSites();
    expect(sites.mosquito).toEqual([{ id: 'a1', kind: 'mosquito', address: '100 Main St, near 1st St, 94110', exactSpot: 'NW corner', latitude: 37.76, longitude: -122.42, day: ago(5), found: 'Mosquito larvae', level: 'High', times: 0 }]);
    expect(sites.baiting).toEqual([{
      id: 'r1', kind: 'baiting', requestNumber: 'SBR-1', address: '200 Oak St, 94117', exactSpot: '', latitude: 37.77, longitude: -122.43, status: 'Waiting', started: false, day: ago(12),
      found: 'Rats, Droppings', level: 'Moderate', sentDay: ago(10), dueBy: addDays(ago(10), 14), instruction: '',
      places: [{ treat: 'Catch basin', address: '200 Oak St, 94117', exactSpot: 'SE corner', latitude: 37.7701, longitude: -122.4301 }],
    }]);
    for (const secret of SECRETS) expect(JSON.stringify(sites)).not.toContain(secret);
  });

  it('leaves out findings marked "Not a failure", eggs or adults alone, and other water', async () => {
    failures = [larvae({ status: 'Not a failure' }), larvae({ mosquitoLifeStage: ['Adults', 'Egg raft'] }), larvae({ standingWaterSource: 'Bucket' }), larvae({ id: 'sent', status: 'Sent' })];
    expect((await loadMapSites()).mosquito.map(site => site.id)).toEqual(['sent']);
  });

  it('leaves out Waiting treatment failures that a supervisor has not sent yet, and keeps them out of repeat counts', async () => {
    failures = [
      larvae({ id: 'unsent', status: null, dateObserved: ago(30) }),
      larvae({ id: 'waiting', status: 'Waiting', dateObserved: ago(20) }),
      larvae({ id: 'sent', status: 'Sent', dateObserved: ago(5) }),
      larvae({ id: 'resolved', status: 'Resolved', dateObserved: ago(5) }),
    ];
    expect((await loadMapSites()).mosquito).toMatchObject([
      { id: 'sent', times: 0 },
      { id: 'resolved', times: 0 },
    ]);
  });

  it('hides DEMO and TEST mosquito notices once emails are live, and keeps them out of repeat counts', async () => {
    failures = [
      larvae({ id: 'demo-loc', status: 'Sent', location: 'DEMO 27 - 100 Main St', dateObserved: ago(20) }),
      larvae({ id: 'test-loc', status: 'Sent', location: 'TEST 1 - 100 Main St', dateObserved: ago(30) }),
      larvae({ id: 'demo-num', status: 'Sent', noticeNumber: 'DEMO-TF-20261224-1', dateObserved: ago(40) }),
      larvae({ id: 'test-num', status: 'Resolved', noticeNumber: ' test-tf-20261224-2', dateObserved: ago(50) }),
      larvae({ id: 'too-old', status: 'Sent', location: '100 Main St', dateObserved: ago(366) }),
      larvae({ id: 'real', status: 'Sent', location: '100 Main St', dateObserved: ago(5) }),
    ];
    expect((await loadMapSites()).mosquito).toMatchObject([{ id: 'real', times: 0 }]);

    recipients = [{ recipientType: 'Pestec', email: 'test@sfdph.org' }];
    expect((await loadMapSites()).mosquito.map(site => site.id)).toEqual(['demo-loc', 'test-loc', 'demo-num', 'test-num', 'real']);
  });

  it('leaves out a finding corrected to adults only, even after its notice was sent', async () => {
    failures = [larvae({ mosquitoLifeStage: ['Adults'], recordId: 'f1', status: 'Sent' })];
    expect((await loadMapSites()).mosquito).toEqual([]);
  });

  it('counts a repeat catch basin', async () => {
    failures = [larvae(), larvae({ id: 'a2', dateObserved: ago(40) })];
    expect((await loadMapSites()).mosquito.map(site => site.times)).toEqual([2, 2]);
  });

  it('leaves out closed and unsent requests', async () => {
    requests = [request({ pestecStatus: 'Closed' }), request({ sentToPestecAt: null }), request({ sentToPestecAt: null, demoSentAt: `${ago(1)}T20:00:00Z` })];
    expect((await loadMapSites()).baiting).toEqual([]);
  });

  it('leaves out an old request made only for larvae, since baiting is for rats and mice', async () => {
    requests = [request({ pestsObserved: ['Other pest'], observedRodentActivity: [], otherActivity: 'Catch basin: mosquito larvae observed' })];
    expect((await loadMapSites()).baiting).toEqual([]);
  });

  it('shows test-sent requests only while emails are test sends', async () => {
    requests = [request({ sentToPestecAt: null, demoSentAt: `${ago(1)}T20:00:00Z` })];
    recipients = [{ recipientType: 'Pestec', email: 'test@sfdph.org' }];
    expect((await loadMapSites()).baiting).toMatchObject([{ status: 'Waiting', sentDay: ago(1) }]);
  });

  it('names each status, with no due date once Pestec has finished', async () => {
    requests = [request({ pestecStatus: 'Awaiting Pestec' }), request({ pestecStatus: 'Responded' }), request({ pestecStatus: 'Treated' }), request({ pestecStatus: 'Could not treat' })];
    const { baiting } = await loadMapSites();
    expect(baiting.map(statusLabel)).toEqual(['Waiting', 'Not finished', 'Treated', 'Could not treat']);
    expect(baiting.map(site => Boolean(site.dueBy))).toEqual([true, true, false, false]);
  });

  it('lists only the rat places this request asks to treat', async () => {
    const earlier = JSON.stringify([{ sentToPestecAt: `${ago(30)}T19:00:00Z`, pestecLinkExpiresAt: null }]);
    // First sent 30 days ago, and sent again after this request was made.
    const resent = JSON.stringify([{ sentToPestecAt: `${ago(2)}T19:00:00Z`, pestecLinkExpiresAt: `${addDays(ago(30), 120)}T19:00:00Z` }]);
    places = [place(), place({ otherRequests: earlier }), place({ otherRequests: resent }), place({ treatmentPoint: 'None' }), place({ pestsObserved: ['Mosquitoes'] }), place({ requestId: 'other' })];
    expect((await loadMapSites()).baiting[0]!.places).toHaveLength(1);
  });

  it('uses the source DPH placed on the map, and explains an area', async () => {
    places = [];
    requests = [request({ sourceType: 'Sewer manhole', exactSpot: 'By the hydrant' }), request({ sourceType: 'Area', areaFeet: 200, crossStreet: 'Oak and Fell' })];
    const { baiting } = await loadMapSites();
    expect(baiting[0]!.places).toMatchObject([{ treat: 'Sewer manhole', exactSpot: 'By the hydrant' }]);
    expect(baiting[1]).toMatchObject({ places: [], instruction: expect.stringContaining('within 200 feet of Oak and Fell') });
  });
});

describe('the map and list', () => {
  it('keeps waiting baiting whatever the range, first and by due date', async () => {
    failures = [larvae(), larvae({ id: 'old', dateObserved: ago(60), latitude: 37.7 })];
    requests = [request({ id: 'late', dateObserved: ago(200), sentToPestecAt: `${ago(199)}T20:00:00Z` }), request(), request({ id: 'done', pestecStatus: 'Treated', dateObserved: ago(100) })];
    expect((await show({ range: '30' })).map(site => site.id)).toEqual(['late', 'r1', 'a1']);
    expect((await show()).map(site => site.id)).toEqual(['late', 'r1', 'a1', 'old', 'done']);
    expect((await show({ baiting: false })).map(site => site.id)).toEqual(['a1', 'old']);
    expect((await show({ mosquito: false })).map(site => site.id)).toEqual(['late', 'r1', 'done']);
  });

  it('lists finished baiting and mosquito sites together, newest first', async () => {
    failures = [larvae({ id: 'older', dateObserved: ago(90) })];
    requests = [request({ id: 'newer', pestecStatus: 'Treated', dateObserved: ago(20) })];
    expect((await show()).map(site => site.id)).toEqual(['newer', 'older']);
  });

  it('puts a pin at each place to treat, and shares one between findings at the same point', async () => {
    failures = [larvae(), larvae({ id: 'a2', dateObserved: ago(9) })];
    places = [place(), place({ latitude: 37.7705 })];
    const pins = pinsFor(await show());
    expect(pins.map(pin => [pin.kind, pin.latitude, pin.sites.length])).toEqual([['baiting', 37.7701, 1], ['baiting', 37.7705, 1], ['mosquito', 37.76, 2]]);
  });

  it('keeps a site with no coordinates in the list', async () => {
    failures = [larvae({ latitude: null, longitude: null })];
    requests = [];
    const sites = await show();
    expect(sites).toHaveLength(1);
    expect(isOnMap(sites[0]!)).toBe(false);
    expect(pinsFor(sites)).toEqual([]);
  });
});
