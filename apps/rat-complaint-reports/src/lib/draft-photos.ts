import type { QueuedPhotoFile } from './offline-queue';

/** A photo waiting for signal, kept on the phone until its pin is sent. The pins themselves are in localStorage. */
export type DraftPhoto = { id: string; draftKey: string; pinId: string; addedAt: number; file: QueuedPhotoFile };

const DB_NAME = 'sf-rat-activity-draft-photos-v1';
const STORE_NAME = 'photos';

/** Puts one draft's photos back on their pins. Orphans belong to pins that were sent or removed. */
export function sortDraftPhotos(photos: readonly DraftPhoto[], draftKey: string, pinIds: readonly string[]): { files: Record<string, QueuedPhotoFile[]>; orphanIds: string[] } {
  const files: Record<string, QueuedPhotoFile[]> = {};
  const orphanIds: string[] = [];
  for (const photo of photos.filter(item => item.draftKey === draftKey).sort((a, b) => a.addedAt - b.addedAt)) {
    if (pinIds.includes(photo.pinId)) (files[photo.pinId] ??= []).push(photo.file);
    else orphanIds.push(photo.id);
  }
  return { files, orphanIds };
}

const STALE_AFTER_MS = 24 * 60 * 60 * 1000;

/**
 * Photos left behind by a draft that is gone from this phone, so no page would ever clear them. `hasDraft` says whether a
 * draft is still there. When it can't, nothing is picked: a photo someone still needs matters more than the space.
 */
export function stalePhotoIds(photos: readonly DraftPhoto[], draftKey: string, hasDraft: (key: string) => boolean, now: number): string[] {
  try {
    return photos.filter(photo => photo.draftKey !== draftKey && now - photo.addedAt > STALE_AFTER_MS && !hasDraft(photo.draftKey)).map(photo => photo.id);
  } catch {
    return [];
  }
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME, { keyPath: 'id' });
    request.onsuccess = () => {
      // Phones can close storage while the app is in the background. Open it again on the next use.
      request.result.onclose = () => { dbPromise = null; };
      resolve(request.result);
    };
    request.onerror = () => reject(request.error ?? new Error('Could not open photo storage.'));
  }).catch(error => {
    dbPromise = null;
    throw error;
  });
  return dbPromise;
}

/** Resolves once the change is on disk, so a full phone is reported and not missed. */
async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await openDb();
  let tx: IDBTransaction;
  try {
    tx = db.transaction(STORE_NAME, mode);
  } catch {
    // It was closed without a word.
    dbPromise = null;
    tx = (await openDb()).transaction(STORE_NAME, mode);
  }
  return new Promise((resolve, reject) => {
    const request = work(tx.objectStore(STORE_NAME));
    tx.oncomplete = () => resolve(request?.result);
    tx.onabort = tx.onerror = () => reject(tx.error ?? new Error('Photo storage failed.'));
  });
}

export async function saveDraftPhoto(draftKey: string, pinId: string, file: QueuedPhotoFile): Promise<void> {
  await run('readwrite', store => store.put({ id: file.id, draftKey, pinId, addedAt: Date.now(), file } satisfies DraftPhoto));
}

export async function deleteDraftPhotos(ids: readonly string[]): Promise<void> {
  if (ids.length) await run('readwrite', store => ids.forEach(id => store.delete(id)));
}

/** Loads the photos for a restored draft and clears out any whose pin, or whole draft, is gone. */
export async function loadDraftPhotos(draftKey: string, pinIds: readonly string[], hasDraft: (key: string) => boolean = () => true): Promise<Record<string, QueuedPhotoFile[]>> {
  const photos = await run<DraftPhoto[]>('readonly', store => store.getAll()) ?? [];
  const { files, orphanIds } = sortDraftPhotos(photos, draftKey, pinIds);
  await deleteDraftPhotos([...orphanIds, ...stalePhotoIds(photos, draftKey, hasDraft, Date.now())]);
  return files;
}
