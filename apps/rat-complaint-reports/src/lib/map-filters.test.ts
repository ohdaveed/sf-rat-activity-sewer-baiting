import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_MAP_FILTERS, cutoffDayForRange, filterMapData, hasValidCoordinates } from './map-filters';
import type { ActivityMapPayload } from './activity-map.types';

function makePayload(): ActivityMapPayload {
  return {
    today: '2026-12-22',
    staff: [
      { id: 'u1', name: 'Alex Rivera' },
      { id: 'u2', name: 'Jordan Lee' },
    ],
    truncated: { complaints: false, areas: false, requests: false },
    complaints: [
      {
        id: 'c1',
        kind: 'complaints',
        complaintId: '420151',
        caseNumber311: '101001',
        address: '123 Market St',
        crossStreet: '2nd St',
        zipCode: '94105',
        latitude: 37.7897,
        longitude: -122.4014,
        status: 'Open',
        locationType: 'Business',
        technicianId: 'u1',
        technicianName: 'Alex Rivera',
        dateDay: '2026-12-20',
      },
      {
        id: 'c2',
        kind: 'complaints',
        complaintId: '420152',
        caseNumber311: '',
        address: '456 Valencia St',
        crossStreet: '16th St',
        zipCode: '94103',
        latitude: null,
        longitude: null,
        status: 'Request Sent',
        locationType: 'Residential',
        technicianId: 'u2',
        technicianName: 'Jordan Lee',
        dateDay: '2026-12-10',
      },
      {
        id: 'c3',
        kind: 'complaints',
        complaintId: '420153',
        caseNumber311: '',
        address: '789 Irving St',
        crossStreet: '9th Ave',
        zipCode: '94122',
        latitude: 37.7641,
        longitude: -122.4662,
        status: 'Closed',
        locationType: 'Residential',
        technicianId: 'u1',
        technicianName: 'Alex Rivera',
        dateDay: '2026-10-01',
      },
    ],
    areas: [
      {
        id: 'a1',
        kind: 'areas',
        complaintRecordId: 'c1',
        complaintId: '420151',
        location: '123 Market St',
        crossStreet: '2nd St',
        zipCode: '94105',
        latitude: 37.7897,
        longitude: -122.4014,
        locationType: 'Business',
        signsObserved: ['Burrows', 'Droppings'],
        activityLevel: 'High',
        technicianId: 'u2',
        technicianName: 'Jordan Lee',
        dateDay: '2026-12-21',
      },
      {
        id: 'a2',
        kind: 'areas',
        complaintRecordId: 'c2',
        complaintId: '420152',
        location: '456 Valencia St',
        crossStreet: '16th St',
        zipCode: '94103',
        latitude: 37.7652,
        longitude: -122.4219,
        locationType: 'Residential',
        signsObserved: ['Gnawing'],
        activityLevel: 'Low',
        technicianId: 'u2',
        technicianName: 'Jordan Lee',
        dateDay: '2026-12-12',
      },
    ],
    requests: [
      {
        id: 'r1',
        kind: 'requests',
        requestNumber: 'SBR-2026-00011',
        complaintRecordId: 'c1',
        complaintId: '420151',
        location: 'Market St & 2nd St',
        crossStreet: '2nd St',
        zipCode: '94105',
        latitude: 37.7897,
        longitude: -122.4014,
        signsObserved: ['Burrows'],
        activityLevel: 'High',
        technicianId: 'u1',
        technicianName: 'Alex Rivera',
        dateDay: '2026-12-21',
        status: 'Sent to Pestec',
        pestecStatus: 'Awaiting Pestec',
        sentToPestecAt: '2026-12-21T18:00:00Z',
        isTestSendOnly: false,
      },
      {
        id: 'r2',
        kind: 'requests',
        requestNumber: 'SBR-2026-00012',
        complaintRecordId: 'c2',
        complaintId: '420152',
        location: 'Valencia St & 16th St',
        crossStreet: '16th St',
        zipCode: '94103',
        latitude: 37.7652,
        longitude: -122.4219,
        signsObserved: ['Droppings'],
        activityLevel: 'Moderate',
        technicianId: 'u2',
        technicianName: 'Jordan Lee',
        dateDay: '2026-12-15',
        status: 'Not sent',
        pestecStatus: 'Awaiting Pestec',
        sentToPestecAt: '',
        isTestSendOnly: true,
      },
      {
        id: 'r3',
        kind: 'requests',
        requestNumber: 'SBR-2026-00001',
        complaintRecordId: 'c3',
        complaintId: '420153',
        location: 'Irving St & 9th Ave',
        crossStreet: '9th Ave',
        zipCode: '94122',
        latitude: 37.7641,
        longitude: -122.4662,
        signsObserved: ['Live Rodent'],
        activityLevel: 'High',
        technicianId: 'u1',
        technicianName: 'Alex Rivera',
        dateDay: '2026-10-05',
        status: 'Not sent',
        pestecStatus: 'Awaiting Pestec',
        sentToPestecAt: '',
        isTestSendOnly: false,
      },
    ],
  };
}

