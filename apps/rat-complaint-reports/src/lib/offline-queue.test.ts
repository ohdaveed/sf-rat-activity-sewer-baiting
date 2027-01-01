import { redirect } from '@tanstack/react-router';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  signInAnswer,
  activityAreaRequest,
  countQueueByStatus,
  createIndexedDbQueueStore,
  createMemoryQueueStore,
  createOfflineQueueManager,
  createQueuedPhotoFile,
  isOfflineOrNetworkError,
  isServerError,
  MAX_SERVER_ERROR_TRIES,
  type OfflineActivityAreaPayload,
  type OfflineSyncHandlers,
  type UploadedPhotoRef,
} from './offline-queue';
import {
  existingInspectionOutcome,
  runIdempotentSubmission,
  submissionKeySchema,
} from './offline-sync.server';
import { formatGpsCoords } from './device-gps';

function makeHandlers(overrides: Partial<OfflineSyncHandlers> = {}): OfflineSyncHandlers {
  return {
    uploadPhoto: async (_blob, filename) => ({ url: `https://uploads.example.test/${filename}`, filename }),
    submitNote: async () => ({}),
    submitActivityArea: async () => ({}),
    submitBaitingRequest: async () => ({ sent: true, deliveryReason: 'sent' }),
    ...overrides,
  };
}

describe('whether someone is signed in', () => {
  it('takes only a 401 as signed out, so a Wi-Fi sign-in page is not mistaken for it', () => {
    assert.equal(signInAnswer({ status: 401, type: 'basic' }), 'signed out');
    assert.equal(signInAnswer({ status: 200, type: 'basic' }), 'signed in');
    assert.equal(signInAnswer({ status: 0, type: 'opaqueredirect' }), 'no answer');
  });
});

describe('isOfflineOrNetworkError', () => {
  it('classifies offline state and transport errors as offline/network errors', () => {
    assert.equal(isOfflineOrNetworkError(new Error("Upload failed: couldn't connect"), true), true);
    assert.equal(isOfflineOrNetworkError(new Error('Anything'), false), true);
    assert.equal(isOfflineOrNetworkError(new TypeError('Failed to fetch'), true), true);
    assert.equal(isOfflineOrNetworkError(new TypeError('Load failed'), true), true);
    assert.equal(isOfflineOrNetworkError(new Error('NetworkError when attempting to fetch resource.'), true), true);
    assert.equal(isOfflineOrNetworkError(Object.assign(new Error('Gateway timeout'), { status: 504 }), true), true);
    assert.equal(isOfflineOrNetworkError(Object.assign(new Error('Aborted'), { name: 'AbortError' }), true), true);
  });

  it('does not misclassify validation, auth, conflict, or 4xx server errors as offline', () => {
    assert.equal(isOfflineOrNetworkError(Object.assign(new Error('Restore this complaint first.'), { code: 'BAD_REQUEST' }), true), false);
    assert.equal(isOfflineOrNetworkError(Object.assign(new Error('Only supervisors can edit.'), { code: 'FORBIDDEN' }), true), false);
    assert.equal(isOfflineOrNetworkError(Object.assign(new Error('Duplicate ID'), { code: 'CONFLICT' }), true), false);
    assert.equal(isOfflineOrNetworkError(Object.assign(new Error('Not found'), { status: 404 }), true), false);
    assert.equal(isOfflineOrNetworkError(Object.assign(new Error('Unauthorized'), { status: 401 }), true), false);
    assert.equal(isOfflineOrNetworkError(new Error('Complaint is archived'), true), false);
  });
});

describe('formatGpsCoords', () => {
  it('formats finite coordinates to 6 decimals and rejects invalid values', () => {
    assert.equal(formatGpsCoords(37.7749296, -122.4194156), '37.774930, -122.419416');
    assert.equal(formatGpsCoords(null, -122.4194), '');
    assert.equal(formatGpsCoords(Number.NaN, -122.4194), '');
  });
});

