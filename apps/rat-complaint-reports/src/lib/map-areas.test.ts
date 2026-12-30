import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  NEIGHBORHOODS,
  areaMeasureLabels,
  breakLabels,
  busyCells,
  cellBreaks,
  cellCenter,
  cellCorners,
  cellKeyFor,
  changeClass,
  changeLabel,
  classFor,
  defaultRangeFor,
  rangeForLink,
  metersPerPixel,
  nearestCell,
  completeSince,
  recordsForMeasure,
  neighborhoodFor,
  previousWindow,
  rateBreaks,
  rateClass,
  summarizeAreas,
  toMeters,
} from './map-areas';
import type { MapActivityAreaItem, MapRecord } from './activity-map.types';

const TODAY = '2026-12-22';

function activity(id: string, latitude: number | null, longitude: number | null, dateDay: string, activityLevel = 'Low', more: Partial<MapActivityAreaItem> = {}): MapRecord {
  return {
    id,
    kind: 'areas',
    latitude,
    longitude,
    dateDay,
    activityLevel,
    crossStreet: '',
    signsObserved: ['Droppings'],
    pests: ['Rats'],
    noActivityObserved: false,
    ...more,
  } as MapActivityAreaItem;
}

// 16th St and Mission St, in the Mission.
const MISSION = { lat: 37.76501, lng: -122.41955 };
// Larkin St and Eddy St, in the Tenderloin.
const TENDERLOIN = { lat: 37.78337, lng: -122.41766 };

describe('neighborhoods', () => {
  it('loads all 41 Analysis Neighborhoods with a sensible size', () => {
    assert.equal(NEIGHBORHOODS.length, 41);
    const mission = NEIGHBORHOODS.find(n => n.name === 'Mission');
    assert.ok(mission && mission.squareMiles > 1 && mission.squareMiles < 2.5, `Mission is ${mission?.squareMiles} sq mi`);
  });

  it('finds the neighborhood for a point and nothing for the Bay', () => {
    assert.equal(neighborhoodFor(MISSION.lat, MISSION.lng), 'Mission');
    assert.equal(neighborhoodFor(TENDERLOIN.lat, TENDERLOIN.lng), 'Tenderloin');
    assert.equal(neighborhoodFor(37.8, -122.3), '');
  });
});

describe('a cell with records only in the period before', () => {
  it('is still named by its street and neighborhood', () => {
    const [cell] = summarizeAreas([activity('old', MISSION.lat, MISSION.lng, '2026-11-01', 'Low', { crossStreet: '16th St' })], { today: TODAY, range: '30', by: 'grid' });
    assert.deepEqual([cell.now, cell.before, cell.name, cell.neighborhood], [0, 1, 'Near 16th St', 'Mission']);
  });
  it('takes its name from this period when there is one', () => {
    const at = (id: string, day: string, crossStreet: string) => activity(id, MISSION.lat, MISSION.lng, day, 'Low', { crossStreet });
    const [cell] = summarizeAreas([at('a', '2026-11-01', 'Old St'), at('b', '2026-11-02', 'Old St'), at('c', '2026-12-20', 'New St')], { today: TODAY, range: '30', by: 'grid' });
    assert.equal(cell.name, 'Near New St');
  });
});

describe('grid cells', () => {
  it('puts nearby points in the same cell and far points in different cells', () => {
    const a = cellKeyFor(MISSION.lat, MISSION.lng);
    assert.equal(cellKeyFor(MISSION.lat + 0.0002, MISSION.lng + 0.0002), a);
    assert.notEqual(cellKeyFor(TENDERLOIN.lat, TENDERLOIN.lng), a);
  });

  it('returns the same key for a cell center, and corners about 200 m out', () => {
    const key = cellKeyFor(MISSION.lat, MISSION.lng);
    const center = cellCenter(key);
    assert.equal(cellKeyFor(center.lat, center.lng), key);
    const corners = cellCorners(key);
    assert.equal(corners.length, 6);
    const [cx, cy] = toMeters(center.lat, center.lng);
    for (const corner of corners) {
      const [x, y] = toMeters(corner.lat, corner.lng);
      assert.ok(Math.abs(Math.hypot(x - cx, y - cy) - 200) < 0.5);
    }
  });
});

