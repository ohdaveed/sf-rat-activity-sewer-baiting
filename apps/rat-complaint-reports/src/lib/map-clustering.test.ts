import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { clusterStacks, groupBySharedGps, listOf, opensAsList } from './map-clustering';
import { pestPinUrl } from './map-pins';
import type { MapComplaintItem, MapRecord } from './activity-map.types';

function makePoint(id: string, lat: number, lng: number, dateDay = '2026-12-20'): MapComplaintItem {
  return {
    id,
    kind: 'complaints',
    complaintId: id,
    caseNumber311: '',
    address: `${id} Market St`,
    crossStreet: '',
    zipCode: '94105',
    latitude: lat,
    longitude: lng,
    status: 'Open',
    complaintType: '',
    locationType: 'Business',
    technicianId: 'u1',
    technicianName: 'Alex',
    dateDay,
  };
}

describe('groupBySharedGps', () => {
  it('groups exact co-located records into a single stack ordered newest first', () => {
    const records: MapRecord[] = [
      makePoint('old', 37.7897, -122.4014, '2026-12-01'),
      makePoint('new', 37.789701, -122.401401, '2026-12-21'), // same 5-decimal key
      makePoint('other', 37.7641, -122.4662, '2026-12-10'),
    ];
    const stacks = groupBySharedGps(records);
    assert.equal(stacks.length, 2);
    const shared = stacks.find(stack => stack.items.length === 2);
    assert.ok(shared);
    assert.deepEqual(shared.items.map(item => item.id), ['new', 'old']);
  });
});