describe('OfflineQueueManager', () => {
  it('enqueues all 3 entry kinds, preserves Blob photos and GPS, and prevents duplicate submissionKey in queue', async () => {
    const store = createMemoryQueueStore();
    let tick = 0;
    const manager = createOfflineQueueManager({
      store,
      handlers: makeHandlers(),
      isOnline: () => false,
      now: () => `2026-12-22T10:00:0${tick++}.000Z`,
    });

    const photo = createQueuedPhotoFile(new Blob(['img-bytes'], { type: 'image/jpeg' }), 'burrow.jpg');

    const noteItem = await manager.enqueue({
      kind: 'complaint_note',
      submissionKey: 'key-note-0001',
      complaintId: 'comp-1',
      complaintNumber: '420151',
      location: '123 Market St',
      payload: { complaintId: 'comp-1', note: 'Checked rear alley near dumpsters.', noteDate: '2026-12-22' },
    });

    // Re-enqueuing with the same submissionKey returns the existing item without duplicating.
    const dupNote = await manager.enqueue({
      kind: 'complaint_note',
      submissionKey: 'key-note-0001',
      complaintId: 'comp-1',
      payload: { complaintId: 'comp-1', note: 'Duplicate attempt', noteDate: '2026-12-22' },
    });
    assert.equal(dupNote.submissionKey, noteItem.submissionKey);

    await manager.enqueue({
      kind: 'activity_area',
      submissionKey: 'key-area-0001',
      complaintId: 'comp-1',
      complaintNumber: '420151',
      files: [photo],
      payload: {
        complaintId: 'comp-1',
        location: '123 Market St',
        latitude: 37.7897,
        longitude: -122.4014,
        signsObserved: ['Burrows', 'Droppings'],
        activityLevel: 'High',
        photos: [],
      },
    });

    await manager.enqueue({
      kind: 'baiting_request',
      submissionKey: 'key-bait-0001',
      complaintId: 'comp-1',
      complaintNumber: '420151',
      files: [photo],
      payload: {
        complaintId: 'comp-1',
        dateObserved: '2026-12-22',
        location: 'Market St & 2nd St',
        latitude: 37.7897,
        longitude: -122.4014,
        noActivityObserved: false,
        pestsObserved: ['Rats'],
        signsObserved: ['Burrows'],
        signLevels: { Burrows: 'High' },
        activityLevel: 'High',
        photosOrMaps: [],
        sendToPestec: true,
      },
    });

    const snapshot = manager.getSnapshot();
    assert.equal(snapshot.items.length, 3);
    assert.deepEqual(countQueueByStatus(snapshot.items), { total: 3, queued: 3, syncing: 0, failed: 0 });
    assert.equal(snapshot.items[1]?.files[0]?.filename, 'burrow.jpg');
    assert.equal(snapshot.items[2]?.latitude, 37.7897);
    assert.equal(snapshot.items[2]?.kind === 'baiting_request' && snapshot.items[2].payload.sendToPestec, true);
    assert.deepEqual(snapshot.items[2]?.kind === 'baiting_request' && snapshot.items[2].payload.signLevels, { Burrows: 'High' });
  });

  it('serializes concurrent syncAll calls so queued items are never double-submitted', async () => {
    const store = createMemoryQueueStore();
    const submittedKeys: string[] = [];
    let releaseFirst!: () => void;
    const gate = new Promise<void>(resolve => { releaseFirst = resolve; });

    const manager = createOfflineQueueManager({
      store,
      isOnline: () => true,
      handlers: makeHandlers({
        submitNote: async input => {
          submittedKeys.push(input.submissionKey);
          await gate;
        },
      }),
    });

    await manager.enqueue({
      kind: 'complaint_note',
      submissionKey: 'key-note-serial-1',
      complaintId: 'comp-1',
      payload: { complaintId: 'comp-1', note: 'Follow-up note', noteDate: '2026-12-22' },
    });

    const first = manager.syncAll();
    const second = manager.syncAll();
    const third = manager.syncItem('key-note-serial-1');

    releaseFirst();
    const [r1, r2, r3] = await Promise.all([first, second, third]);

    assert.deepEqual(submittedKeys, ['key-note-serial-1']);
    assert.equal(r1.syncedCount, 1);
    assert.equal(r2.syncedCount, 1);
    assert.equal(r3.syncedCount, 1);
    assert.equal(manager.getSnapshot().items.length, 0);
  });

  it('runs a tapped retry after the automatic sync that was already going', async () => {
    const note = (key: string) => ({ kind: 'complaint_note' as const, submissionKey: key, complaintId: 'comp-1', payload: { complaintId: 'comp-1', note: 'Note', noteDate: '2026-12-22' } });
    let open = () => {};
    let gate = Promise.resolve();
    let refuse = true;
    const sent: string[] = [];
    const manager = createOfflineQueueManager({
      store: createMemoryQueueStore(), isOnline: () => true,
      handlers: makeHandlers({
        submitNote: async input => {
          if (input.submissionKey === 'key-slow') await gate;
          else if (refuse) throw Object.assign(new Error('Refused'), { code: 'BAD_REQUEST' });
          sent.push(input.submissionKey);
        },
      }),
    });
    await manager.enqueue(note('key-refused'));
    await manager.syncAll();
    refuse = false;
    for (const retry of [() => manager.syncItem('key-refused'), () => manager.syncAll({ includeFailed: true })]) {
      sent.length = 0;
      gate = new Promise<void>(resolve => { open = resolve; });
      await manager.enqueue(note('key-slow'));
      const auto = manager.syncAll();
      const tapped = retry();
      open();
      assert.equal((await auto).syncedCount, 1);
      assert.equal((await tapped).syncedCount, 1);
      assert.deepEqual(sent, ['key-slow', 'key-refused']);
      refuse = true;
      await manager.enqueue(note('key-refused'));
      await manager.syncAll();
      refuse = false;
    }
  });

  it('uploads queued photo Blobs on reconnect, checkpoints partial uploads, and forwards sendToPestec on baiting_request', async () => {
    const store = createMemoryQueueStore();
    const uploadedFilenames: string[] = [];
    let failSecondUpload = true;
    let receivedBaiting: { submissionKey: string; sendToPestec: boolean; photosOrMaps: UploadedPhotoRef[] } | null = null;

    const manager = createOfflineQueueManager({
      store,
      isOnline: () => true,
      handlers: makeHandlers({
        uploadPhoto: async (_blob, filename) => {
          if (filename === 'photo-2.jpg' && failSecondUpload) {
            failSecondUpload = false;
            throw new TypeError('Failed to fetch');
          }
          uploadedFilenames.push(filename);
          return { url: `https://uploads.example.test/${filename}`, filename };
        },
        submitBaitingRequest: async input => {
          receivedBaiting = {
            submissionKey: input.submissionKey,
            sendToPestec: input.sendToPestec,
            photosOrMaps: input.photosOrMaps,
          };
          return { sent: true, deliveryReason: 'sent' };
        },
      }),
    });

    const photo1 = createQueuedPhotoFile(new Blob(['one'], { type: 'image/jpeg' }), 'photo-1.jpg');
    const photo2 = createQueuedPhotoFile(new Blob(['two'], { type: 'image/jpeg' }), 'photo-2.jpg');

    await manager.enqueue({
      kind: 'baiting_request',
      submissionKey: 'key-bait-photos-1',
      complaintId: 'comp-2',
      files: [photo1, photo2],
      payload: {
        complaintId: 'comp-2',
        dateObserved: '2026-12-22',
        location: '456 Valencia St',
        noActivityObserved: false,
        pestsObserved: ['Rats'],
        signsObserved: ['Droppings'],
        activityLevel: 'Moderate',
        photosOrMaps: [],
        sendToPestec: true,
      },
    });

    // First attempt uploads photo-1.jpg, hits network error on photo-2.jpg, and leaves item queued.
    const firstPass = await manager.syncAll();
    assert.equal(firstPass.deferredCount, 1);
    assert.equal(firstPass.syncedCount, 0);
    assert.equal(receivedBaiting, null);
    assert.deepEqual(uploadedFilenames, ['photo-1.jpg']);
    assert.equal(manager.getSnapshot().items[0]?.status, 'queued');

    // Second attempt skips already-uploaded photo-1.jpg, uploads photo-2.jpg, and submits once.
    const secondPass = await manager.syncAll();
    assert.equal(secondPass.syncedCount, 1);
    assert.equal(secondPass.pestecSentCount, 1);
    assert.deepEqual(uploadedFilenames, ['photo-1.jpg', 'photo-2.jpg']);
    assert.deepEqual(receivedBaiting, {
      submissionKey: 'key-bait-photos-1',
      sendToPestec: true,
      photosOrMaps: [
        { url: 'https://uploads.example.test/photo-1.jpg', filename: 'photo-1.jpg' },
        { url: 'https://uploads.example.test/photo-2.jpg', filename: 'photo-2.jpg' },
      ],
    });
    assert.equal(manager.getSnapshot().items.length, 0);
  });

  it('marks non-network server rejections as failed, continues other items, and supports manual Retry and Remove', async () => {
    const store = createMemoryQueueStore();
    let rejectFirst = true;
    const syncedAreas: string[] = [];

    const manager = createOfflineQueueManager({
      store,
      isOnline: () => true,
      handlers: makeHandlers({
        submitNote: async () => {
          if (rejectFirst) {
            throw Object.assign(new Error('Restore this complaint before adding notes.'), { code: 'BAD_REQUEST' });
          }
        },
        submitActivityArea: async input => {
          syncedAreas.push(input.submissionKey);
          return {};
        },
      }),
    });

    await manager.enqueue({
      kind: 'complaint_note',
      submissionKey: 'key-note-fail-1',
      complaintId: 'comp-archived',
      payload: { complaintId: 'comp-archived', note: 'Archived note', noteDate: '2026-12-22' },
    });
    await manager.enqueue({
      kind: 'activity_area',
      submissionKey: 'key-area-ok-2',
      complaintId: 'comp-active',
      payload: {
        complaintId: 'comp-active',
        location: '789 Irving St',
        signsObserved: ['Gnawing'],
        activityLevel: 'Low',
        photos: [],
      },
    });

    const pass = await manager.syncAll();
    assert.equal(pass.failedCount, 1);
    assert.equal(pass.syncedCount, 1);
    assert.deepEqual(syncedAreas, ['key-area-ok-2']);

    const remaining = manager.getSnapshot().items;
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0]?.status, 'failed');
    assert.equal(remaining[0]?.lastError, 'Restore this complaint before adding notes.');
    assert.equal(remaining[0]?.attemptCount, 1);

    // Automatic syncAll({ includeFailed: false }) skips failed items until user retries manually.
    const autoPass = await manager.syncAll({ includeFailed: false });
    assert.equal(autoPass.outcomes.length, 0);

    // Manual single-item retry succeeds after the issue is resolved.
    rejectFirst = false;
    const retryPass = await manager.syncItem('key-note-fail-1');
    assert.equal(retryPass.syncedCount, 1);
    assert.equal(manager.getSnapshot().items.length, 0);

    // Remove deletes a queued item cleanly.
    await manager.enqueue({
      kind: 'complaint_note',
      submissionKey: 'key-note-remove-1',
      complaintId: 'comp-1',
      payload: { complaintId: 'comp-1', note: 'Discard me', noteDate: '2026-12-22' },
    });
    assert.equal(await manager.remove('key-note-remove-1'), true);
    assert.equal(manager.getSnapshot().items.length, 0);
  });

  it('recovers items stuck in syncing status after a reload', async () => {
    const store = createMemoryQueueStore();
    await store.put({
      id: 'key-stuck-1',
      kind: 'complaint_note',
      submissionKey: 'key-stuck-1',
      complaintId: 'comp-1',
      summary: 'Stuck note',
      files: [],
      uploadedByFileId: {},
      payload: { complaintId: 'comp-1', note: 'Stuck note', noteDate: '2026-12-22' },
      createdAt: '2026-12-22T10:00:00.000Z',
      updatedAt: '2026-12-22T10:00:00.000Z',
      status: 'syncing',
      lastError: null,
      attemptCount: 1,
    });

    const manager = createOfflineQueueManager({
      store,
      handlers: makeHandlers(),
      isOnline: () => false,
    });
    const loaded = await manager.load();
    assert.equal(loaded[0]?.status, 'queued');
  });
});

