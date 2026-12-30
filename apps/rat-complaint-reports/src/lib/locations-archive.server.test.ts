/// <reference types="bun-types/test" />
import { beforeEach, describe, expect, it, mock } from 'bun:test';

type Row = Record<string, unknown>;

const LOC_NONE = '11111111-1111-4111-8111-111111111111';
const LOC_COVERED = '22222222-2222-4222-8222-222222222222';
const LOC_BASIN = '33333333-3333-4333-8333-333333333333';
const LOC_UNSET = '44444444-4444-4444-8444-444444444444';
const REQ_SENT = '88888888-8888-4888-8888-888888888881';
const REQ_DRAFT = '88888888-8888-4888-8888-888888888882';

let locationRows: Row[] = [];
let activityRows: Row[] = [];
let supportRows: Row[] = [];
let baitingRequests: Row[] = [];
let requestSupportLinks: Row[] = [];

class ZiteError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

mock.module('zitejs/start', () => ({ ZiteError }));
mock.module('zitejs/email', () => ({ Email: { send: async () => ({ success: true }) } }));
mock.module('zitejs/db', () => ({
  zite: {
    sql: async ({ query, params }: { query: string; params?: unknown[] }) => {
      if (query.includes('FROM "Supervisors"')) {
        return { rows: [{}] };
      }
      if (query.includes('FROM "RequestSupport" s')) {
        return { rows: supportRows };
      }
      if (query.includes('FROM "ActivityAreas" a')) {
        const filterIds = params?.[1] ? (JSON.parse(String(params[1])) as string[]) : null;
        const byActivityId = query.includes('a.id = ANY');
        return {
          rows: activityRows.filter(row =>
            filterIds
              ? filterIds.includes(String(byActivityId ? row.id : row.locationRecordId))
              : Number(row.sentRequests ?? 0) === 0 && !row.noActivityObserved,
          ),
        };
      }
      if (query.includes('LEFT JOIN "ComplaintsLocations"')) {
        return {
          rows: locationRows
            .filter(row => !row.archived)
            .map(row => ({
              id: row.id,
              complaints: 0,
              openComplaints: 0,
              inspections: 1,
              requests: 0,
              lastInspected: '2026-12-20',
            })),
        };
      }
      if (query.includes('FROM "Locations"')) {
        return { rows: locationRows.filter(row => !row.archived) };
      }
      return { rows: [] };
    },
    auth: { findAllUsers: async () => ({ records: [] }) },
    locations: {
      findOne: async ({ id }: { id: string }) => locationRows.find(row => row.id === id),
      update: async ({ id, record }: { id: string; record: Row }) => {
        const found = locationRows.find(row => row.id === id);
        if (found) Object.assign(found, record);
        return found ?? {};
      },
    },
    sewerBaitingRequests: {
      findOne: async ({ id }: { id: string }) => baitingRequests.find(row => row.id === id),
    },
    pestecTreatmentVisits: {
      findAll: async () => ({ records: [] }),
    },
    requestSupport: {
      findAll: async ({ filters }: { filters?: Row }) => ({
        records: requestSupportLinks.filter(row => !filters?.request || row.request === filters.request),
      }),
    },
  },
}));

const { listLocationsWithCounts, setLocationArchived, updateLocationRecord } = await import('./locations.server');
const { loadBaitingRequestDetail } = await import('./baiting.server');

const makeLocation = (id: string, address: string, extra: Row = {}): Row => ({
  id,
  locationId: `L-${id.slice(0, 4)}`,
  legacyId: '',
  kind: 'Property',
  address,
  crossStreet: '',
  zipCode: '94110',
  blockLot: '',
  latitude: 37.76,
  longitude: -122.42,
  archived: false,
  ...extra,
});

const makeSpotRow = (id: string, locationRecordId: string, extra: Row = {}): Row => ({
  id,
  groupKey: 'g1',
  loggedAt: '2026-12-20T18:00:00.000Z',
  createdAt: '2026-12-20T18:00:00.000Z',
  dateObserved: '2026-12-20',
  location: '100 Main St',
  crossStreet: '',
  zipCode: '94110',
  latitude: 37.76,
  longitude: -122.42,
  signsObserved: ['Burrows'],
  signLevels: '{"Burrows":"Moderate"}',
  activityLevel: 'Moderate',
  pestsObserved: ['Rats'],
  otherActivity: '',
  treatmentPoint: '',
  exactSpot: '',
  photoSkipped: true,
  noActivityObserved: false,
  inspectionId: '99999999-0000-4000-8000-000000000001',
  locationRecordId,
  sentRequests: 0,
  openRequestId: null,
  openRequestNumber: null,
  ...extra,
});

