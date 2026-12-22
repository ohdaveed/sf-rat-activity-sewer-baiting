import { describe, it } from 'node:test';
import type { MapActivityAreaItem, MapComplaintItem, MapPestecLocationItem } from './activity-map.types';
import { areaBox, buildAreaHistory, withinArea } from './area-history';

const center = { latitude: 37.76, longitude: -122.42 };
const FOOT = 1 / 364_000;
const area = (id: string, dateDay: string, feetNorth = 0, extra: Partial<MapActivityAreaItem> = {}) => ({
  id, kind: 'areas', dateDay, latitude: center.latitude + feetNorth * FOOT, longitude: center.longitude, noActivityObserved: false, ...extra,
}) as MapActivityAreaItem;
const complaint = (id: string, dateDay: string) => ({ id, kind: 'complaints', dateDay, ...center }) as MapComplaintItem;
const visit = (id: string, dateDay: string, treated: string) => ({ id, kind: 'pestec', dateDay, treated, ...center }) as MapPestecLocationItem;
const build = (data: Partial<Parameters<typeof buildAreaHistory>[0]>, feet = 500) =>
  buildAreaHistory({ today: '2026-12-22', complaints: [], areas: [], requests: [], pestec: [], ...data }, center, feet);

describe('buildAreaHistory', () => {
  it('keeps what is inside the circle and grows with the radius', () => {
    const areas = [area('in', '2026-12-01', 450), area('out', '2026-12-01', 600), area('nopin', '2026-12-01', 0, { latitude: null })];
    expect(build({ areas }).entries.map(entry => entry.record.id)).toEqual(['in']);
    expect(build({ areas }, 1320).entries).toHaveLength(2);
  });

  it('counts the last 90 days as recent, including the first day', () => {
    const history = build({ areas: [area('today', '2026-12-22'), area('first', '2026-09-24'), area('before', '2026-09-23'), area('undated', '')] });
    expect(history.entries.map(entry => [entry.record.id, entry.recent])).toEqual([['today', true], ['first', true], ['before', false], ['undated', false]]);
    expect([history.recentActivity, history.olderActivity]).toEqual([2, 2]);
  });

  it('lists newest first by year, with undated records last', () => {
    const history = build({ areas: [area('a', '2024-05-01'), area('b', '')], complaints: [complaint('c', '2026-01-02'), complaint('d', '2024-06-01')] });
    expect(history.years.map(({ year, entries }) => [year, entries.map(entry => entry.record.id)])).toEqual([['2026', ['c']], ['2024', ['d', 'a']], ['No date', ['b']]]);
  });

  it('does not count checks that found nothing, and reports the last visit that baited', () => {
    const history = build({
      areas: [area('clear', '2026-12-20', 0, { noActivityObserved: true })],
      complaints: [complaint('c', '2020-01-01')],
      pestec: [visit('v2', '2026-12-10', 'Not baited'), visit('v1', '2026-03-03', 'Baited'), visit('v1', '2026-03-03', 'Baited')],
    });
    expect(history).toMatchObject({ recentActivity: 0, olderActivity: 0, complaints: 1, recentComplaints: 0, lastBaited: '2026-03-03' });
    expect(history.entries).toHaveLength(4);
  });
});

describe('areaBox', () => {
  it('contains the whole circle', () => {
    for (const feet of [500, 1320, 2640]) {
      const box = areaBox(center, feet);
      expect(withinArea({ latitude: box.north, longitude: center.longitude }, center, feet)).toBe(false);
      expect(withinArea({ latitude: box.south, longitude: center.longitude }, center, feet)).toBe(false);
      expect(withinArea({ latitude: center.latitude, longitude: box.east }, center, feet)).toBe(false);
      expect(withinArea({ latitude: center.latitude, longitude: box.west }, center, feet)).toBe(false);
    }
  });
});