describe('where waiting items are kept', () => {
  const note = { kind: 'complaint_note' as const, submissionKey: 'note-key-1', complaintId: 'c1', payload: { complaintId: 'c1', note: 'Test', noteDate: '2026-12-23' } };

  it("says so when the phone's storage can't be opened, and still holds the item in the tab", async () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: { open: () => { const request = { error: new Error('blocked') } as { error: Error; onerror?: () => void }; queueMicrotask(() => request.onerror?.()); return request; } },
    });
    try {
      const manager = createOfflineQueueManager({ store: createIndexedDbQueueStore('blocked'), handlers: makeHandlers(), isOnline: () => false });
      await manager.enqueue(note);
      assert.equal(manager.getSnapshot().savesToDevice, false);
      assert.equal(manager.getSnapshot().items.length, 1);
    } finally {
      if (original) Object.defineProperty(globalThis, 'indexedDB', original);
      else Reflect.deleteProperty(globalThis, 'indexedDB');
    }
  });

  it('does not claim an item was saved when the write fails', async () => {
    const store = { ...createMemoryQueueStore(), put: async () => { throw new Error('QuotaExceededError'); } };
    const manager = createOfflineQueueManager({ store, handlers: makeHandlers(), isOnline: () => false });
    await assert.rejects(manager.enqueue(note), /couldn't save it/);
    assert.equal(manager.getSnapshot().items.length, 0);
  });

  it('drops items another tab already sent', async () => {
    const store = createMemoryQueueStore();
    const manager = createOfflineQueueManager({ store, handlers: makeHandlers(), isOnline: () => true });
    await manager.enqueue(note);
    await store.delete(note.submissionKey);
    await manager.syncAll();
    assert.equal(manager.getSnapshot().items.length, 0);
  });
});