const coverSpot = (activityId: string): Row => ({
  id: `dddddddd-dddd-4ddd-8ddd-${activityId.slice(-12)}`,
  covered: true,
  activityId,
  requestId: REQ_SENT,
  requestNumber: 'SBR-2026-00001',
  pestecStatus: 'Awaiting Pestec',
  sentToPestecAt: '2026-12-20T18:00:00.000Z',
  demoSentAt: null,
  baited: false,
});

beforeEach(() => {
  locationRows = [];
  activityRows = [];
  supportRows = [];
  baitingRequests = [];
  requestSupportLinks = [];
});

describe('listLocationsWithCounts', () => {
  it('sets unsent to 0 for Nothing (None) and Covered spots, and 1 when waitsForReview is true', async () => {
    locationRows = [
      makeLocation(LOC_NONE, '10 None St'),
      makeLocation(LOC_COVERED, '20 Covered St'),
      makeLocation(LOC_BASIN, '30 Basin St'),
      makeLocation(LOC_UNSET, '40 Unset St'),
    ];
    const coveredSpotId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
    activityRows = [
      makeSpotRow('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', LOC_NONE, { treatmentPoint: 'None' }),
      makeSpotRow(coveredSpotId, LOC_COVERED, { treatmentPoint: 'Catch basin' }),
      makeSpotRow('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', LOC_BASIN, { treatmentPoint: 'Catch basin' }),
      makeSpotRow('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4', LOC_UNSET, { treatmentPoint: '' }),
    ];
    supportRows = [coverSpot(coveredSpotId)];

    const listed = await listLocationsWithCounts();
    const byId = new Map(listed.map(item => [item.id, item.unsent]));
    expect(byId.get(LOC_NONE)).toBe(0);
    expect(byId.get(LOC_COVERED)).toBe(0);
    expect(byId.get(LOC_BASIN)).toBe(1);
    expect(byId.get(LOC_UNSET)).toBe(1);
  });
});

describe('setLocationArchived', () => {
  it('succeeds when spots are sent, unsent Nothing (None), or unsent Covered', async () => {
    locationRows = [
      makeLocation(LOC_NONE, '10 None St'),
      makeLocation(LOC_COVERED, '20 Covered St'),
    ];
    const coveredSpotId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3';
    activityRows = [
      makeSpotRow('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', LOC_NONE, { sentRequests: 1, treatmentPoint: 'Catch basin' }),
      makeSpotRow('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', LOC_NONE, { treatmentPoint: 'None' }),
      makeSpotRow(coveredSpotId, LOC_COVERED, { treatmentPoint: 'Catch basin' }),
    ];
    supportRows = [coverSpot(coveredSpotId)];

    await setLocationArchived(LOC_NONE, true);
    await setLocationArchived(LOC_COVERED, true);

    expect(locationRows.find(row => row.id === LOC_NONE)?.archived).toBe(true);
    expect(locationRows.find(row => row.id === LOC_COVERED)?.archived).toBe(true);
  });

  it('blocks archiving when any spot waitsForReview or sits on an unsent in_request draft', async () => {
    locationRows = [
      makeLocation(LOC_BASIN, '30 Basin St'),
      makeLocation(LOC_UNSET, '40 Unset St'),
      makeLocation(LOC_NONE, '10 Draft St'),
    ];
    activityRows = [
      makeSpotRow('cccccccc-cccc-4ccc-8ccc-ccccccccccc1', LOC_BASIN, { treatmentPoint: 'Catch basin' }),
      makeSpotRow('cccccccc-cccc-4ccc-8ccc-ccccccccccc2', LOC_UNSET, { treatmentPoint: '' }),
      makeSpotRow('cccccccc-cccc-4ccc-8ccc-ccccccccccc3', LOC_NONE, {
        treatmentPoint: 'None',
        openRequestId: REQ_DRAFT,
        openRequestNumber: 'SBR-2026-00002',
      }),
    ];

    await expect(setLocationArchived(LOC_BASIN, true)).rejects.toThrow('This location has activity that hasn’t been sent to Pestec');
    await expect(setLocationArchived(LOC_UNSET, true)).rejects.toThrow('This location has activity that hasn’t been sent to Pestec');
    await expect(setLocationArchived(LOC_NONE, true)).rejects.toThrow('This location has activity that hasn’t been sent to Pestec');

    expect(locationRows.every(row => row.archived === false)).toBe(true);
  });
});

