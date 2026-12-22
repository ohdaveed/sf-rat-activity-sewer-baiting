import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { clusterStacks, groupBySharedGps } from './map-clustering';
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
