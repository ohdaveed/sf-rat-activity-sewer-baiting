import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { MapActivityAreaItem, MapBaitingRequestItem, MapComplaintItem, MapPestecLocationItem } from './activity-map.types';
import { areaBox, areaKindOf, buildAreaHistory, historySections, parseShow, showParam, toggleKind, withinArea } from './area-history';

const center = { latitude: 37.76, longitude: -122.42 };
const FOOT = 1 / 364_000;
const area = (id: string, dateDay: string, feetNorth = 0, extra: Partial<MapActivityAreaItem> = {}) => ({
  id, kind: 'areas', dateDay, latitude: center.latitude + feetNorth * FOOT, longitude: center.longitude, noActivityObserved: false, location: '', crossStreet: '', pests: ['Rats'], signsObserved: [], ...extra,
}) as MapActivityAreaItem;
const complaint = (id: string, dateDay: string, extra: Partial<MapComplaintItem> = {}) => ({ id, kind: 'complaints', dateDay, status: 'Open', address: '', crossStreet: '', complaintId: id, ...center, ...extra }) as MapComplaintItem;
const visit = (id: string, dateDay: string, treated: string, extra: Partial<MapPestecLocationItem> = {}) =>
  ({ id, kind: 'pestec', dateDay, treated, visitId: '', requestId: '', location: '', crossStreet: '', ...center, ...extra }) as MapPestecLocationItem;
const request = (id: string, dateDay: string, extra: Partial<MapBaitingRequestItem> = {}) =>
  ({ id, kind: 'requests', dateDay, location: '', crossStreet: '', sentToPestecAt: '', pestecStatus: '', ...center, ...extra }) as MapBaitingRequestItem;
const sections = (history: ReturnType<typeof build>, sort: Parameters<typeof historySections>[1] = 'newest') =>
  historySections(history.rows, sort).map(({ heading, rows }) => [heading, rows.map(row => row.entries.map(entry => entry.record.id).join('+'))]);
const build = (data: Partial<Parameters<typeof buildAreaHistory>[0]>, feet = 500) =>
  buildAreaHistory({ today: '2026-12-22', complaints: [], areas: [], requests: [], pestec: [], ...data }, center, feet);

describe('buildAreaHistory', () => {
  it('keeps what is inside the circle and grows with the radius', () => {
    const areas = [area('in', '2026-12-01', 450), area('out', '2026-12-01', 600), area('nopin', '2026-12-01', 0, { latitude: null })];
    assert.deepEqual(build({ areas }).entries.map(entry => entry.record.id), ['in']);
    assert.equal(build({ areas }, 1320).entries.length, 2);
  });

  it('counts the last 90 days as recent, including the first day', () => {
    const history = build({ areas: [area('today', '2026-12-22'), area('first', '2026-09-24'), area('before', '2026-09-23'), area('undated', '')] });
    assert.deepEqual(history.entries.map(entry => [entry.record.id, entry.recent]), [['today', true], ['first', true], ['before', false], ['undated', false]]);
    assert.deepEqual([history.recentActivity, history.olderActivity], [2, 2]);
  });

  it('lists newest first by year, with undated records last', () => {
    const history = build({ areas: [area('a', '2024-05-01'), area('b', '')], complaints: [complaint('c', '2026-01-02'), complaint('d', '2024-06-01')] });
    assert.deepEqual(sections(history), [['2026', ['c']], ['2024', ['d', 'a']], ['No date', ['b']]]);
    assert.deepEqual(sections(history, 'oldest'), [['2024', ['a', 'd']], ['2026', ['c']], ['No date', ['b']]]);
  });

  it('does not count checks that found nothing, and reports the last visit that baited', () => {
    const history = build({
      areas: [area('clear', '2026-12-20', 0, { noActivityObserved: true })],
      complaints: [complaint('c', '2020-01-01')],
      pestec: [visit('v2', '2026-12-10', 'Not baited'), visit('v1', '2026-03-03', 'Baited'), visit('v1', '2026-03-03', 'Baited')],
    });
    assert.deepEqual([history.recentActivity, history.olderActivity, history.openComplaints, history.lastBaited], [0, 0, 1, '2026-03-03']);
    assert.equal(history.entries.length, 4);
  });
});

describe('areaBox', () => {
  it('contains the whole circle', () => {
    for (const feet of [500, 1320, 2640]) {
      const box = areaBox(center, feet);
      assert.equal(withinArea({ latitude: box.north, longitude: center.longitude }, center, feet), false);
      assert.equal(withinArea({ latitude: box.south, longitude: center.longitude }, center, feet), false);
      assert.equal(withinArea({ latitude: center.latitude, longitude: box.east }, center, feet), false);
      assert.equal(withinArea({ latitude: center.latitude, longitude: box.west }, center, feet), false);
    }
  });
});

describe('other pests', () => {
  it('are listed but not counted as rodent activity', () => {
    const result = build({ areas: [area('rats', '2026-12-20'), area('mosquitoes', '2026-12-20', 0, { otherPestsOnly: true })] });
    assert.equal(result.recentActivity, 1);
  });
});