describe('sending from more than one tab', () => {
  const entry = (submissionKey: string) => ({ kind: 'complaint_note' as const, submissionKey, complaintId: 'c1', payload: { complaintId: 'c1', note: 'Test', noteDate: '2026-12-23' } });
  const sharedLock = () => {
    let held = false;
    return async <T,>(run: () => Promise<T>): Promise<T | null> => {
      if (held) return null;
      held = true;
      try { return await run(); } finally { held = false; }
    };
  };

  it('sends a note once when a second tab opens in the middle of sending it', async () => {
    const store = createMemoryQueueStore();
    const lock = sharedLock();
    let finish = () => {};
    let sent = 0;
    const handlers = makeHandlers({ submitNote: () => { sent += 1; return new Promise(resolve => { finish = () => resolve({}); }); } });
    const first = createOfflineQueueManager({ store, handlers, isOnline: () => true, lock });
    await first.enqueue(entry('n1'));
    const sending = first.syncAll();
    while (!sent) await new Promise(resolve => setTimeout(resolve, 0));
    const second = createOfflineQueueManager({ store, handlers, isOnline: () => true, lock });
    await second.load();
    assert.equal((await second.syncAll()).outcomes.length, 0);
    finish();
    assert.equal((await sending).syncedCount, 1);
    assert.equal(sent, 1);
  });

  it('picks up an item another tab left as syncing', async () => {
    const store = createMemoryQueueStore();
    const manager = createOfflineQueueManager({ store, handlers: makeHandlers(), isOnline: () => true });
    const item = await manager.enqueue(entry('n1'));
    await store.put({ ...item, status: 'syncing' });
    assert.equal((await manager.syncAll()).syncedCount, 1);
  });

  it('still sends when the browser refuses the lock, and runs a failing sync only once', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'locks');
    const useLocks = (request: unknown) => Object.defineProperty(navigator, 'locks', { configurable: true, value: { request } });
    try {
      useLocks(async () => { throw new DOMException('blocked', 'SecurityError'); });
      const manager = createOfflineQueueManager({ store: createMemoryQueueStore(), handlers: makeHandlers(), isOnline: () => true });
      await manager.enqueue(entry('n1'));
      assert.equal((await manager.syncAll()).syncedCount, 1);

      useLocks((_name: string, _options: unknown, run: (lock: object) => unknown) => run({}));
      const store = createMemoryQueueStore();
      let reads = 0;
      const broken = createOfflineQueueManager({ store: { ...store, getAll: async () => { reads += 1; if (reads > 1) throw new Error('storage'); return []; } }, handlers: makeHandlers(), isOnline: () => true });
      await assert.rejects(broken.syncAll(), /storage/);
      assert.equal(reads, 2);
    } finally {
      if (original) Object.defineProperty(navigator, 'locks', original);
      else Reflect.deleteProperty(navigator, 'locks');
    }
  });

  it('waits for a slow photo or save instead of sending it again', async () => {
    let uploads = 0;
    let submits = 0;
    let finishUpload = () => {};
    let finishSave = () => {};
    const manager = createOfflineQueueManager({
      store: createMemoryQueueStore(), isOnline: () => true, sendTimeoutMs: 5,
      handlers: makeHandlers({
        uploadPhoto: (_blob, filename) => { uploads += 1; return new Promise(resolve => { finishUpload = () => resolve({ url: 'u', filename }); }); },
        submitActivityArea: () => { submits += 1; return new Promise(resolve => { finishSave = () => resolve({}); }); },
      }),
    });
    const payload = { location: '1 Test St', signsObserved: [], photos: [] } as unknown as OfflineActivityAreaPayload;
    await manager.enqueue({ kind: 'activity_area', submissionKey: 'a1', complaintId: '', payload, files: [createQueuedPhotoFile(new Blob(['x']), 'a.jpg')] });
    await manager.syncAll();
    await manager.syncAll();
    assert.equal(uploads, 1);
    finishUpload();
    await manager.syncAll();
    await manager.syncAll();
    assert.deepEqual([uploads, submits], [1, 1]);
    finishSave();
    assert.equal((await manager.syncAll()).syncedCount, 1);
    assert.deepEqual([uploads, submits], [1, 1]);
  });

  it('says when another tab is already sending', async () => {
    const manager = createOfflineQueueManager({ store: createMemoryQueueStore(), handlers: makeHandlers(), isOnline: () => true, lock: async () => null });
    await manager.enqueue(entry('n1'));
    assert.equal((await manager.syncAll()).busyInAnotherTab, true);
  });

  it('gets past an item that keeps failing, and one that never answers', async () => {
    const sent: string[] = [];
    const manager = createOfflineQueueManager({
      store: createMemoryQueueStore(), isOnline: () => true, sendTimeoutMs: 5,
      handlers: makeHandlers({ submitNote: input => { if (input.submissionKey === 'stuck') return new Promise(() => {}); sent.push(input.submissionKey); return Promise.resolve({}); } }),
    });
    await manager.enqueue(entry('stuck'));
    await manager.enqueue(entry('fine'));
    assert.equal((await manager.syncAll()).deferredCount, 1);
    await manager.syncAll();
    assert.deepEqual(sent, ['fine']);
    assert.deepEqual(manager.getSnapshot().items.map(item => [item.submissionKey, item.status]), [['stuck', 'queued']]);
  });

  it('keeps each photo’s EXIF attached to its uploaded URL during offline sync', async () => {
    const submitted: Array<OfflineActivityAreaPayload & { submissionKey: string }> = [];
    const photo = createQueuedPhotoFile(new Blob(['image']), 'rat.jpg');
    photo.exif = { Make: 'Example', Model: 'Field camera', GPSLatitude: [37, 46, 12] };
    const manager = createOfflineQueueManager({
      store: createMemoryQueueStore(), isOnline: () => true,
      handlers: makeHandlers({ submitActivityArea: async input => { submitted.push(input); return {}; } }),
    });
    await manager.enqueue({
      kind: 'activity_area', submissionKey: 'exif-photo-1', complaintId: '', files: [photo],
      payload: { location: '1 Test St', signsObserved: [], photos: [] } as unknown as OfflineActivityAreaPayload,
    });
    await manager.syncAll();
    assert.deepEqual(submitted[0]?.photoExif, [{ photoUrl: 'https://uploads.example.test/rat.jpg', filename: 'rat.jpg', metadata: photo.exif }]);
  });
});