describe('clusterStacks', () => {
  it('clusters nearby points at city zoom and expands to individual stacks at zoom >= 16', () => {
    const records: MapRecord[] = [
      makePoint('p1', 37.775, -122.419),
      makePoint('p2', 37.775, -122.419), // shared GPS with p1
      makePoint('p3', 37.776, -122.418), // nearby point
      makePoint('far', 37.72, -122.49),
    ];
    const stacks = groupBySharedGps(records);

    const lowZoom = clusterStacks(stacks, 12, null);
    const clusterNode = lowZoom.find(node => node.type === 'cluster');
    assert.ok(clusterNode && clusterNode.type === 'cluster');
    assert.equal(clusterNode.count, 3);
    assert.equal(clusterNode.stackCount, 2);

    const highZoom = clusterStacks(stacks, 16, null);
    assert.equal(highZoom.filter(node => node.type === 'cluster').length, 0);
    assert.equal(highZoom.filter(node => node.type === 'stack').length, 1);
    assert.equal(highZoom.filter(node => node.type === 'single').length, 2);
  });

  it('counts mosquito and cockroach reports by themselves, and splits them as you zoom in', () => {
    const report = (id: string, pest: string, lat: number, lng: number) => ({ ...makePoint(id, lat, lng), kind: 'areas', pests: [pest], signsObserved: [], repeatCount: 0 }) as unknown as MapRecord;
    const records = [
      report('m1', 'Mosquitoes', 37.775, -122.419), report('m2', 'Mosquitoes', 37.7752, -122.4192), report('m3', 'Mosquitoes', 37.781, -122.419),
      report('r1', 'Cockroaches', 37.7751, -122.4191), report('r2', 'Cockroaches', 37.7753, -122.4189), makePoint('c1', 37.7751, -122.419),
    ];
    const at = (zoom: number) => clusterStacks(groupBySharedGps(records), zoom, null);
    const mosquitoes = (zoom: number) => at(zoom).filter(node => (node.type === 'single' ? node.item.id.startsWith('m') : node.pest === 'Mosquitoes')).map(node => (node.type === 'single' ? 1 : node.count)).sort();
    assert.deepEqual(mosquitoes(10), [3]);
    assert.deepEqual(mosquitoes(15), [1, 2]);
    assert.deepEqual(mosquitoes(16), [1, 1, 1]);
    assert.ok(at(15).some(node => node.type === 'cluster' && node.pest === 'Cockroaches' && node.count === 2));
    // Zoomed out they would cover the complaint, so both are badges on its pin.
    assert.deepEqual(at(10).map(node => [node.pest, Boolean(node.badge)]), [[null, false], ['Mosquitoes', true], ['Cockroaches', true]]);
    assert.ok(at(10).every(node => node.latitude === 37.7751 && node.longitude === -122.419));
    assert.ok(decodeURIComponent(pestPinUrl('Cockroaches', { total: 120 })).includes('>99+<'));
  });

  it('keeps pests on their own icon when rats or other records share the spot', () => {
    const report = (id: string) => ({ ...makePoint(id, 37.775, -122.419), kind: 'areas', pests: ['Mosquitoes'], signsObserved: [], repeatCount: 0 }) as unknown as MapRecord;
    const [same] = clusterStacks(groupBySharedGps([report('m1'), report('m2')]), 18, null);
    assert.ok(same.type === 'stack' && same.pest === 'Mosquitoes' && same.count === 2);
    const both = { ...report('b1'), pests: ['Rats', 'Mosquitoes', 'Cockroaches'], signsObserved: ['Droppings'] } as unknown as MapRecord;
    const kinds = (records: MapRecord[], zoom: number) => clusterStacks(groupBySharedGps(records), zoom, null).map(node => [node.pest, node.type === 'single' ? 1 : node.count]);
    for (const zoom of [11, 18]) {
      assert.deepEqual(kinds([report('m1'), makePoint('c1', 37.775, -122.419)], zoom), [[null, 1], ['Mosquitoes', 1]]);
      assert.deepEqual(kinds([report('m1'), both], zoom), [[null, 1], ['Mosquitoes', 2], ['Cockroaches', 1]]);
      const spots = clusterStacks(groupBySharedGps([report('m1'), both]), zoom, null);
      assert.ok(spots.every(node => node.latitude === 37.775 && node.longitude === -122.419));
      assert.deepEqual(spots.map(node => Boolean(node.badge)), [false, true, true]);
      assert.ok(spots.every(node => node.type !== 'cluster' && node.stack.items.length === 2));
    }
  });

  it('never draws a pest icon away from its reports', () => {
    const report = (id: string, lat: number, lng: number) => ({ ...makePoint(id, lat, lng), kind: 'areas', pests: ['Mosquitoes'], signsObserved: [], repeatCount: 0 }) as unknown as MapRecord;
    // Ocean Beach and the Bayview shore, each with complaints a few blocks away. Icons used to land in the water.
    const records = [report('west', 37.7605, -122.5038), report('east', 37.734, -122.391), makePoint('c1', 37.762, -122.499), makePoint('c2', 37.7345, -122.395), makePoint('c3', 37.736, -122.394)];
    for (const zoom of [10, 11, 12, 13, 14, 15, 16, 18]) {
      const px = (lat: number, lng: number) => [((lng + 180) / 360) * 256 * 2 ** zoom, (-Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI)) * 256 * 2 ** zoom];
      const nodes = clusterStacks(groupBySharedGps(records), zoom, null);
      const pests = nodes.filter(node => node.pest);
      assert.equal(pests.reduce((sum, node) => sum + (node.type === 'single' ? 1 : node.count), 0), 2);
      for (const node of pests) {
        const mine = node.type === 'single' ? [node.item] : node.items;
        const nearest = Math.min(...mine.map(item => Math.hypot(px(node.latitude, node.longitude)[0] - px(item.latitude!, item.longitude!)[0], px(node.latitude, node.longitude)[1] - px(item.latitude!, item.longitude!)[1])));
        // Alone, it's exactly on its report. As a badge, it's on a marker it would have covered.
        assert.ok(node.badge ? nearest < 36 : nearest < 0.01 || mine.length > 1, `zoom ${zoom}: ${nearest}`);
        if (node.badge) assert.ok(nodes.some(other => !other.badge && other.latitude === node.latitude && other.longitude === node.longitude));
      }
    }
  });

  it('lists same-pest reports a few feet apart when zooming in cannot split them', () => {
    const report = (id: string, lng: number) => ({ ...makePoint(id, 37.775, lng), kind: 'areas', pests: ['Mosquitoes'], signsObserved: [], repeatCount: 0 }) as unknown as MapRecord;
    const [node, ...rest] = clusterStacks(groupBySharedGps([report('m1', -122.419), report('m2', -122.418979)]), 17, null);
    assert.ok(rest.length === 0 && node.type === 'cluster' && node.items.length === 2);
    assert.equal(opensAsList(node, 17), true);
    assert.equal(opensAsList(node, 12), false);
  });

  it('opens a badge at its own reports, not at the marker it is drawn on', () => {
    const report = (id: string, lng: number) => ({ ...makePoint(id, 37.775, lng), kind: 'areas', pests: ['Mosquitoes'], signsObserved: [], repeatCount: 0 }) as unknown as MapRecord;
    const nodes = clusterStacks(groupBySharedGps([report('m1', -122.419), report('m2', -122.418989), makePoint('c1', 37.775, -122.4208)]), 13, null);
    const badge = nodes.find(node => node.badge);
    assert.ok(badge?.type === 'cluster' && badge.longitude === -122.4208 && opensAsList(badge, 13));
    const list = listOf(badge);
    assert.ok(Math.abs(list.longitude - -122.4189945) < 1e-6 && Math.abs(list.latitude - 37.775) < 1e-6);
    assert.deepEqual(list.items.map(item => item.id), ['m1', 'm2']);
    assert.equal(list.key, '37.77500,-122.41899');
  });

  it('never draws one badge over another of the same pest', () => {
    const report = (id: string, lng: number) => ({ ...makePoint(id, 37.775, lng), kind: 'areas', pests: ['Mosquitoes'], signsObserved: [], repeatCount: 0 }) as unknown as MapRecord;
    const zoom = 15;
    const lngAt = (x: number) => (x / (256 * 2 ** zoom)) * 360 - 180;
    const edge = Math.ceil((((-122.42 + 180) / 360) * 256 * 2 ** zoom) / 64) * 64;
    // Two complaints 1 px apart across a grid line, with a mosquito report 25 px to each side.
    const records = [makePoint('c1', 37.775, lngAt(edge - 0.5)), makePoint('c2', 37.775, lngAt(edge + 0.5)), report('m1', lngAt(edge - 25.5)), report('m2', lngAt(edge + 25.5))];
    const nodes = clusterStacks(groupBySharedGps(records), zoom, null);
    const badges = nodes.filter(node => node.badge);
    assert.equal(nodes.length - badges.length, 2);
    assert.deepEqual(badges.map(node => (node.type === 'single' ? 1 : node.count)), [2]);
  });

  it('clusters 1,500 SF points cleanly and quickly', () => {
    const records: MapRecord[] = [];
    for (let i = 0; i < 1500; i += 1) {
      const lat = 37.71 + ((i * 73) % 1000) * 0.0001;
      const lng = -122.51 + ((i * 137) % 1000) * 0.00013;
      records.push(makePoint(`c-${i}`, lat, lng));
    }
    const start = performance.now();
    const stacks = groupBySharedGps(records);
    const nodes = clusterStacks(stacks, 12, { north: 37.82, south: 37.70, east: -122.35, west: -122.52 });
    const elapsedMs = performance.now() - start;

    const totalAccounted = nodes.reduce((sum, node) => sum + (node.type === 'single' ? 1 : node.count), 0);
    assert.equal(totalAccounted, 1500);
    assert.ok(nodes.length < 150, `Expected compact cluster count at city zoom, got ${nodes.length}`);
    assert.ok(elapsedMs < 200, `Expected fast clustering (<200ms), took ${elapsedMs.toFixed(1)}ms`);
  });
});
