import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { deleteDraftPhotos, loadDraftPhotos, saveDraftPhoto, sortDraftPhotos, stalePhotoIds, type DraftPhoto } from './draft-photos';
import { createQueuedPhotoFile } from './offline-queue';

const photo = (name: string, pinId: string, addedAt: number, draftKey = 'activity-draft:a'): DraftPhoto => {
  const file = createQueuedPhotoFile(new Blob([name]), `${name}.jpg`);
  return { id: file.id, draftKey, pinId, addedAt, file };
};

describe('sortDraftPhotos', () => {
  it('puts each photo back on its pin, in the order it was added', () => {
    const second = photo('second', 'pin-1', 2);
    const first = photo('first', 'pin-1', 1);
    const other = photo('other', 'pin-2', 3);
    const { files, orphanIds } = sortDraftPhotos([second, other, first], 'activity-draft:a', ['pin-1', 'pin-2']);
    assert.deepEqual(files, { 'pin-1': [first.file, second.file], 'pin-2': [other.file] });
    assert.deepEqual(orphanIds, []);
  });

  it('marks photos whose pin was sent or removed for deletion', () => {
    const gone = photo('gone', 'pin-9', 1);
    assert.deepEqual(sortDraftPhotos([gone], 'activity-draft:a', ['pin-1']), { files: {}, orphanIds: [gone.id] });
  });

  it('leaves photos from another complaint’s draft alone', () => {
    const elsewhere = photo('elsewhere', 'pin-9', 1, 'activity-draft:b');
    assert.deepEqual(sortDraftPhotos([elsewhere], 'activity-draft:a', []), { files: {}, orphanIds: [] });
  });
});

describe('stalePhotoIds', () => {
  const now = 10 * 24 * 60 * 60 * 1000;
  const lost = photo('lost', 'pin-1', 1, 'activity-draft:gone');
  it('picks old photos whose whole draft is gone', () => {
    const recent = photo('recent', 'pin-1', now - 1000, 'activity-draft:gone');
    const waiting = photo('waiting', 'pin-1', 1, 'activity-draft:kept');
    const own = photo('own', 'pin-1', 1);
    assert.deepEqual(stalePhotoIds([lost, recent, waiting, own], 'activity-draft:a', key => key === 'activity-draft:kept', now), [lost.id]);
  });
  it('picks none when the phone can’t say which drafts are left', () => {
    assert.deepEqual(stalePhotoIds([lost], 'activity-draft:a', () => { throw new Error('blocked'); }, now), []);
  });
});

/** Just enough IndexedDB for one store of records. `drop` closes the connection as a phone does in the background. */
function fakeIndexedDb() {
  const rows = new Map<string, DraftPhoto>();
  let current: { onclose?: () => void; closed: boolean } | undefined;
  let opens = 0;
  const open = () => {
    opens += 1;
    const db = {
      closed: false, onclose: undefined as (() => void) | undefined,
      transaction() {
        if (db.closed) throw Object.assign(new Error('The database connection is closing.'), { name: 'InvalidStateError' });
        const tx = { oncomplete: () => {}, objectStore: () => ({
          getAll: () => ({ result: [...rows.values()] }),
          put: (row: DraftPhoto) => { rows.set(row.id, row); return { result: row.id }; },
          delete: (id: string) => { rows.delete(id); },
        }) };
        queueMicrotask(() => tx.oncomplete());
        return tx;
      },
    };
    current = db;
    const request = { result: db, onsuccess: () => {} };
    queueMicrotask(() => request.onsuccess());
    return request;
  };
  return { value: { open }, rows, opens: () => opens, drop: (tell: boolean) => { if (!current) return; current.closed = true; if (tell) current.onclose?.(); } };
}

describe('photo storage the phone closed', () => {
  it('opens again on the next use, whether or not the phone said so', async () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
    const fake = fakeIndexedDb();
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: fake.value });
    try {
      const file = createQueuedPhotoFile(new Blob(['one']), 'one.jpg');
      await saveDraftPhoto('activity-draft:a', 'pin-1', file);
      fake.drop(true);
      assert.deepEqual(await loadDraftPhotos('activity-draft:a', ['pin-1']), { 'pin-1': [file] });
      fake.drop(false);
      await deleteDraftPhotos([file.id]);
      assert.equal(fake.rows.size, 0);
      assert.equal(fake.opens(), 3);
    } finally {
      if (original) Object.defineProperty(globalThis, 'indexedDB', original);
      else Reflect.deleteProperty(globalThis, 'indexedDB');
    }
  });
});