describe('counts above the map', () => {
  it('splits complaints into open and closed', () => {
    const statuses = ['Open', 'Inspected', 'Request Sent', 'No Activity', 'Closed'];
    const history = build({ complaints: statuses.map((status, index) => complaint(`c${index}`, '2026-12-01', { status })) });
    assert.deepEqual([history.openComplaints, history.closedComplaints], [3, 2]);
  });

  it('counts a request as open only while Pestec has it and has not finished', () => {
    const sent = { sentToPestecAt: '2026-12-01T18:00:00.000Z' };
    const history = build({ requests: [
      request('unsent', '2026-12-05'),
      request('waiting', '2026-12-04', sent),
      request('part', '2026-12-03', { ...sent, pestecStatus: 'Responded' }),
      request('treated', '2026-12-02', { ...sent, pestecStatus: 'Treated' }),
      request('closed', '2026-12-01', { ...sent, pestecStatus: 'Closed' }),
    ] });
    assert.equal(history.openRequests, 2);
  });

  it('counts a visit that baited once, however many points it baited', () => {
    const history = build({ pestec: [
      visit('p1', '2026-12-10', 'Baited', { visitId: 'v1' }), visit('p2', '2026-12-10', 'Baited', { visitId: 'v1' }), visit('p3', '2026-12-10', 'Not baited', { visitId: 'v1' }),
      visit('p4', '2026-11-01', 'Baited', { visitId: 'v2' }), visit('p5', '2026-10-01', 'Not baited', { visitId: 'v3' }),
    ] });
    assert.deepEqual([history.baitedVisits, history.lastBaited], [2, '2026-12-10']);
  });
});

describe('rows', () => {
  const fell = 'Fell St and Divisadero St';
  const points = [visit('p1', '2026-10-27', 'Not baited', { visitId: 'v1', requestId: 'r1', location: `${fell} point 1` }), visit('p2', '2026-10-27', 'Not baited', { visitId: 'v1', requestId: 'r1', location: `${fell} point 2` })];

  it('show the points of one Pestec visit as one row, named after its request', () => {
    const history = build({ pestec: points, requests: [request('r1', '2026-10-21', { location: fell })] });
    const row = history.rows.find(item => item.kind === 'pestec')!;
    assert.deepEqual([row.entries.length, row.title, row.place, row.pointNames], [2, fell, fell, ['point 1', 'point 2']]);
    assert.deepEqual([history.rows.length, history.entries.length, history.kindCounts.pestec], [2, 3, 1]);
  });

  it('name a visit by what its points share when its request is outside the area', () => {
    const [row] = build({ pestec: points }).rows;
    assert.deepEqual([row.title, row.pointNames], [fell, ['point 1', 'point 2']]);
    const [apart] = build({ pestec: [visit('p1', '2026-10-27', 'Baited', { visitId: 'v1', location: '12 Oak St' }), visit('p2', '2026-10-27', 'Baited', { visitId: 'v1', location: 'Page St, north side' })] }).rows;
    assert.deepEqual([apart.title, apart.pointNames], ['12 Oak St', ['12 Oak St', 'Page St, north side']]);
    const [same] = build({ pestec: [visit('p1', '2026-10-27', 'Baited', { visitId: 'v1', location: fell }), visit('p2', '2026-10-27', 'Baited', { visitId: 'v1', location: fell })] }).rows;
    assert.deepEqual([same.title, same.pointNames], [fell, ['Point 1', 'Point 2']]);
  });

  it('keep visits apart, and points with no visit', () => {
    const rows = build({ pestec: [visit('p1', '2026-10-27', 'Baited', { visitId: 'v1' }), visit('p2', '2026-10-27', 'Baited', { visitId: 'v2' }), visit('p3', '2026-10-27', 'Baited'), visit('p4', '2026-10-27', 'Baited')] }).rows;
    assert.equal(rows.length, 4);
  });

  it('sort by place with the newest place first, a visit under its request', () => {
    const history = build({
      pestec: points,
      requests: [request('r1', '2026-10-21', { location: fell })],
      areas: [area('a1', '2026-12-02', 0, { location: fell.toUpperCase() }), area('a2', '2026-11-12', 0, { location: 'Oak St and Broderick St' }), area('a3', '', 0, { location: 'Hayes St' })],
    });
    assert.deepEqual(sections(history, 'place'), [[fell.toUpperCase(), ['a1', 'p1+p2', 'r1']], ['Oak St and Broderick St', ['a2']], ['Hayes St', ['a3']]]);
  });
});

describe('map key filter', () => {
  it('files a record under one kind', () => {
    assert.deepEqual([
      areaKindOf(area('a', '2026-12-01')),
      areaKindOf(area('m', '2026-12-01', 0, { pests: ['Mosquitoes'] })),
      areaKindOf(area('k', '2026-12-01', 0, { pests: ['Cockroaches'] })),
      areaKindOf(area('both', '2026-12-01', 0, { pests: ['Rats', 'Mosquitoes'] })),
      areaKindOf(area('none', '2026-12-01', 0, { pests: [], noActivityObserved: true })),
      areaKindOf(complaint('c', '2026-12-01')), areaKindOf(request('r', '2026-12-01')), areaKindOf(visit('v', '2026-12-01', 'Baited')),
    ], ['activity', 'mosquitoes', 'cockroaches', 'activity', 'activity', 'complaints', 'requests', 'pestec']);
  });

  it('reads the address and ignores what it does not know', () => {
    assert.deepEqual(parseShow('pestec,requests,rats,pestec'), ['requests', 'pestec']);
    assert.deepEqual([parseShow(undefined), parseShow(7), parseShow('')], [[], [], []]);
    assert.deepEqual(parseShow('complaints,activity,requests,pestec,mosquitoes,cockroaches'), []);
    assert.deepEqual([showParam([]), showParam(['pestec', 'requests'])], [undefined, 'requests,pestec']);
  });

  it('shows one kind on the first tap and everything again when the last is untapped', () => {
    assert.deepEqual(toggleKind([], 'requests'), ['requests']);
    assert.deepEqual(toggleKind(['requests'], 'mosquitoes'), ['requests', 'mosquitoes']);
    assert.deepEqual(toggleKind(['requests'], 'requests'), []);
  });
});