describe('activityAreaRequest', () => {
  // Required<> makes typecheck fail here when a field is added to the payload without a value to test.
  const payload: Required<OfflineActivityAreaPayload> = {
    complaintId: 'complaint-1', groupKey: 'group-0001', loggedAt: '2026-12-22T18:00:00.000Z', noActivityObserved: false,
    mosquitoReportType: 'Field visit', mosquitoObservedAt: '2026-12-22T18:00:00.000Z', mosquitoStandingWater: 'Yes',
    pestsObserved: ['Rats'], standingWaterSource: 'Bucket', mosquitoLifeStage: ['Larvae'], mosquitoLevel: 'High', pesticideProduct: 'XR', pesticideAmount: 1.5,
    pesticideUnit: 'oz', pesticides: [{ product: 'CocoBear Oil', registration: '8329-93-AA', amount: 2, unit: 'fl oz' }], pesticideAppliedAt: '2026-12-21T17:00:00.000Z', cockroachLocation: 'Catch basin', otherPest: 'Mice', cockroachesInCatchBasin: true, mosquitoLarvaeInCatchBasin: true,
    foodAndGarbageSources: 'Open toters', harborageSitesObserved: 'Ivy', treeWellsWithActivity: 2, catchBasinsWithActivity: 1,
    location: '100 Test St', crossStreet: 'Example Ave', zipCode: '94103', locationType: 'Street / Sidewalk',
    latitude: 37.77, longitude: -122.41, dateObserved: '2026-12-22', activityObservedAt: '2026-12-22T18:00:00.000Z', signsObserved: ['Burrows'], signLevels: { Burrows: 'High' },
    activityLevel: 'High', details: 'Two burrows', photos: [{ url: 'https://uploads.example.test/a.jpg', filename: 'a.jpg' }], photoExif: [{ photoUrl: 'https://uploads.example.test/a.jpg', filename: 'a.jpg', metadata: { Make: 'Example' } }],
    treatmentPoint: 'Burrow', exactSpot: 'NW corner', photoSkipped: true, locationRecordId: 'location-1',
    newLocation: { key: 'pin-00001', kind: 'Street spot', address: '100 Test St', latitude: 37.77, longitude: -122.41 },
  };

  it('sends every field the technician filled in', () => {
    const input = { ...payload, submissionKey: 'submission-1' };
    assert.deepEqual(activityAreaRequest(input), input);
  });

  it('leaves out an empty complaint ID', () => {
    assert.equal(activityAreaRequest({ ...payload, complaintId: '', submissionKey: 'submission-1' }).complaintId, undefined);
  });
});