describe('tapping near a cell', () => {
  const key = cellKeyFor(MISSION.lat, MISSION.lng);
  const cells = [{ key, center: cellCenter(key) }];

  it('picks the cell under the tap, or one just beside it when zoomed out', () => {
    assert.equal(nearestCell(cells, cells[0].center.lat, cells[0].center.lng, 0), key);
    // About 450 m east: outside the cell, inside a 24-pixel reach at zoom 12.
    const beside = { lat: cells[0].center.lat, lng: cells[0].center.lng + 0.0051 };
    assert.equal(nearestCell(cells, beside.lat, beside.lng, 0), null);
    assert.equal(nearestCell(cells, beside.lat, beside.lng, 24 * metersPerPixel(12)), key);
    assert.equal(nearestCell(cells, TENDERLOIN.lat, TENDERLOIN.lng, 24 * metersPerPixel(12)), null);
  });

  it('knows a pixel is about 30 m at zoom 12', () => {
    assert.ok(Math.abs(metersPerPixel(12) - 30.2) < 0.3);
  });
});

describe('periods and classes', () => {
  it('compares with the same number of days just before', () => {
    assert.deepEqual(previousWindow(TODAY, '30'), { from: '2026-10-24', to: '2026-11-22' });
    assert.equal(previousWindow(TODAY, 'all'), null);
  });

  it('uses fixed breaks per range and labels them', () => {
    assert.deepEqual(breakLabels(cellBreaks('90')), ['1', '2', '3–4', '5–7', '8+']);
    assert.deepEqual(breakLabels(cellBreaks('30')), ['1', '2', '3', '4–5', '6+']);
    assert.equal(classFor(0, cellBreaks('90')), 0);
    assert.equal(classFor(1, cellBreaks('90')), 1);
    assert.equal(classFor(5, cellBreaks('90')), 4);
    assert.equal(classFor(500, cellBreaks('90')), 5);
  });

  it('opens Grid and Neighborhoods on 90 days and Pins on 30', () => {
    assert.equal(defaultRangeFor('grid'), '90');
    assert.equal(defaultRangeFor('neighborhoods'), '90');
    assert.equal(defaultRangeFor('pins'), '30');
  });

  it('keeps a picked range across views, and leaves an unpicked one to each view', () => {
    const base = { view: 'grid', nextView: 'grid', range: '90', nextRange: '90', inLink: undefined } as const;
    // Nothing about the range changed.
    assert.equal(rangeForLink(base), undefined);
    assert.equal(rangeForLink({ ...base, range: '180', nextRange: '180', inLink: '180' }), '180');
    // A pick is saved, unless it is what the view opens with.
    assert.equal(rangeForLink({ ...base, nextRange: '30' }), '30');
    assert.equal(rangeForLink({ ...base, range: '30', nextRange: '90', inLink: '30' }), undefined);
    // Show pins here keeps the dates the area counted.
    assert.equal(rangeForLink({ ...base, nextView: 'pins' }), '90');
  });

  it('splits neighborhood rates into five classes', () => {
    const breaks = rateBreaks([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    assert.equal(breaks.length, 4);
    assert.equal(rateClass(0, breaks), 0);
    assert.equal(rateClass(1, breaks), 1);
    assert.equal(rateClass(10, breaks), 5);
  });

  it('treats a change from small numbers as about the same', () => {
    assert.equal(changeClass(3, 0), 3);
    assert.equal(changeClass(10, 2), 5);
    assert.equal(changeClass(2, 10), 1);
    assert.equal(changeClass(10, 10), 3);
    assert.equal(changeClass(11, 10), 3);
    assert.equal(changeClass(12, 10), 4);
    assert.equal(changeLabel(5, 0), 'New');
    assert.equal(changeLabel(15, 10), '+50%');
    assert.equal(changeLabel(5, 10), '-50%');
  });
});

describe('summarizeAreas', () => {
  const records = [
    activity('a1', MISSION.lat, MISSION.lng, '2026-12-20', 'High', { crossStreet: 'Mission St & 16th St' }),
    activity('a2', MISSION.lat + 0.0001, MISSION.lng, '2026-12-01', 'Moderate'),
    activity('a3', MISSION.lat, MISSION.lng + 0.0001, '2026-11-10', 'Low'),
    activity('a4', TENDERLOIN.lat, TENDERLOIN.lng, '2026-12-15', 'Low'),
    activity('a5', null, null, '2026-12-15'),
    activity('a6', 37.8, -122.3, '2026-12-15'),
  ];

  it('counts each cell now and before, with levels and weeks', () => {
    const cells = summarizeAreas(records, { today: TODAY, range: '30', by: 'grid' });
    assert.equal(cells.length, 3, 'Mission, Tenderloin and the Bay point each get a cell; no pin is skipped');
    const mission = cells.find(c => c.neighborhood === 'Mission');
    assert.ok(mission);
    assert.equal(mission.name, 'Near Mission St & 16th St');
    assert.equal(cells.find(c => c.neighborhood === 'Tenderloin')?.name, 'Part of Tenderloin');
    assert.equal(mission.now, 2);
    assert.equal(mission.before, 1);
    assert.deepEqual(mission.levels, { Low: 0, Moderate: 1, High: 1 });
    assert.equal(mission.weeks.length, 12);
    assert.equal(mission.weeks[11], 1, 'Dec 20 is this week');
    assert.equal(mission.weeks.reduce((a, b) => a + b, 0), 3);
  });

  it('counts by neighborhood with a rate, leaving out points off the map', () => {
    const places = summarizeAreas(records, { today: TODAY, range: '30', by: 'neighborhoods' });
    assert.deepEqual(places.map(p => p.key).sort(), ['Mission', 'Tenderloin']);
    const tenderloin = places.find(p => p.key === 'Tenderloin');
    assert.ok(tenderloin?.rate && tenderloin.squareMiles && Math.abs(tenderloin.rate - 1 / tenderloin.squareMiles) < 1e-9);
    assert.equal(places[0].key, 'Tenderloin', 'the small Tenderloin has the higher rate');
  });

  it('lists busy cells, those in the top two classes, busiest first', () => {
    const at = (id: string, count: number, lat: number, lng: number) => Array.from({ length: count }, (_, i) => activity(`${id}${i}`, lat, lng, '2026-12-10'));
    const cells = summarizeAreas([...at('a', 5, MISSION.lat, MISSION.lng), ...at('b', 6, 37.7835, -122.4115), ...at('c', 4, 37.73, -122.45)], { today: TODAY, range: '30', by: 'grid' });
    assert.deepEqual(busyCells(cells, '90').map(cell => cell.now), [6, 5]);
    assert.deepEqual(busyCells(cells, '180'), []);
  });

  it("counts levels by the picked pest's own level, and by the worse one for all pests", () => {
    const at = (id: string, level: string, more: Partial<MapActivityAreaItem>) => activity(id, MISSION.lat, MISSION.lng, '2026-12-20', level, more);
    const both = [at('both', 'Low', { pests: ['Rats', 'Mosquitoes'], mosquitoLevel: 'High' }), at('mosquito', '', { pests: ['Mosquitoes'], signsObserved: [], mosquitoLevel: 'Moderate' })];
    const levels = (more: { pest?: string; level?: string }) => summarizeAreas(both, { today: TODAY, range: '30', by: 'grid', ...more })[0]!.levels;
    assert.deepEqual(levels({}), { Low: 0, Moderate: 1, High: 1 });
    assert.deepEqual(levels({ pest: 'Mosquitoes' }), { Low: 0, Moderate: 1, High: 1 });
    assert.deepEqual(levels({ pest: 'Rats' }), { Low: 1, Moderate: 0, High: 0 });
    // With a level picked, the bars agree with it.
    assert.deepEqual(levels({ level: 'Low' }), { Low: 2, Moderate: 0, High: 0 });
  });
});

describe('what an area view counts', () => {
  it('counts activity of every pest, but not visits that found none', () => {
    const records = [
      activity('rats', MISSION.lat, MISSION.lng, TODAY),
      activity('none', MISSION.lat, MISSION.lng, TODAY, 'Low', { noActivityObserved: true, signsObserved: [], pests: [] }),
      activity('mosquito', MISSION.lat, MISSION.lng, TODAY, 'Low', { signsObserved: [], pests: ['Mosquitoes'] }),
      { id: 'c1', kind: 'complaints', latitude: MISSION.lat, longitude: MISSION.lng, dateDay: TODAY } as MapRecord,
    ];
    assert.deepEqual(recordsForMeasure(records, 'areas').map(r => r.id), ['rats', 'mosquito']);
    assert.deepEqual(recordsForMeasure(records, 'complaints').map(r => r.id), ['c1']);
  });

  it('names what it counts after the picked pest', () => {
    assert.deepEqual(areaMeasureLabels('areas', ''), { option: 'Activity', plural: 'activity records', one: 'activity record' });
    assert.equal(areaMeasureLabels('areas', 'Rats').plural, 'rat activity records');
    assert.equal(areaMeasureLabels('areas', 'Mosquitoes').one, 'mosquito activity record');
    assert.equal(areaMeasureLabels('areas', 'Cockroaches').plural, 'cockroach activity records');
    assert.equal(areaMeasureLabels('complaints', 'Rats').plural, 'complaints');
  });

  it('knows how far back the loaded records are complete', () => {
    const days = [{ dateDay: '2026-12-01' }, { dateDay: '2026-09-15' }];
    assert.equal(completeSince(days, false), null);
    assert.equal(completeSince(days, true), '2026-09-16');
  });

  it('goes by sent activity, because activity not yet sent loads first however old it is', () => {
    const areas = [{ dateDay: '2025-01-05', state: 'unsent' }, { dateDay: '2026-12-01', state: 'sent' }, { dateDay: '2026-09-15', state: 'sent' }];
    assert.equal(completeSince(areas, true), '2026-09-16');
  });
});