describe('loadBaitingRequestDetail supporting activity', () => {
  it('marks unsent Nothing (None) rat activity as coverable without counting it as waiting in Review', async () => {
    const noneId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1';
    const basinId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2';
    const sentId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3';
    const coveredId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee4';
    const mosquitoId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee5';

    baitingRequests = [{
      id: REQ_SENT,
      requestNumber: 'SBR-2026-00001',
      status: 'Sent to Pestec',
      pestecStatus: 'Treated',
      sentToPestecAt: '2026-12-20T18:00:00.000Z',
    }];
    activityRows = [
      makeSpotRow(noneId, LOC_NONE, { treatmentPoint: 'None' }),
      makeSpotRow(basinId, LOC_BASIN, { treatmentPoint: 'Catch basin' }),
      makeSpotRow(sentId, LOC_BASIN, { treatmentPoint: 'Catch basin', sentRequests: 1 }),
      makeSpotRow(coveredId, LOC_COVERED, { treatmentPoint: 'None' }),
      makeSpotRow(mosquitoId, LOC_NONE, { pestsObserved: ['Mosquitoes'], signsObserved: [], signLevels: '{}', treatmentPoint: 'None' }),
    ];
    supportRows = [coverSpot(coveredId)];
    requestSupportLinks = [noneId, basinId, sentId, coveredId, mosquitoId].map(id => ({ request: REQ_SENT, activity: [id] }));

    const detail = await loadBaitingRequestDetail(REQ_SENT, { id: 'u1', email: 'sup@sfdph.org' });
    const byId = new Map(detail.supporting.map(item => [item.id, { waiting: item.waiting, coverable: item.coverable }]));

    expect(byId.get(noneId)).toEqual({ waiting: false, coverable: true });
    expect(byId.get(basinId)).toEqual({ waiting: true, coverable: true });
    expect(byId.get(sentId)).toEqual({ waiting: false, coverable: false });
    expect(byId.get(coveredId)).toEqual({ waiting: false, coverable: false });
    expect(byId.get(mosquitoId)).toEqual({ waiting: false, coverable: false });
  });
});

const boss = { id: 'boss', isSupervisor: true };
describe('updateLocationRecord', () => {
  const edit = (id: string) => ({ id, kind: 'Property' as const, address: '10 Old St', latitude: 37.7, longitude: -122.4, nearbyIds: [] });

  it('refuses an edit of a location that was merged, and leaves the kept one alone', async () => {
    locationRows = [makeLocation(LOC_NONE, '10 Old St', { archived: true, mergedIntoId: LOC_BASIN }), makeLocation(LOC_BASIN, '30 Basin St')];
    await expect(updateLocationRecord(edit(LOC_NONE), boss)).rejects.toThrow('Nothing was saved. This location was merged into L-3333');
    expect(locationRows[1]).toMatchObject({ address: '30 Basin St', latitude: 37.76 });
  });

  it('refuses an edit of an archived location until it is restored', async () => {
    locationRows = [makeLocation(LOC_BASIN, '30 Basin St', { archived: true })];
    await expect(updateLocationRecord(edit(LOC_BASIN), boss)).rejects.toThrow('This location is archived');
    expect(locationRows[0]).toMatchObject({ address: '30 Basin St' });
    await setLocationArchived(LOC_BASIN, false);
    await updateLocationRecord(edit(LOC_BASIN), boss);
    expect(locationRows[0]).toMatchObject({ address: '10 Old St' });
  });

  it('still saves an edit of a location that was not merged', async () => {
    locationRows = [makeLocation(LOC_BASIN, '30 Basin St')];
    await updateLocationRecord(edit(LOC_BASIN), boss);
    expect(locationRows[0]).toMatchObject({ address: '10 Old St', latitude: 37.7 });
  });
});