describe('Server idempotency helpers', () => {
  it('validates submissionKey bounds cleanly', () => {
    assert.equal(submissionKeySchema.safeParse('short').success, false);
    assert.equal(submissionKeySchema.safeParse('a'.repeat(121)).success, false);
    assert.equal(submissionKeySchema.safeParse('550e8400-e29b-41d4-a716-446655440000').success, true);
  });

  it('returns existing record without calling createNew when submissionKey already exists', async () => {
    let createCalls = 0;
    const savedByKey = new Map<string, { id: string; note: string }>();

    const first = await runIdempotentSubmission({
      submissionKey: 'sub-key-12345678',
      findExisting: async key => savedByKey.get(key) ?? null,
      createNew: async () => {
        createCalls += 1;
        const created = { id: 'note-1', note: 'Checked burrows' };
        savedByKey.set('sub-key-12345678', created);
        return created;
      },
    });
    assert.equal(first.deduplicated, false);
    assert.equal(first.result.id, 'note-1');
    assert.equal(createCalls, 1);

    const retry = await runIdempotentSubmission({
      submissionKey: 'sub-key-12345678',
      findExisting: async key => savedByKey.get(key) ?? null,
      createNew: async () => {
        createCalls += 1;
        return { id: 'note-2', note: 'Should never be created' };
      },
    });
    assert.equal(retry.deduplicated, true);
    assert.equal(retry.result.id, 'note-1');
    assert.equal(createCalls, 1);
  });

  it('computes deduplicated inspection outcomes without re-sending Pestec email', () => {
    const alreadySent = existingInspectionOutcome({
      id: 'req-1',
      activityArea: ['area-1'],
      status: 'Sent to Pestec',
      demoSentAt: undefined,
      pestsObserved: ['Rats'],
      observedRodentActivity: ['Burrows'],
    });
    assert.deepEqual(alreadySent, {
      requestId: 'req-1',
      activityAreaId: 'area-1',
      sent: false,
      deliveryReason: 'already_sent',
      deduplicated: true,
    });

    const noActivity = existingInspectionOutcome(
      {
        id: 'req-2',
        activityArea: [],
        status: 'Not sent',
        demoSentAt: undefined,
        pestsObserved: [],
        observedRodentActivity: [],
      },
      'area-fallback',
    );
    assert.deepEqual(noActivity, {
      requestId: 'req-2',
      activityAreaId: 'area-fallback',
      sent: false,
      deliveryReason: 'no_activity',
      deduplicated: true,
    });
  });
});