describe('hasValidCoordinates', () => {
  it('accepts valid SF coordinates and rejects null, NaN, and (0, 0)', () => {
    assert.equal(hasValidCoordinates(37.7749, -122.4194), true);
    assert.equal(hasValidCoordinates(null, -122.4), false);
    assert.equal(hasValidCoordinates(0, 0), false);
    assert.equal(hasValidCoordinates(Number.NaN, -122.4), false);
    assert.equal(hasValidCoordinates(95, -122.4), false);
  });
});

describe('cutoffDayForRange', () => {
  it('calculates inclusive SF calendar cutoffs', () => {
    assert.equal(cutoffDayForRange('2026-12-22', '30'), '2026-11-23');
    assert.equal(cutoffDayForRange('2026-12-22', 'all'), null);
  });
});

describe('filterMapData', () => {
  it('applies default 30-day filter and computes all 4 KPIs including unmapped records', () => {
    const result = filterMapData(makePayload(), DEFAULT_MAP_FILTERS);
    assert.equal(result.complaints.length, 2); // c3 is from October
    assert.equal(result.areas.length, 2);
    assert.equal(result.requests.length, 2); // r3 is from October
    assert.equal(result.visibleMapped.length, 5); // c2 has no pin
    assert.equal(result.visibleUnmappedCount, 1);
    assert.equal(result.kpis.openComplaints, 2); // c1 Open + c2 Request Sent
    assert.equal(result.kpis.strictlyOpenComplaints, 1);
    assert.equal(result.kpis.baitingRequestsLast30Days, 2);
    assert.equal(result.kpis.requestsNotSent, 1);
    assert.deepEqual(result.kpis.topZip, { zip: '94103', count: 3 }); // tie 94103 (3) vs 94105 (3) -> alphabetical tiebreak
  });

  it('cross-filters Complaints when Sign or Activity level is active even under cross-tech coverage', () => {
    const result = filterMapData(makePayload(), {
      ...DEFAULT_MAP_FILTERS,
      sign: 'Burrows',
      level: 'High',
    });
    // c1 is assigned to u1 while area a1 was logged by u2; c1 still matches Burrows + High.
    assert.deepEqual(result.complaints.map(c => c.id), ['c1']);
    assert.deepEqual(result.areas.map(a => a.id), ['a1']);
    assert.deepEqual(result.requests.map(r => r.id), ['r1']);
    assert.equal(result.kpis.openComplaints, 1);
    assert.equal(result.kpis.baitingRequestsLast30Days, 1);
    assert.equal(result.kpis.requestsNotSent, 0);
    assert.deepEqual(result.kpis.topZip, { zip: '94105', count: 3 });
  });

  it('respects technician filter and all-time range', () => {
    const result = filterMapData(makePayload(), {
      ...DEFAULT_MAP_FILTERS,
      tech: 'u1',
      range: 'all',
    });
    assert.deepEqual(result.complaints.map(c => c.id), ['c1', 'c3']);
    assert.deepEqual(result.areas.map(a => a.id), []);
    assert.deepEqual(result.requests.map(r => r.id), ['r1', 'r3']);
    assert.equal(result.kpis.openComplaints, 1); // c3 is Closed
    assert.equal(result.kpis.baitingRequestsLast30Days, 1); // only r1 is in last 30 days
    assert.equal(result.kpis.requestsNotSent, 1); // r3 is Not sent
  });

  it('respects layer toggles for both map pins and KPIs', () => {
    const result = filterMapData(makePayload(), {
      ...DEFAULT_MAP_FILTERS,
      layers: ['requests'],
    });
    assert.equal(result.complaints.length, 0);
    assert.equal(result.areas.length, 0);
    assert.equal(result.requests.length, 2);
    assert.equal(result.kpis.openComplaints, 0);
    assert.equal(result.kpis.baitingRequestsLast30Days, 2);
    assert.equal(result.kpis.requestsNotSent, 1);
  });
});
