import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { baitingRequestsNote, DEFAULT_MAP_FILTERS, awaitsRequest, cutoffDayForRange, filterMapData, filtersForPins, hasValidCoordinates, isDefaultMapFilters, levelForPest } from './map-filters';
import { MAP_COLORS, PIN_SVG_PATHS, complaintDirectionsUrl, layerLabel, pestPinUrl, pinFillColor, pinPest } from './map-pins';
import type { ActivityMapPayload, MapPestecLocationItem, MapRecord } from './activity-map.types';

function makePayload(): ActivityMapPayload {
  return {
    today: '2026-12-22',
    staff: [
      { id: 'u1', name: 'Alex Rivera' },
      { id: 'u2', name: 'Jordan Lee' },
    ],
    truncated: { complaints: false, areas: false, requests: false },
    openComplaints: [{ technicianId: 'u1', count: 4 }, { technicianId: 'u2', count: 2 }, { technicianId: '', count: 1 }],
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
        complaintType: 'Animals and Pests / Rats',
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
        complaintType: 'Animals and Pests / Other',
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
        complaintType: 'Animals and Pests / Mice',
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
        mosquitoLevel: '',
        failureStatus: '',
        technicianId: 'u2',
        technicianName: 'Jordan Lee',
        state: 'sent',
        requestId: 'r1',
        requestNumber: 'SBR-1',
        locationRecordId: '',
        locationId: '',
        noActivityObserved: false,
        pests: [],
        pestDetails: [],
        otherPestsOnly: false,
        repeatCount: 0,
        treatmentPoint: '',
        supports: [],
        coveredBy: null,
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
        mosquitoLevel: '',
        failureStatus: '',
        technicianId: 'u2',
        technicianName: 'Jordan Lee',
        state: 'sent',
        requestId: 'r1',
        requestNumber: 'SBR-1',
        locationRecordId: '',
        locationId: '',
        noActivityObserved: false,
        pests: [],
        pestDetails: [],
        otherPestsOnly: false,
        repeatCount: 0,
        treatmentPoint: '',
        supports: [],
        coveredBy: null,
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
        pestecStatus: 'Awaiting Pestec', baited: false,
        sentToPestecAt: '2026-12-21T18:00:00Z',
        overdue: false,
        acknowledgementLate: false,
        needsResend: false,
        isTestSendOnly: false,
        supportingIds: [],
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
        pestecStatus: 'Awaiting Pestec', baited: false,
        sentToPestecAt: '',
        overdue: false,
        acknowledgementLate: false,
        needsResend: false,
        isTestSendOnly: true,
        supportingIds: [],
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
        pestecStatus: 'Awaiting Pestec', baited: false,
        sentToPestecAt: '',
        overdue: false,
        acknowledgementLate: false,
        needsResend: false,
        isTestSendOnly: false,
        supportingIds: [],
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

describe('directions', () => {
  it('starts navigation to the pin, or to the address without one', () => {
    const complaint = { latitude: 37.76, longitude: -122.42, address: '1 A St', zipCode: '94103' };
    assert.equal(complaintDirectionsUrl(complaint), 'https://www.google.com/maps/dir/?api=1&destination=37.76,-122.42&dir_action=navigate');
    assert.equal(complaintDirectionsUrl({ ...complaint, latitude: null }), 'https://www.google.com/maps/dir/?api=1&destination=1%20A%20St%2C%20San%20Francisco%2C%20CA%2C%2094103&dir_action=navigate');
    assert.equal(complaintDirectionsUrl({ ...complaint, latitude: null, address: '' }), '');
  });
});

describe('pinPest', () => {
  it('pictures the pest when there are no rats, mosquitoes first', () => {
    const area = (pests: string[], signsObserved: string[] = []) => ({ kind: 'areas', pests, signsObserved }) as unknown as MapRecord;
    assert.equal(pinPest(area(['Mosquitoes', 'Cockroaches'])), 'Mosquitoes');
    assert.equal(pinPest(area(['Cockroaches'])), 'Cockroaches');
    assert.equal(pinPest(area(['Rats', 'Mosquitoes'], ['Droppings'])), null);
    assert.equal(pinPest(area(['Other'])), null);
    assert.equal(pinPest({ kind: 'requests' } as unknown as MapRecord), null);
    assert.ok(decodeURIComponent(pestPinUrl('Mosquitoes', { count: 12 })).includes('>9+<'));
    assert.ok(!pestPinUrl('Cockroaches').includes('text'));
  });
});

describe('cutoffDayForRange', () => {
  it('calculates inclusive SF calendar cutoffs', () => {
    assert.equal(cutoffDayForRange('2026-12-22', '30'), '2026-11-23');
    assert.equal(cutoffDayForRange('2026-12-22', 'all'), null);
  });
});

describe('filterMapData', () => {
  it('shows only repeat catch basins, even ones older than the range', () => {
    const payload = makePayload();
    const [area] = payload.areas;
    const old = { ...area, id: 'repeat', repeatCount: 3, dateDay: '2026-03-01', otherPestsOnly: true };
    const result = filterMapData({ ...payload, areas: [...payload.areas, old] }, { ...DEFAULT_MAP_FILTERS, repeats: true });
    assert.deepEqual(result.visibleMapped.map(item => item.id), ['repeat']);
  });

  it('applies default 30-day filter and computes all 4 KPIs including unmapped records', () => {
    const result = filterMapData(makePayload(), DEFAULT_MAP_FILTERS);
    assert.equal(result.complaints.length, 2); // c3 is from October
    assert.equal(result.areas.length, 2);
    assert.equal(result.requests.length, 2); // r3 is from October
    assert.equal(result.visibleMapped.length, 5); // c2 has no pin
    assert.equal(result.visibleUnmappedCount, 1);
    assert.equal(result.kpis.openComplaints, 7); // every date, not only the 30 days shown
    assert.equal(result.kpis.baitingRequests, 2);
    assert.equal(result.kpis.requestsNotSent, 1);
    assert.deepEqual(result.kpis.topZip, { zip: '94103', count: 3 }); // tie 94103 (3) vs 94105 (3) -> alphabetical tiebreak
  });

  it('cross-filters Complaints when Pest or Activity level is active even under cross-tech coverage', () => {
    const result = filterMapData(makePayload(), {
      ...DEFAULT_MAP_FILTERS,
      pest: 'Rats',
      level: 'High',
    });
    // c1 is assigned to u1 while area a1 was logged by u2; c1 still matches Rats + High.
    assert.deepEqual(result.complaints.map(c => c.id), ['c1']);
    assert.deepEqual(result.areas.map(a => a.id), ['a1']);
    assert.deepEqual(result.requests.map(r => r.id), ['r1']);
    assert.equal(result.kpis.openComplaints, 7); // pest and level filters don't change it
    assert.equal(result.kpis.baitingRequests, 1);
    assert.equal(result.kpis.requestsNotSent, 0);
    assert.deepEqual(result.kpis.topZip, { zip: '94105', count: 3 });
  });

  it('keeps activity that still needs a request on the map however old it is', () => {
    const payload = makePayload();
    payload.areas = payload.areas.map(area => ({ ...area, dateDay: '2020-01-01' }));
    const areasShown = () => filterMapData(payload, DEFAULT_MAP_FILTERS).visibleMapped.filter(item => item.kind === 'areas').map(item => item.id);
    assert.deepEqual(areasShown(), []);
    payload.areas[0]!.state = 'unsent';
    payload.areas[1]!.state = 'in_request';
    assert.deepEqual(areasShown(), ['a1', 'a2']);
    payload.areas[0]!.noActivityObserved = true;
    assert.deepEqual(areasShown(), ['a2']);
    // Mosquitoes alone never wait for a request, so an old report leaves the map like any other.
    payload.areas[1]!.otherPestsOnly = true;
    assert.deepEqual(areasShown(), []);
  });

  it('does not keep unsent "Nothing" (treatmentPoint = None) rat activity past the date cutoff, while keeping in_request drafts', () => {
    const payload = makePayload();
    const base = payload.areas[0]!;
    const oldDay = '2026-01-01';
    const noneOld = { ...base, id: 'none-old', dateDay: oldDay, state: 'unsent' as const, treatmentPoint: 'None' };
    const noneRecent = { ...base, id: 'none-recent', dateDay: '2026-12-20', state: 'unsent' as const, treatmentPoint: 'None' };
    const draftOld = { ...base, id: 'draft-old', dateDay: oldDay, state: 'in_request' as const, treatmentPoint: 'None' };
    const basinOld = { ...base, id: 'basin-old', dateDay: oldDay, state: 'unsent' as const, treatmentPoint: 'Catch basin' };
    const unsetOld = { ...base, id: 'unset-old', dateDay: oldDay, state: 'unsent' as const, treatmentPoint: '' };
    const coveredOld = { ...basinOld, id: 'covered-old', coveredBy: { id: 'r1', requestNumber: 'SBR-1' } };

    assert.equal(awaitsRequest(noneOld), false);
    assert.equal(awaitsRequest(draftOld), true);
    assert.equal(awaitsRequest(basinOld), true);
    assert.equal(awaitsRequest(unsetOld), true);
    assert.equal(awaitsRequest(coveredOld), false);

    const result = filterMapData(
      { ...payload, today: '2026-12-24', areas: [noneOld, noneRecent, draftOld, basinOld, unsetOld, coveredOld] },
      DEFAULT_MAP_FILTERS,
    );
    assert.deepEqual(result.areas.map(a => a.id), ['none-recent', 'draft-old', 'basin-old', 'unset-old']);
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
    assert.equal(result.kpis.openComplaints, 4); // this technician's only
    assert.equal(result.kpis.baitingRequests, 2); // r1 and r3: the count follows the date range
    assert.equal(result.kpis.requestsNotSent, 1); // r3 is Not sent
  });

  it('respects layer toggles for map pins, and leaves the KPIs alone', () => {
    const result = filterMapData(makePayload(), {
      ...DEFAULT_MAP_FILTERS,
      layers: ['requests'],
    });
    assert.equal(result.complaints.length, 0);
    assert.equal(result.areas.length, 0);
    assert.equal(result.requests.length, 2);
    const { topZip: _zip, ...all } = filterMapData(makePayload(), DEFAULT_MAP_FILTERS).kpis;
    for (const change of [{ layers: ['requests' as const] }, { layers: [] }, { repeats: true }]) {
      const { topZip: _other, ...kpis } = filterMapData(makePayload(), { ...DEFAULT_MAP_FILTERS, ...change }).kpis;
      assert.deepEqual(kpis, all);
    }
  });

  it('counts a request as waiting to send the same way as Needs action', () => {
    const payload = makePayload();
    const base = { ...payload.requests[0]!, status: 'Not sent', pestecStatus: '', isTestSendOnly: true };
    payload.requests = [
      { ...base, id: 'never-sent', isTestSendOnly: false },
      { ...base, id: 'test-sent' },
      { ...base, id: 'test-treated', pestecStatus: 'Treated' },
      { ...base, id: 'closed', pestecStatus: 'Closed' },
    ];
    const { kpis } = filterMapData(payload, { ...DEFAULT_MAP_FILTERS, range: 'all' });
    const toDo = filterMapData(payload, { ...DEFAULT_MAP_FILTERS, range: 'all', needsAction: true });
    assert.deepEqual(toDo.requests.map(item => item.id), ['never-sent', 'test-sent']);
    assert.equal(kpis.requestsNotSent, 2);
    assert.equal(kpis.baitingRequests, 4); // the tile's main number is still every request
  });

  it('says how many of the counted requests still have to be sent', () => {
    assert.equal(baitingRequestsNote(0, 0), 'None in this period');
    assert.equal(baitingRequestsNote(3, 0), 'None waiting to send to Pestec'); // some may be test sends, which never went
    assert.equal(baitingRequestsNote(45, 45), 'All waiting to send to Pestec');
    assert.equal(baitingRequestsNote(1, 1), 'Waiting to send to Pestec');
    assert.equal(baitingRequestsNote(45, 12), '12 waiting to send to Pestec');
  });

  it('filters activity by pest and matches each pest to its own activity level', () => {
    const payload = makePayload();
    const mosquitoes = { ...payload.areas[0]!, id: 'm1', pests: ['Mosquitoes'], signsObserved: [], activityLevel: '', mosquitoLevel: 'High', otherPestsOnly: true };
    const cockroaches = { ...mosquitoes, id: 'c1', pests: ['Cockroaches'], mosquitoLevel: '' };
    payload.areas.push(mosquitoes, { ...mosquitoes, id: 'm2', mosquitoLevel: 'Low' }, cockroaches);
    const shown = (change: Partial<typeof DEFAULT_MAP_FILTERS>) => filterMapData(payload, { ...DEFAULT_MAP_FILTERS, ...change }).areas.map(area => area.id);
    assert.deepEqual(shown({ level: 'High' }), ['a1', 'm1']);
    assert.deepEqual(shown({ level: 'Low' }), ['a2', 'm2']);
    assert.deepEqual(shown({ pest: 'Rats' }), ['a1', 'a2']);
    assert.deepEqual(shown({ pest: 'Mosquitoes' }), ['m1', 'm2']);
    assert.deepEqual(shown({ pest: 'Cockroaches' }), ['c1']);
    assert.deepEqual(shown({ pest: 'Mosquitoes', level: 'High' }), ['m1']);
  });

  it('ignores an activity level for cockroaches, which have none', () => {
    const payload = makePayload();
    payload.areas.push({ ...payload.areas[0]!, id: 'roach', pests: ['Cockroaches'], signsObserved: [], activityLevel: '', otherPestsOnly: true });
    assert.deepEqual(filterMapData(payload, { ...DEFAULT_MAP_FILTERS, pest: 'Cockroaches', level: 'High' }).areas.map(area => area.id), ['roach']);
    assert.equal(levelForPest('Cockroaches', 'High'), '');
    assert.equal(levelForPest('Mosquitoes', 'High'), 'High');
    assert.equal(levelForPest('', 'High'), 'High');
  });

  describe('complaints under a pest', () => {
    const shown = (payload: ActivityMapPayload, change: Partial<typeof DEFAULT_MAP_FILTERS>) =>
      filterMapData(payload, { ...DEFAULT_MAP_FILTERS, ...change }).complaints.map(item => item.id);
    /** Three complaints nobody has visited: rats, mice and another pest. */
    const unvisited = () => {
      const payload = makePayload();
      return { ...payload, areas: [], requests: [], complaints: payload.complaints.map((item, n) => ({ ...item, dateDay: '2026-12-20', complaintType: ['Animals and Pests / Rats', 'Animals and Pests / Mice', 'Animals and Pests / Other'][n]! })) };
    };

    it('keeps rat and mouse complaints nobody has visited under Rats', () => {
      assert.deepEqual(shown(unvisited(), { pest: 'Rats' }), ['c1', 'c2']);
    });

    it('leaves complaints with no matching activity out under the other pests and under a level', () => {
      assert.deepEqual(shown(unvisited(), { pest: 'Mosquitoes' }), []);
      assert.deepEqual(shown(unvisited(), { pest: 'Rats', level: 'High' }), []);
    });

    it('counts the same complaints whatever range the linked activity is in', () => {
      const payload = makePayload();
      payload.complaints[0]!.complaintType = 'Animals and Pests / Other';
      payload.areas[0]!.dateDay = '2026-01-05';
      payload.requests = [];
      assert.deepEqual(shown(payload, { pest: 'Rats' }), ['c1', 'c2']);
      assert.deepEqual(shown(payload, { pest: 'Rats', level: 'High' }), ['c1']);
    });
  });

  describe('Needs action', () => {
    const needs = (payload: ActivityMapPayload, change: Partial<typeof DEFAULT_MAP_FILTERS> = {}) => filterMapData(payload, { ...DEFAULT_MAP_FILTERS, needsAction: true, ...change });
    const ids = (records: readonly { id: string }[]) => records.map(record => record.id);

    it('shows open complaints of any date', () => {
      const payload = makePayload();
      payload.complaints[2]!.status = 'Open';
      assert.deepEqual(ids(needs(payload).complaints), ['c1', 'c3']);
    });

    it('shows activity that still needs a request or a treatment failure notice', () => {
      const payload = makePayload();
      const base = { ...payload.areas[0]!, dateDay: '2026-01-05', treatmentPoint: 'Catch basin' };
      const larvae = { ...base, pests: ['Mosquitoes'], signsObserved: [], otherPestsOnly: true };
      payload.areas = [
        { ...base, id: 'unsent', state: 'unsent' },
        { ...base, id: 'on-request', state: 'in_request' },
        { ...base, id: 'nothing-to-treat', state: 'unsent', treatmentPoint: 'None' },
        { ...base, id: 'sent' },
        { ...larvae, id: 'notice-waiting', failureStatus: 'Waiting' },
        { ...larvae, id: 'notice-sent', failureStatus: 'Sent' },
      ];
      assert.deepEqual(ids(needs(payload).areas), ['unsent', 'notice-waiting']);
    });

    it('shows requests staff must send, send again or follow up', () => {
      const payload = makePayload();
      const sent = { ...payload.requests[0]!, dateDay: '2026-01-05' };
      payload.requests = [
        { ...sent, id: 'on-time' },
        { ...sent, id: 'treated', pestecStatus: 'Treated' },
        { ...sent, id: 'overdue', overdue: true },
        { ...sent, id: 'late', acknowledgementLate: true },
        { ...sent, id: 'could-not-treat', pestecStatus: 'Could not treat' },
        { ...sent, id: 'not-finished', pestecStatus: 'Responded' },
        { ...sent, id: 'resend', needsResend: true },
        { ...sent, id: 'not-sent', status: 'Not sent', sentToPestecAt: '' },
        { ...sent, id: 'treated-after-test-send', status: 'Not sent', sentToPestecAt: '', pestecStatus: 'Treated' },
        { ...sent, id: 'closed-unsent', status: 'Not sent', sentToPestecAt: '', pestecStatus: 'Closed' },
        { ...sent, id: 'closed-resend', needsResend: true, pestecStatus: 'Closed' },
      ];
      assert.deepEqual(ids(needs(payload).requests), ['overdue', 'late', 'could-not-treat', 'not-finished', 'resend', 'not-sent']);
    });

    it('works with the other filters and leaves the number tiles alone', () => {
      const payload = makePayload();
      assert.deepEqual(ids(needs(payload, { tech: 'u2' }).complaints), []);
      assert.deepEqual(ids(needs(payload, { repeats: true }).visibleRecords), []);
      const { topZip: _a, ...now } = needs(payload).kpis;
      const { topZip: _b, ...before } = filterMapData(payload, DEFAULT_MAP_FILTERS).kpis;
      assert.deepEqual(now, before);
    });

    it('is not a default, so Reset filters clears it', () => {
      assert.equal(isDefaultMapFilters(DEFAULT_MAP_FILTERS), true);
      assert.equal(isDefaultMapFilters({ ...DEFAULT_MAP_FILTERS, needsAction: true }), false);
    });
  });

  it('supports optional 4th Pestec layer with status colors, distinct pin silhouette, and filtering', () => {
    const pestecItems: MapPestecLocationItem[] = [
      {
        id: 'p1',
        kind: 'pestec',
        visitId: 'v1',
        requestId: 'r1',
        requestNumber: 'SBR-2026-00011',
        complaintRecordId: 'c1',
        complaintId: '420151',
        location: 'Market St & 2nd St',
        crossStreet: '2nd St',
        zipCode: '94105',
        latitude: 37.7897,
        longitude: -122.4014,
        structureType: 'Sewer manhole',
        structureId: 'MH-12',
        pucId: '',
        treated: 'Baited',
        baitProduct: 'FirstStrike',
        baitEaten: '51-75%',
        obstructed: false,
        obstructionTypes: [],
        missingHardware: [],
        hardwareReplaced: false,
        standingWater: 'No',
        mosquitoesSeen: 'None',
        mosquitoLevel: '',
        visitType: 'Initial baiting',
        pestecTechnician: 'Sam Tech',
        technicianId: 'u1',
        technicianName: 'Alex Rivera',
        dateDay: '2026-12-21',
      },
      {
        id: 'p2',
        kind: 'pestec',
        visitId: 'v2',
        requestId: 'r2',
        requestNumber: 'SBR-2026-00012',
        complaintRecordId: 'c2',
        complaintId: '420152',
        location: 'Valencia St & 16th St',
        crossStreet: '16th St',
        zipCode: '94103',
        latitude: 37.7652,
        longitude: -122.4219,
        structureType: 'Catch basin',
        structureId: '',
        pucId: '',
        treated: 'Not baited',
        baitProduct: '',
        baitEaten: '',
        obstructed: true,
        obstructionTypes: ['Parked vehicle'],
        missingHardware: [],
        hardwareReplaced: false,
        standingWater: 'Yes',
        mosquitoesSeen: 'Larvae',
        mosquitoLevel: 'Moderate',
        visitType: 'Initial baiting',
        pestecTechnician: 'Sam Tech',
        technicianId: 'u2',
        technicianName: 'Jordan Lee',
        dateDay: '2026-12-18',
      },
      {
        id: 'p3',
        kind: 'pestec',
        visitId: 'v3',
        requestId: 'r3',
        requestNumber: 'SBR-2026-00001',
        complaintRecordId: 'c3',
        complaintId: '420153',
        location: 'Irving St & 9th Ave',
        crossStreet: '9th Ave',
        zipCode: '94122',
        latitude: 37.7641,
        longitude: -122.4662,
        structureType: 'Sewer manhole',
        structureId: '',
        pucId: '',
        treated: 'Not baited',
        baitProduct: '',
        baitEaten: '',
        obstructed: true,
        obstructionTypes: ['Debris or trash'],
        missingHardware: [],
        hardwareReplaced: false,
        standingWater: 'No',
        mosquitoesSeen: 'None',
        mosquitoLevel: '',
        visitType: 'Inspection only',
        pestecTechnician: 'Sam Tech',
        technicianId: 'u1',
        technicianName: 'Alex Rivera',
        dateDay: '2026-10-08',
      },
    ];

    const payload: ActivityMapPayload = { ...makePayload(), pestec: pestecItems, truncated: { complaints: false, areas: false, requests: false, pestec: false } };

    // Default 3-layer view keeps Pestec off until toggled, while still computing layerCounts.pestec.
    const defaultView = filterMapData(payload, DEFAULT_MAP_FILTERS);
    assert.equal(defaultView.pestec.length, 0);
    assert.equal(defaultView.layerCounts.pestec.mapped, 2); // p3 is from October

    // Enabling the 4th layer surfaces matching Pestec pins; the pest filter also finds reported mosquitoes.
    const pestecOnly = filterMapData(payload, { ...DEFAULT_MAP_FILTERS, layers: ['pestec'] });
    assert.deepEqual(pestecOnly.pestec.map(item => item.id), ['p1', 'p2']);
    assert.equal(pestecOnly.visibleMapped.length, 2);
    const mosquitoVisits = filterMapData(payload, { ...DEFAULT_MAP_FILTERS, layers: ['pestec'], pest: 'Mosquitoes' });
    assert.deepEqual(mosquitoVisits.pestec.map(item => item.id), ['p2']);
    // A recent visit stays under Rats when its request is older than the range.
    const oldRequest = { ...payload, requests: payload.requests.map(item => ({ ...item, dateDay: '2026-01-05' })) };
    assert.deepEqual(filterMapData(oldRequest, { ...DEFAULT_MAP_FILTERS, layers: ['pestec'], pest: 'Rats' }).pestec.map(item => item.id), ['p1', 'p2']);

    // Pin styling uses distinct hexagon silhouette and status colors (treated=low, obstructed=moderate, mosquito=high).
    assert.notEqual(PIN_SVG_PATHS.pestec.mapPath, PIN_SVG_PATHS.complaints.mapPath);
    assert.notEqual(PIN_SVG_PATHS.pestec.mapPath, PIN_SVG_PATHS.areas.mapPath);
    assert.notEqual(PIN_SVG_PATHS.pestec.mapPath, PIN_SVG_PATHS.requests.mapPath);
    assert.equal(layerLabel('pestec'), 'Treatment visit');
    assert.equal(pinFillColor(pestecItems[0]), MAP_COLORS.low);
    assert.equal(pinFillColor(pestecItems[1]), MAP_COLORS.high);
    assert.equal(pinFillColor(pestecItems[2]), MAP_COLORS.moderate);
  });
});

describe('filtersForPins', () => {
  it('shows every record the area counted, not only repeat catch basins', () => {
    const payload = makePayload();
    const from = { ...DEFAULT_MAP_FILTERS, layers: ['areas' as const], repeats: true, needsAction: true, range: 'all' as const };
    assert.equal(filterMapData(payload, from).visibleRecords.length, 0);
    const pins = filterMapData(payload, filtersForPins(from, 'complaints'));
    assert.equal(pins.complaints.length, payload.complaints.length);
    assert.equal(pins.areas.length, payload.areas.length);
  });
  it('keeps the other filters', () => {
    const from = { ...DEFAULT_MAP_FILTERS, tech: 'u1', range: '90' as const };
    assert.deepEqual(filtersForPins(from, 'areas'), from);
  });
});