describe('an expired sign-in', () => {
  const note = { kind: 'complaint_note' as const, submissionKey: 'n1', complaintId: 'c1', payload: { complaintId: 'c1', note: 'Test', noteDate: '2026-12-23' } };
  const activity = { kind: 'activity_area' as const, submissionKey: 'a1', complaintId: '', payload: { location: '1 Test St', signsObserved: [], photos: [] } as unknown as OfflineActivityAreaPayload, files: [createQueuedPhotoFile(new Blob(['x']), 'a.jpg')] };

  it('keeps an entry with a photo waiting, uploads nothing, and sends it once after signing in', async () => {
    let signedIn = false;
    let uploads = 0;
    let submits = 0;
    const manager = createOfflineQueueManager({
      store: createMemoryQueueStore(), isOnline: () => true, isSignedIn: async () => signedIn,
      handlers: makeHandlers({
        uploadPhoto: async (_blob, filename) => { uploads += 1; return { url: 'u', filename }; },
        submitActivityArea: async () => { submits += 1; return {}; },
      }),
    });
    await manager.enqueue(activity);
    await manager.syncAll();
    assert.deepEqual([uploads, submits, manager.getSnapshot().items[0].status, manager.getSnapshot().needsSignIn], [0, 0, 'queued', true]);
    signedIn = true;
    assert.equal((await manager.syncAll()).syncedCount, 1);
    assert.deepEqual([uploads, submits, manager.getSnapshot().needsSignIn], [1, 1, false]);
  });

  it('keeps an entry waiting when the sign-in lapses in the middle of sending', async () => {
    const manager = createOfflineQueueManager({ store: createMemoryQueueStore(), isOnline: () => true, handlers: makeHandlers({ submitNote: async () => { throw redirect({ href: '/auth/login' }); } }) });
    await manager.enqueue(note);
    await manager.syncAll();
    assert.equal(manager.getSnapshot().items[0].status, 'queued');
  });
});

describe('sending straight from the form', () => {
  const entry = { kind: 'activity_area' as const, submissionKey: 'a1', complaintId: '', payload: { location: '1 Test St', signsObserved: [], photos: [] } as unknown as OfflineActivityAreaPayload, files: [createQueuedPhotoFile(new Blob(['x']), 'a.jpg')] };
  const setUp = () => {
    const clock = { now: Date.parse('2026-12-23T12:00:00Z') };
    const calls: string[] = [];
    const manager = createOfflineQueueManager({
      store: createMemoryQueueStore(), isOnline: () => true, sendTimeoutMs: 20, now: () => new Date(clock.now).toISOString(),
      handlers: makeHandlers({
        uploadPhoto: async (_blob, filename) => { calls.push('upload'); return { url: 'u', filename }; },
        submitActivityArea: async input => { calls.push(`submit with ${input.photos.length} photo`); return {}; },
      }),
    });
    return { calls, manager, clock };
  };

  it('never sends an entry again while the form is still sending it', async () => {
    const { calls, manager } = setUp();
    let finish = () => {};
    await assert.rejects(manager.sendNow('a1', () => new Promise<void>(resolve => { finish = resolve; }), 5));
    await manager.enqueue(entry);
    await manager.syncAll();
    assert.deepEqual([calls, manager.getSnapshot().items[0].status], [[], 'queued']);
    finish();
    assert.equal((await manager.syncAll()).syncedCount, 1);
    assert.deepEqual([calls, manager.getSnapshot().items.length], [[], 0]);
  });

  it('sends it again when the form\'s request is never answered', async () => {
    const { calls, manager, clock } = setUp();
    await assert.rejects(manager.sendNow('a1', () => new Promise<void>(() => {}), 5));
    await manager.enqueue(entry);
    clock.now += 4 * 60_000;
    await manager.syncAll();
    assert.deepEqual(calls, []);
    clock.now += 2 * 60_000;
    assert.equal((await manager.syncAll()).syncedCount, 1);
    assert.deepEqual(calls, ['upload', 'submit with 1 photo']);
  });

  it('sends it with its photo when the form\'s own try fails later', async () => {
    const { calls, manager } = setUp();
    let fail = (_error: Error) => {};
    await assert.rejects(manager.sendNow('a1', () => new Promise<void>((_, reject) => { fail = reject; }), 5));
    await manager.enqueue(entry);
    const first = manager.syncAll();
    fail(new TypeError('Failed to fetch'));
    await first;
    await manager.syncAll();
    assert.deepEqual([calls, manager.getSnapshot().items.length], [['upload', 'submit with 1 photo'], 0]);
  });
});

describe('when the server fails', () => {
  const entry = (submissionKey: string) => ({ kind: 'complaint_note' as const, submissionKey, complaintId: 'c1', payload: { complaintId: 'c1', note: 'Test', noteDate: '2026-12-23' } });
  const failure = (code: string) => Object.assign(new Error('The database is busy'), { code });
  const managerFailing = (fail: (key: string) => unknown, sent: string[] = []) => createOfflineQueueManager({
    store: createMemoryQueueStore(), isOnline: () => true,
    handlers: makeHandlers({ submitNote: async input => { const error = fail(input.submissionKey); if (error) throw error; sent.push(input.submissionKey); } }),
  });

  it('tells a server failure from a refusal', () => {
    for (const error of [failure('INTERNAL_ERROR'), failure('RATE_LIMITED'), Object.assign(new Error('x'), { status: 500 }), new Error('Upload failed (503)'), new Error('Upload failed')]) assert.equal(isServerError(error), true);
    for (const error of [failure('BAD_REQUEST'), failure('CONFLICT'), Object.assign(new Error('x'), { status: 404 }), new Error('Upload failed (403)'), new Error('Archived')]) assert.equal(isServerError(error), false);
  });

  it('keeps the item in the automatic list, sends the others, and sends it once the server is back', async () => {
    let down = true;
    const sent: string[] = [];
    const manager = managerFailing(key => (down && key === 'a' ? failure('INTERNAL_ERROR') : null), sent);
    await manager.enqueue(entry('a'));
    await manager.enqueue(entry('b'));
    const first = await manager.syncAll();
    assert.deepEqual([first.failedCount, first.deferredCount, sent], [0, 1, ['b']]);
    down = false;
    assert.equal((await manager.syncAll({ includeFailed: false })).syncedCount, 1);
    assert.deepEqual([sent, manager.getSnapshot().items], [['b', 'a'], []]);
  });

  it('asks for a tap after several server errors, so a lasting fault is seen', async () => {
    const manager = managerFailing(() => failure('INTERNAL_ERROR'));
    await manager.enqueue(entry('a'));
    for (let tries = 1; tries < MAX_SERVER_ERROR_TRIES; tries += 1) assert.equal((await manager.syncAll()).failedCount, 0);
    assert.equal((await manager.syncAll()).failedCount, 1);
    assert.deepEqual(manager.getSnapshot().items.map(item => [item.status, item.lastError]), [['failed', 'The database is busy']]);
  });

  it('stops for now when the server says there are too many requests', async () => {
    const tried: string[] = [];
    const manager = managerFailing(key => { tried.push(key); return failure('RATE_LIMITED'); });
    await manager.enqueue(entry('a'));
    await manager.enqueue(entry('b'));
    assert.equal((await manager.syncAll()).deferredCount, 1);
    assert.equal(tried.length, 1);
  });
});

describe('saving a note from its form', () => {
  const note = { submissionKey: 'note-key-9', complaintId: 'c1', payload: { complaintId: 'c1', note: 'Test', noteDate: '2026-12-23' } };
  const setup = (submitNote: OfflineSyncHandlers['submitNote'], isOnline = true) => {
    const store = createMemoryQueueStore();
    return { store, manager: createOfflineQueueManager({ store, isOnline: () => isOnline, handlers: makeHandlers({ submitNote }) }) };
  };

  it('keeps the note on the phone before sending it, and lets go once it is saved', async () => {
    let heldWhileSending = 0;
    const { store, manager } = setup(async () => { heldWhileSending = (await store.getAll()).length; });
    assert.equal(await manager.saveNote(note, 50), 'sent');
    assert.equal(heldWhileSending, 1);
    assert.equal((await store.getAll()).length, 0);
  });

  it('leaves it waiting with no signal, no answer or a failing server', async () => {
    const failures = [
      setup(async () => {}, false),
      setup(() => new Promise(() => {})),
      setup(async () => { throw new TypeError('Failed to fetch'); }),
      setup(async () => { throw Object.assign(new Error('Down'), { status: 500 }); }),
    ];
    for (const { store, manager } of failures) {
      assert.equal(await manager.saveNote(note, 10), 'waiting');
      assert.equal((await store.getAll()).length, 1);
    }
  });

  it('is sent once when the queue syncs while the form is still sending it', async () => {
    let sent = 0;
    const { manager } = setup(async () => { sent += 1; await new Promise(done => setTimeout(done, 10)); });
    const saving = manager.saveNote(note, 1000);
    await new Promise(done => setTimeout(done, 2));
    await Promise.all([saving, manager.syncAll()]);
    assert.equal(sent, 1);
    assert.equal(manager.getSnapshot().items.length, 0);
  });

  it('gives the note back to the form when the server refuses it', async () => {
    const { store, manager } = setup(async () => { throw Object.assign(new Error('Restore this complaint before adding notes.'), { code: 'BAD_REQUEST' }); });
    await assert.rejects(manager.saveNote(note, 50), /Restore this complaint/);
    assert.equal((await store.getAll()).length, 0);
  });

  it('still sends when the phone will not store it', async () => {
    let sent = 0;
    const store = { ...createMemoryQueueStore(), put: async () => { throw new Error('QuotaExceededError'); } };
    const manager = createOfflineQueueManager({ store, isOnline: () => true, handlers: makeHandlers({ submitNote: async () => { sent += 1; } }) });
    assert.equal(await manager.saveNote(note, 50), 'sent');
    assert.equal(sent, 1);
  });
});

it('says when a pin synced but its mosquito email did not go out', async () => {
  const manager = createOfflineQueueManager({ store: createMemoryQueueStore(), isOnline: () => true, handlers: makeHandlers({ submitActivityArea: async () => ({ alertFailed: true }) }) });
  await manager.enqueue({ kind: 'activity_area', submissionKey: 'pin-key-1', complaintId: '', payload: { location: '1 Test St', signsObserved: [], photos: [] } as unknown as OfflineActivityAreaPayload });
  assert.equal((await manager.syncAll()).alertFailedCount, 1);
});
