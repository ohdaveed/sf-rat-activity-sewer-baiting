import { isRedirect } from '@tanstack/react-router';
import type { TreatmentPoint } from './locations';
import type { LifeStage, PesticideUnit, ReportType, StandingWater } from './pest-details';
import type { PesticideRecord } from './pesticide';
import type { PhotoExif, PhotoExifRecord } from './photo-exif';
import type { NewPlace } from './pin-place';
export type OfflineEntryKind = 'complaint_note' | 'activity_area' | 'baiting_request';
export type OfflineQueueStatus = 'queued' | 'syncing' | 'failed';

export type UploadedPhotoRef = {
  url: string;
  filename: string;
};

export type QueuedPhotoFile = {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  blob: Blob;
  /** Parsed locally before the photo is uploaded; the URL is attached after upload. */
  exif?: PhotoExif;
};

export type PestOption = 'Rats' | 'Mice' | 'Cockroaches' | 'Mosquitoes' | 'Other pest';
export type SignOption = 'Droppings' | 'Rub Marks' | 'Gnawing' | 'Damaged Toters' | 'Live Rodent' | 'Burrows' | 'Other';
export type ActivityLevelOption = 'Low' | 'Moderate' | 'High';
export type AreaLocationTypeOption = 'Residential' | 'Business' | 'Park' | 'Street / Sidewalk' | 'Other';

export type OfflineNotePayload = {
  complaintId: string;
  note: string;
  noteDate: string;
};

export type OfflineActivityAreaPayload = {
  /** Left out when the activity isn't about a complaint. */
  complaintId?: string;
  groupKey?: string;
  loggedAt?: string;
  noActivityObserved?: boolean;
  pestsObserved?: PestOption[];
  mosquitoReportType?: ReportType;
  mosquitoObservedAt?: string;
  mosquitoStandingWater?: StandingWater;
  standingWaterSource?: string;
  mosquitoLifeStage?: LifeStage[];
  mosquitoLevel?: ActivityLevelOption;
  pesticideProduct?: string;
  pesticideAmount?: number;
  pesticideUnit?: PesticideUnit;
  /** One for each product. The three fields above are from phones with the older form. */
  pesticides?: PesticideRecord[];
  pesticideAppliedAt?: string;
  cockroachLocation?: string;
  otherPest?: string;
  cockroachesInCatchBasin?: boolean;
  mosquitoLarvaeInCatchBasin?: boolean;
  foodAndGarbageSources?: string;
  harborageSitesObserved?: string;
  treeWellsWithActivity?: number | null;
  catchBasinsWithActivity?: number | null;
  location: string;
  crossStreet?: string;
  zipCode?: string;
  locationType?: AreaLocationTypeOption | null;
  latitude?: number;
  longitude?: number;
  dateObserved?: string;
  /** EXIF capture time for non-pesticide activity, when available. */
  activityObservedAt?: string;
  signsObserved: SignOption[];
  signLevels?: Record<string, ActivityLevelOption>;
  activityLevel?: ActivityLevelOption | null;
  details?: string;
  photos: UploadedPhotoRef[];
  photoExif?: PhotoExifRecord[];
  treatmentPoint?: TreatmentPoint;
  exactSpot?: string;
  photoSkipped?: boolean;
  /** An existing location, or one to make when this syncs. Neither means a supervisor files it. */
  locationRecordId?: string;
  newLocation?: NewPlace;
};

export type OfflineBaitingRequestPayload = {
  complaintId: string;
  dateObserved: string;
  location: string;
  crossStreet?: string;
  zipCode?: string;
  latitude?: number;
  longitude?: number;
  noActivityObserved: boolean;
  pestsObserved: Array<Exclude<PestOption, 'Mosquitoes'>>;
  signsObserved: SignOption[];
  signLevels?: Record<string, ActivityLevelOption>;
  otherActivity?: string;
  activityLevel?: ActivityLevelOption | null;
  treeWellsWithActivity?: number | null;
  catchBasinsWithActivity?: number | null;
  foodAndGarbageSources?: string;
  harborageSitesObserved?: string;
  additionalInformation?: string;
  photosOrMaps: UploadedPhotoRef[];
  sendToPestec: boolean;
};

type OfflineQueueItemBase = {
  id: string;
  submissionKey: string;
  complaintId: string;
  complaintNumber?: string;
  summary: string;
  location?: string;
  latitude?: number;
  longitude?: number;
  files: QueuedPhotoFile[];
  /** Uploaded attachment refs keyed by QueuedPhotoFile.id so retries skip already-uploaded blobs. */
  uploadedByFileId: Record<string, UploadedPhotoRef>;
  createdAt: string;
  updatedAt: string;
  status: OfflineQueueStatus;
  lastError: string | null;
  attemptCount: number;
  /** Tries the server itself failed. Absent on items saved before this was counted. */
  serverErrorCount?: number;
};

export type OfflineNoteQueueItem = OfflineQueueItemBase & {
  kind: 'complaint_note';
  payload: OfflineNotePayload;
};

export type OfflineActivityAreaQueueItem = OfflineQueueItemBase & {
  kind: 'activity_area';
  payload: OfflineActivityAreaPayload;
};

export type OfflineBaitingRequestQueueItem = OfflineQueueItemBase & {
  kind: 'baiting_request';
  payload: OfflineBaitingRequestPayload;
};

export type OfflineQueueItem =
  | OfflineNoteQueueItem
  | OfflineActivityAreaQueueItem
  | OfflineBaitingRequestQueueItem;

export type EnqueueItemInput =
  | {
      kind: 'complaint_note';
      submissionKey?: string;
      complaintId: string;
      complaintNumber?: string;
      location?: string;
      payload: OfflineNotePayload;
    }
  | {
      kind: 'activity_area';
      submissionKey?: string;
      complaintId: string;
      complaintNumber?: string;
      files?: QueuedPhotoFile[];
      payload: OfflineActivityAreaPayload;
    }
  | {
      kind: 'baiting_request';
      submissionKey?: string;
      complaintId: string;
      complaintNumber?: string;
      files?: QueuedPhotoFile[];
      payload: OfflineBaitingRequestPayload;
    };

export interface OfflineQueueStore {
  getAll(): Promise<OfflineQueueItem[]>;
  get(submissionKey: string): Promise<OfflineQueueItem | undefined>;
  put(item: OfflineQueueItem): Promise<void>;
  delete(submissionKey: string): Promise<void>;
  clear(): Promise<void>;
  /** False when items are only kept in memory. */
  savesToDevice(): Promise<boolean>;
}

export type SyncBaitingResult = {
  sent?: boolean;
  deliveryReason?: string;
};

export interface OfflineSyncHandlers {
  uploadPhoto: (blob: Blob, filename: string) => Promise<UploadedPhotoRef>;
  submitNote: (input: OfflineNotePayload & { submissionKey: string }) => Promise<unknown>;
  submitActivityArea: (input: OfflineActivityAreaPayload & { submissionKey: string }) => Promise<{ alertFailed?: boolean }>;
  submitBaitingRequest: (input: OfflineBaitingRequestPayload & { submissionKey: string }) => Promise<SyncBaitingResult | void>;
}

export type OfflineItemSyncOutcome = {
  submissionKey: string;
  kind: OfflineEntryKind;
  complaintId: string;
  /** `deferred_server` had signal, but the server failed. It is tried again without anyone tapping. */
  status: 'synced' | 'deferred_offline' | 'deferred_server' | 'failed';
  sentToPestec?: boolean;
  /** The pin is saved, but its mosquito alert email did not go out. */
  alertFailed?: boolean;
  /** The server asked for fewer requests, so the rest of the list waits too. */
  serverBusy?: boolean;
  error?: string;
};

export type OfflineSyncResult = {
  /** Nothing was tried, because another open tab is sending. */
  busyInAnotherTab?: boolean;
  outcomes: OfflineItemSyncOutcome[];
  syncedCount: number;
  failedCount: number;
  deferredCount: number;
  pestecSentCount: number;
  alertFailedCount: number;
  affectedComplaintIds: string[];
};

export type OfflineQueueCounts = {
  total: number;
  queued: number;
  syncing: number;
  failed: number;
};

export const OFFLINE_SAVED_TOAST = 'Saved offline. Will sync automatically when signal returns.';
/** The activity is saved, but nobody was emailed about the mosquitoes. */
export const ALERT_FAILED = 'The activity is saved, but the mosquito alert email did not go out. Open the report in the PUR Log to send it again, or tell your supervisor.';
/** Shown when the phone won't store anything, so waiting items are only in this tab. */
export const KEEP_TAB_OPEN = "Not saved on this phone. Keep this tab open until it's sent, or it will be lost.";
const DEFAULT_DB_NAME = 'sf-rat-activity-offline-v1';
const STORE_NAME = 'pending_queue';

export function generateSubmissionKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const random = Math.random().toString(36).slice(2, 12);
  return `offline-${Date.now()}-${random}`;
}

export function createQueuedPhotoFile(file: File | Blob, filename?: string): QueuedPhotoFile {
  const resolvedName = filename || (typeof File !== 'undefined' && file instanceof File && file.name ? file.name : 'attachment');
  return {
    id: generateSubmissionKey(),
    filename: resolvedName,
    mimeType: file.type || 'application/octet-stream',
    size: file.size,
    blob: file,
  };
}

function clipText(value: string, max = 90): string {
  const compact = value.replace(/\s+/g, ' ').trim();
  if (compact.length <= max) return compact;
  return `${compact.slice(0, max - 3).trimEnd()}...`;
}

/** Builds a concise, PII-free summary shown in the Pending Sync drawer. */
export function buildQueueSummary(input: EnqueueItemInput): string {
  if (input.kind === 'complaint_note') {
    return clipText(input.payload.note, 96) || 'Field note';
  }
  if (input.kind === 'activity_area') {
    const seen = [...input.payload.pestsObserved ?? [], ...input.payload.signsObserved].join(', ') || (input.payload.noActivityObserved ? 'No activity found' : 'Rodent activity');
    return clipText(`${input.payload.location || 'Field location'} (${seen})`, 110);
  }
  const location = input.payload.location || 'Inspection location';
  if (input.payload.noActivityObserved) {
    return clipText(`${location} (No activity observed)`, 110);
  }
  const observed = [...input.payload.pestsObserved, ...input.payload.signsObserved];
  const detail = observed.length ? observed.slice(0, 3).join(', ') : 'Activity observed';
  return clipText(`${location} (${detail})`, 110);
}

export function createOfflineQueueItem(input: EnqueueItemInput, now = new Date().toISOString()): OfflineQueueItem {
  const submissionKey = input.submissionKey?.trim() || generateSubmissionKey();
  const summary = buildQueueSummary(input);

  if (input.kind === 'complaint_note') {
    return {
      id: submissionKey,
      kind: 'complaint_note',
      submissionKey,
      complaintId: input.complaintId,
      complaintNumber: input.complaintNumber,
      summary,
      location: input.location,
      files: [],
      uploadedByFileId: {},
      payload: input.payload,
      createdAt: now,
      updatedAt: now,
      status: 'queued',
      lastError: null,
      attemptCount: 0,
    };
  }

  if (input.kind === 'activity_area') {
    return {
      id: submissionKey,
      kind: 'activity_area',
      submissionKey,
      complaintId: input.complaintId,
      complaintNumber: input.complaintNumber,
      summary,
      location: input.payload.location,
      latitude: input.payload.latitude,
      longitude: input.payload.longitude,
      files: input.files ? [...input.files] : [],
      uploadedByFileId: {},
      payload: input.payload,
      createdAt: now,
      updatedAt: now,
      status: 'queued',
      lastError: null,
      attemptCount: 0,
    };
  }

  return {
    id: submissionKey,
    kind: 'baiting_request',
    submissionKey,
    complaintId: input.complaintId,
    complaintNumber: input.complaintNumber,
    summary,
    location: input.payload.location,
    latitude: input.payload.latitude,
    longitude: input.payload.longitude,
    files: input.files ? [...input.files] : [],
    uploadedByFileId: {},
    payload: input.payload,
    createdAt: now,
    updatedAt: now,
    status: 'queued',
    lastError: null,
    attemptCount: 0,
  };
}

/** What a queued activity pin sends to the server. Passes everything on, so a new field can't be left behind. */
export function activityAreaRequest(input: OfflineActivityAreaPayload & { submissionKey: string }) {
  return { ...input, complaintId: input.complaintId || undefined };
}

export function sortQueueItems(items: readonly OfflineQueueItem[]): OfflineQueueItem[] {
  return [...items].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.submissionKey.localeCompare(b.submissionKey));
}

export function countQueueByStatus(items: readonly OfflineQueueItem[]): OfflineQueueCounts {
  let queued = 0;
  let syncing = 0;
  let failed = 0;
  for (const item of items) {
    if (item.status === 'syncing') syncing += 1;
    else if (item.status === 'failed') failed += 1;
    else queued += 1;
  }
  return { total: items.length, queued, syncing, failed };
}

const NON_OFFLINE_CODES = new Set([
  'BAD_REQUEST',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'UNPROCESSABLE_ENTITY',
  'VALIDATION_ERROR',
]);

const NETWORK_ERROR_PATTERNS = [
  /failed to fetch/i,
  /network\s*error/i,
  /network request failed/i,
  /load failed/i,
  /importing a module script failed/i,
  /fetch failed/i,
  /internet disconnected/i,
  /err_internet_disconnected/i,
  /err_network/i,
  /err_connection/i,
  /econnrefused/i,
  /econnreset/i,
  /enotfound/i,
  /etimedout/i,
  /socket hang up/i,
  /offline/i,
  /connection lost/i,
  /timed out/i,
  /timeout/i,
  /the internet connection appears to be offline/i,
  /networkerror when attempting to fetch resource/i,
];

function extractHttpStatus(error: unknown): number | null {
  if (!error || typeof error !== 'object') return null;
  const record = error as Record<string, unknown>;
  const candidates = [record.status, record.statusCode];
  if (record.response && typeof record.response === 'object') {
    candidates.push((record.response as Record<string, unknown>).status);
  }
  for (const value of candidates) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
  }
  return null;
}

function extractErrorCode(error: unknown): string {
  if (!error || typeof error !== 'object') return '';
  const record = error as Record<string, unknown>;
  return typeof record.code === 'string' ? record.code.trim().toUpperCase() : '';
}

/**
 * Classifies whether a thrown error represents lost connectivity or transient transport failure
 * (safe to queue offline), as opposed to a server-side validation, permission, or conflict rejection.
 */
export function isOfflineOrNetworkError(error: unknown, isOnline?: boolean): boolean {
  const code = extractErrorCode(error);
  if (code && NON_OFFLINE_CODES.has(code)) return false;

  const status = extractHttpStatus(error);
  if (status !== null) {
    if (status === 0 || status === 408 || status === 502 || status === 503 || status === 504) return true;
    if (status >= 400 && status < 500) return false;
  }

  const browserOffline = isOnline !== undefined
    ? !isOnline
    : typeof navigator !== 'undefined' && navigator.onLine === false;
  if (browserOffline) return true;

  if (!error) return false;

  const name = error instanceof Error ? error.name : '';
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';

  if (name === 'AbortError' || name === 'TimeoutError') return true;
  if (NETWORK_ERROR_PATTERNS.some(pattern => pattern.test(message))) return true;

  if (error instanceof Error && error.cause && error.cause !== error) {
    return isOfflineOrNetworkError(error.cause, true);
  }

  return false;
}

/**
 * What the server's answer to a plain request says about the sign-in. Zite answers a signed-out one with 401. A redirect
 * comes from something in between, such as a Wi-Fi network that wants its own sign-in, so the server never answered.
 */
export function signInAnswer(response: Pick<Response, 'status' | 'type'>): 'signed in' | 'signed out' | 'no answer' {
  if (response.status === 401) return 'signed out';
  return response.type === 'opaqueredirect' ? 'no answer' : 'signed in';
}

/** Tries after a server error before someone has to tap Try again. With sync-retry's waits, that is about nine minutes. */
export const MAX_SERVER_ERROR_TRIES = 6;

const isBusyServer = (error: unknown) => extractErrorCode(error) === 'RATE_LIMITED' || extractHttpStatus(error) === 429;

/** The server failed or was too busy, so the same request can work later. A refusal such as BAD_REQUEST never will. */
export function isServerError(error: unknown): boolean {
  if (isBusyServer(error)) return true;
  const status = extractHttpStatus(error);
  if (status !== null) return status >= 500;
  const code = extractErrorCode(error);
  if (code) return code === 'INTERNAL_ERROR';
  // Zite's photo uploads carry the status only in their message.
  return error instanceof Error && /^Upload failed(?: \((?:429|5\d\d)\))?$/.test(error.message.trim());
}

/** What the list says about an item that hasn't synced yet. */
export function waitingLabel(item: Pick<OfflineQueueItem, 'serverErrorCount'>): string {
  return item.serverErrorCount ? 'Will try again' : 'Waiting for signal';
}

/** In-memory queue store used by unit tests and as a safe fallback when IndexedDB is unavailable. */
export function createMemoryQueueStore(initialItems: OfflineQueueItem[] = []): OfflineQueueStore {
  const map = new Map<string, OfflineQueueItem>();
  for (const item of initialItems) {
    map.set(item.submissionKey, item);
  }

  return {
    async getAll() {
      return sortQueueItems(Array.from(map.values()));
    },
    async get(submissionKey) {
      return map.get(submissionKey);
    },
    async put(item) {
      map.set(item.submissionKey, item);
    },
    async delete(submissionKey) {
      map.delete(submissionKey);
    },
    async clear() {
      map.clear();
    },
    async savesToDevice() {
      return false;
    },
  };
}

function openIndexedDb(dbName: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'submissionKey' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open offline storage.'));
  });
}

function idbRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Offline storage request failed.'));
  });
}

/** A write can still be undone after its request succeeds, for example when the phone is full. */
function idbCommitted(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('Offline storage did not save.'));
  });
}

const NOT_STORED = "This phone couldn't save it, so it's still on this page. Keep the page open and try again when you have signal.";

/**
 * IndexedDB-backed queue store that preserves File/Blob photos across page reloads and app restarts.
 * Falls back to an in-memory store without IndexedDB (SSR, restricted storage). `savesToDevice` says which one is in use.
 */
export function createIndexedDbQueueStore(dbName = DEFAULT_DB_NAME): OfflineQueueStore {
  const fallback = createMemoryQueueStore();
  let dbPromise: Promise<IDBDatabase | null> | null = null;
  let opened = false;

  const getDb = (): Promise<IDBDatabase | null> => {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    if (!dbPromise) {
      dbPromise = openIndexedDb(dbName).then(db => {
        opened = true;
        // Phones can close storage while the app is in the background. Open it again on the next use.
        db.onclose = () => { dbPromise = null; };
        return db;
      }).catch(error => {
        // Items are already on the phone, so switching to memory now would hide them.
        if (opened) {
          dbPromise = null;
          throw error;
        }
        console.warn('IndexedDB unavailable for offline queue; falling back to memory store.', error);
        return null;
      });
    }
    return dbPromise;
  };

  async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => Promise<T>, onFallback: () => Promise<T>): Promise<T> {
    let db = await getDb();
    if (!db) return onFallback();
    let tx: IDBTransaction;
    try {
      tx = db.transaction(STORE_NAME, mode);
    } catch {
      dbPromise = null;
      db = await getDb();
      if (!db) return onFallback();
      tx = db.transaction(STORE_NAME, mode);
    }
    if (mode === 'readonly') return run(tx.objectStore(STORE_NAME));
    const [result] = await Promise.all([run(tx.objectStore(STORE_NAME)), idbCommitted(tx)]);
    return result;
  }

  return {
    getAll() {
      return withStore(
        'readonly',
        async store => sortQueueItems((await idbRequest(store.getAll())) as OfflineQueueItem[]),
        () => fallback.getAll(),
      );
    },
    get(submissionKey) {
      return withStore(
        'readonly',
        async store => (await idbRequest(store.get(submissionKey))) as OfflineQueueItem | undefined,
        () => fallback.get(submissionKey),
      );
    },
    put(item) {
      return withStore(
        'readwrite',
        async store => {
          await idbRequest(store.put(item));
        },
        () => fallback.put(item),
      );
    },
    delete(submissionKey) {
      return withStore(
        'readwrite',
        async store => {
          await idbRequest(store.delete(submissionKey));
        },
        () => fallback.delete(submissionKey),
      );
    },
    clear() {
      return withStore(
        'readwrite',
        async store => {
          await idbRequest(store.clear());
        },
        () => fallback.clear(),
      );
    },
    async savesToDevice() {
      return (await getDb()) !== null;
    },
  };
}

export type OfflineQueueSnapshot = {
  items: OfflineQueueItem[];
  syncing: boolean;
  /** False when waiting items are only in this tab and closing it loses them. */
  savesToDevice: boolean;
  /** Waiting items can't send until this person signs in again. */
  needsSignIn: boolean;
};

type QueueListener = (snapshot: OfflineQueueSnapshot) => void;

export type NoteToSave = Omit<Extract<EnqueueItemInput, { kind: 'complaint_note' }>, 'kind' | 'submissionKey'> & { submissionKey: string };

export interface OfflineQueueManager {
  load(): Promise<OfflineQueueItem[]>;
  getSnapshot(): OfflineQueueSnapshot;
  subscribe(listener: QueueListener): () => void;
  enqueue(input: EnqueueItemInput): Promise<OfflineQueueItem>;
  /**
   * Sends an entry straight from its form, giving up after timeoutMs. The request may still be running then.
   * If the entry is queued next, the queue waits for that request instead of sending the entry twice at once.
   */
  sendNow<T>(submissionKey: string, start: () => Promise<T>, timeoutMs: number): Promise<T>;
  /**
   * Puts a note on the phone first, then sends it, so closing the app in between can't lose it. "waiting" means it is
   * still on the phone and goes by itself. Throws when the server refuses it, and then it is only on the form.
   */
  saveNote(note: NoteToSave, timeoutMs: number): Promise<'sent' | 'waiting'>;
  remove(submissionKey: string): Promise<boolean>;
  syncAll(options?: { includeFailed?: boolean }): Promise<OfflineSyncResult>;
  syncItem(submissionKey: string): Promise<OfflineSyncResult>;
}

const emptyResult = (): OfflineSyncResult => ({
  outcomes: [],
  syncedCount: 0,
  failedCount: 0,
  deferredCount: 0,
  pestecSentCount: 0,
  alertFailedCount: 0,
  affectedComplaintIds: [],
});

function summarizeOutcomes(outcomes: OfflineItemSyncOutcome[]): OfflineSyncResult {
  const affected = new Set<string>();
  let syncedCount = 0;
  let failedCount = 0;
  let deferredCount = 0;
  let pestecSentCount = 0;

  for (const outcome of outcomes) {
    if (outcome.status === 'synced') {
      syncedCount += 1;
      if (outcome.complaintId) affected.add(outcome.complaintId);
      if (outcome.sentToPestec) pestecSentCount += 1;
    } else if (outcome.status === 'failed') {
      failedCount += 1;
    } else {
      deferredCount += 1;
    }
  }

  return {
    outcomes,
    syncedCount,
    failedCount,
    deferredCount,
    pestecSentCount,
    alertFailedCount: outcomes.filter(outcome => outcome.alertFailed).length,
    affectedComplaintIds: Array.from(affected),
  };
}

/** Runs one task at a time across every open tab. Gives null, without running it, when another tab is busy. */
type TabLock = <T>(run: () => Promise<T>) => Promise<T | null>;

const browserTabLock: TabLock = async run => {
  if (typeof navigator === 'undefined' || !navigator.locks) return run();
  let answered = false;
  try {
    return await navigator.locks.request('sf-rat-activity-offline-sync', { ifAvailable: true }, async lock => {
      answered = true;
      return lock ? run() : null;
    });
  } catch (error) {
    if (answered) throw error;
    // A browser that blocks storage refuses the lock too. The items are only in this tab then, so no other tab can send them.
    return run();
  }
};

/** How long one upload or save may hold up the items behind it. The request itself keeps going. */
const SEND_TIMEOUT_MS = 120_000;
/** A request with no answer after this long is sent again. The server saves each submissionKey once. Long enough for big photos on a weak signal. */
const GIVE_UP_AFTER_MS = 5 * 60_000;

async function withTimeout<T>(send: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error('The request took too long.'), { name: 'TimeoutError' })), ms);
  });
  try {
    return await Promise.race([send, expired]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Coordinates IndexedDB persistence, state subscriptions, and serialized background syncing
 * so reconnect bursts or repeated taps never double-submit the same queued item.
 */
export function createOfflineQueueManager(config: {
  store: OfflineQueueStore;
  handlers: OfflineSyncHandlers;
  isOnline?: () => boolean;
  now?: () => string;
  lock?: TabLock;
  sendTimeoutMs?: number;
  /** Asked before sending. A lapsed sign-in would otherwise fail uploads or pull someone off the page. */
  isSignedIn?: () => Promise<boolean>;
}): OfflineQueueManager {
  const { store, handlers } = config;
  const checkOnline = config.isOnline ?? (() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
  const isSignedIn = config.isSignedIn ?? (async () => true);
  const lock = config.lock ?? browserTabLock;
  const sendTimeoutMs = config.sendTimeoutMs ?? SEND_TIMEOUT_MS;
  const nowIso = config.now ?? (() => new Date().toISOString());

  let items: OfflineQueueItem[] = [];
  let loaded = false;
  let syncing = false;
  let savesToDevice = true;
  let needsSignIn = false;
  let activeSyncPromise: Promise<OfflineSyncResult> | null = null;
  const listeners = new Set<QueueListener>();
  const inFlight = new Map<string, { request: Promise<unknown>; startedAt: number }>();

  /** The request already sending this, unless it's so old that it will never be answered. */
  function stillSending(key: string): Promise<unknown> | undefined {
    const entry = inFlight.get(key);
    return entry && Date.parse(nowIso()) - entry.startedAt < GIVE_UP_AFTER_MS ? entry.request : undefined;
  }

  /** Starts a request, or waits again for one that outlasted an earlier try, so a slow one is never sent twice. */
  async function sendOnce<T>(key: string, start: () => Promise<T>, timeoutMs = sendTimeoutMs): Promise<T> {
    let request = stillSending(key) as Promise<T> | undefined;
    if (!request) {
      const entry = { request: start(), startedAt: Date.parse(nowIso()) };
      request = entry.request;
      inFlight.set(key, entry);
      request.catch(() => { if (inFlight.get(key) === entry) inFlight.delete(key); });
    }
    const result = await withTimeout(request, timeoutMs);
    inFlight.delete(key);
    return result;
  }

  const emit = () => {
    const snapshot: OfflineQueueSnapshot = { items: [...items], syncing, savesToDevice, needsSignIn };
    for (const listener of listeners) listener(snapshot);
  };

  async function refreshFromStore(): Promise<OfflineQueueItem[]> {
    const stored = await store.getAll();
    savesToDevice = await store.savesToDevice();
    items = sortQueueItems(stored);
    // Recover any item left in "syncing" if the tab or browser closed mid-sync, unless another tab is sending it now.
    if (!syncing && stored.some(item => item.status === 'syncing')) {
      await lock(async () => {
        const recovered = (await store.getAll()).map(item => (item.status === 'syncing' ? { ...item, status: 'queued' as const, updatedAt: nowIso() } : item));
        await Promise.all(recovered.filter(item => item.status === 'queued').map(item => store.put(item)));
        items = sortQueueItems(recovered);
      });
    }
    loaded = true;
    emit();
    return items;
  }

  async function ensureLoaded() {
    if (!loaded) await refreshFromStore();
  }

  async function uploadPendingFiles(item: OfflineQueueItem): Promise<{ item: OfflineQueueItem; uploaded: UploadedPhotoRef[] }> {
    if (!item.files.length) return { item, uploaded: [] };
    let current = item;
    const uploadedByFileId: Record<string, UploadedPhotoRef> = { ...current.uploadedByFileId };
    const ordered: UploadedPhotoRef[] = [];

    for (const file of current.files) {
      const existing = uploadedByFileId[file.id];
      if (existing) {
        ordered.push(existing);
        continue;
      }
      const ref = await sendOnce(`${current.submissionKey}:${file.id}`, () => handlers.uploadPhoto(file.blob, file.filename));
      uploadedByFileId[file.id] = ref;
      ordered.push(ref);
      current = {
        ...current,
        uploadedByFileId: { ...uploadedByFileId },
        updatedAt: nowIso(),
      };
      await store.put(current);
      items = sortQueueItems(items.map(entry => (entry.submissionKey === current.submissionKey ? current : entry)));
      emit();
    }

    return { item: current, uploaded: ordered };
  }

  function mergeUniqueAttachments(existing: UploadedPhotoRef[], added: UploadedPhotoRef[]): UploadedPhotoRef[] {
    const seen = new Set(existing.map(file => file.url));
    const merged = [...existing];
    for (const file of added) {
      if (!seen.has(file.url)) {
        seen.add(file.url);
        merged.push(file);
      }
    }
    return merged;
  }

  async function syncSingleUnlocked(submissionKey: string): Promise<OfflineItemSyncOutcome | null> {
    const existing = await store.get(submissionKey);
    if (!existing) return null;

    if (!checkOnline()) {
      return {
        submissionKey: existing.submissionKey,
        kind: existing.kind,
        complaintId: existing.complaintId,
        status: 'deferred_offline',
      };
    }

    let working: OfflineQueueItem = {
      ...existing,
      status: 'syncing',
      attemptCount: existing.attemptCount + 1,
      lastError: null,
      updatedAt: nowIso(),
    };
    await store.put(working);
    items = sortQueueItems(items.map(entry => (entry.submissionKey === working.submissionKey ? working : entry)));
    emit();

    try {
      // The form's own request may still be running, photos included. If it fails, the next try sends from here.
      const fromForm = stillSending(working.submissionKey);
      const formResult = fromForm && await sendOnce(working.submissionKey, () => fromForm);
      const { item: afterUploads, uploaded } = fromForm ? { item: working, uploaded: [] } : await uploadPendingFiles(working);
      working = afterUploads;

      let sentToPestec = false;
      let alertFailed = false;
      const ready = working;
      if (fromForm) {
        // Already saved by the form's request.
        alertFailed = Boolean((formResult as { alertFailed?: boolean } | undefined)?.alertFailed);
      } else if (ready.kind === 'complaint_note') {
        await sendOnce(ready.submissionKey, () => handlers.submitNote({
          ...ready.payload,
          submissionKey: ready.submissionKey,
        }));
      } else if (ready.kind === 'activity_area') {
        const photos = mergeUniqueAttachments(ready.payload.photos, uploaded);
        const photoExif = [
          ...(ready.payload.photoExif ?? []),
          ...ready.files.flatMap(file => {
            const photo = ready.uploadedByFileId[file.id];
            return photo ? [{ photoUrl: photo.url, filename: file.filename, metadata: file.exif ?? {} }] : [];
          }),
        ];
        const result = await sendOnce(ready.submissionKey, () => handlers.submitActivityArea({
          ...ready.payload,
          photos,
          photoExif,
          submissionKey: ready.submissionKey,
        }));
        alertFailed = Boolean(result.alertFailed);
      } else {
        const photosOrMaps = mergeUniqueAttachments(ready.payload.photosOrMaps, uploaded);
        const result = await sendOnce(ready.submissionKey, () => handlers.submitBaitingRequest({
          ...ready.payload,
          photosOrMaps,
          submissionKey: ready.submissionKey,
        }));
        sentToPestec = Boolean(result && typeof result === 'object' && result.sent);
      }

      await store.delete(working.submissionKey);
      items = items.filter(entry => entry.submissionKey !== working.submissionKey);
      emit();
      return {
        submissionKey: working.submissionKey,
        kind: working.kind,
        complaintId: working.complaintId,
        status: 'synced',
        sentToPestec,
        alertFailed,
      };
    } catch (error) {
      // A lapsed sign-in throws a redirect. The item is fine, so it waits.
      const offline = isOfflineOrNetworkError(error, checkOnline()) || isRedirect(error);
      const serverErrorCount = (working.serverErrorCount ?? 0) + (!offline && isServerError(error) ? 1 : 0);
      const willRetry = !offline && isServerError(error) && serverErrorCount < MAX_SERVER_ERROR_TRIES;
      const message = error instanceof Error && error.message.trim()
        ? error.message.trim()
        : 'Could not sync this item. Try again when signal improves.';

      // Re-read from store so any photo uploads checkpointed before the failure are preserved.
      const latest = (await store.get(working.submissionKey)) ?? working;
      const next: OfflineQueueItem = {
        ...latest,
        status: offline || willRetry ? 'queued' : 'failed',
        serverErrorCount,
        lastError: offline ? 'Connection lost while syncing. Waiting for signal.' : message,
        updatedAt: nowIso(),
      };
      await store.put(next);
      items = sortQueueItems(items.map(entry => (entry.submissionKey === next.submissionKey ? next : entry)));
      emit();

      return {
        submissionKey: working.submissionKey,
        kind: working.kind,
        complaintId: working.complaintId,
        status: offline ? 'deferred_offline' : willRetry ? 'deferred_server' : 'failed',
        serverBusy: isBusyServer(error),
        error: next.lastError ?? undefined,
      };
    }
  }

  async function checkSignIn(): Promise<boolean> {
    needsSignIn = !(await isSignedIn());
    emit();
    return !needsSignIn;
  }

  function runSerialized(task: () => Promise<OfflineSyncResult>): Promise<OfflineSyncResult> {
    if (activeSyncPromise) return activeSyncPromise;
    syncing = true;
    emit();

    const run = (async () => {
      try {
        await ensureLoaded();
        return (await lock(task)) ?? { ...emptyResult(), busyInAnotherTab: true };
      } finally {
        syncing = false;
        activeSyncPromise = null;
        emit();
      }
    })();

    activeSyncPromise = run;
    return run;
  }

  /** Someone tapped to send. A sync already going may have skipped or just failed theirs, so theirs runs after it. */
  async function runAfterActive(isDone: (result: OfflineSyncResult) => boolean, task: () => Promise<OfflineSyncResult>): Promise<OfflineSyncResult> {
    while (activeSyncPromise) {
      const result = await activeSyncPromise.catch(emptyResult);
      if (isDone(result)) return result;
    }
    return runSerialized(task);
  }

  async function enqueue(input: EnqueueItemInput): Promise<OfflineQueueItem> {
    await ensureLoaded();
    const key = input.submissionKey?.trim();
    if (key) {
      const existing = await store.get(key);
      if (existing) return existing;
    }
    const item = createOfflineQueueItem(input, nowIso());
    try {
      await store.put(item);
    } catch (error) {
      throw new Error(NOT_STORED, { cause: error });
    }
    items = sortQueueItems([...items.filter(entry => entry.submissionKey !== item.submissionKey), item]);
    emit();
    return item;
  }

  async function remove(submissionKey: string): Promise<boolean> {
    await ensureLoaded();
    const existing = await store.get(submissionKey);
    if (!existing || existing.status === 'syncing') return false;
    await store.delete(submissionKey);
    items = items.filter(entry => entry.submissionKey !== submissionKey);
    emit();
    return true;
  }

  return {
    load: refreshFromStore,

    async sendNow(submissionKey, start, timeoutMs) {
      return sendOnce(submissionKey, start, timeoutMs);
    },

    async saveNote(note, timeoutMs) {
      const { submissionKey } = note;
      let notStored: unknown;
      try {
        await enqueue({ kind: 'complaint_note', ...note });
      } catch (error) {
        // A full phone is no reason not to send it.
        if (!checkOnline()) throw error;
        notStored = error;
      }
      if (!checkOnline()) return 'waiting';
      try {
        await sendOnce(submissionKey, () => handlers.submitNote({ ...note.payload, submissionKey }), timeoutMs);
      } catch (error) {
        if (isOfflineOrNetworkError(error, checkOnline()) || isRedirect(error) || isServerError(error)) {
          if (notStored) throw notStored;
          return 'waiting';
        }
        if (!notStored) await remove(submissionKey);
        throw error;
      }
      // If the queue is sending it right now, it waits on the same request and clears it.
      if (!notStored) await remove(submissionKey);
      return 'sent';
    },

    getSnapshot() {
      return { items: [...items], syncing, savesToDevice, needsSignIn };
    },

    subscribe(listener) {
      listeners.add(listener);
      listener({ items: [...items], syncing, savesToDevice, needsSignIn });
      return () => {
        listeners.delete(listener);
      };
    },

    enqueue,
    remove,

    syncAll(options = {}) {
      const includeFailed = options.includeFailed ?? false;
      const task = async () => {
        if (!checkOnline()) return emptyResult();
        const current = sortQueueItems(await store.getAll());
        // Another tab may have sent or removed some of these.
        items = current;
        // Only one tab sends at a time, so an item still marked "syncing" here was left behind.
        // Fewest tries first, so one item that keeps failing can't hold up the rest.
        const targets = current
          .filter(item => item.status !== 'failed' || includeFailed)
          .sort((a, b) => a.attemptCount - b.attemptCount);
        if (!targets.length || !(await checkSignIn())) return emptyResult();

        const outcomes: OfflineItemSyncOutcome[] = [];
        for (const target of targets) {
          const outcome = await syncSingleUnlocked(target.submissionKey);
          if (!outcome) continue;
          outcomes.push(outcome);
          if (outcome.status === 'deferred_offline' || outcome.serverBusy) {
            // Stop the rest of the batch once connectivity drops again, or the server asks for a break.
            break;
          }
        }
        return summarizeOutcomes(outcomes);
      };
      return includeFailed ? runAfterActive(() => items.length === 0, task) : runSerialized(task);
    },

    syncItem(submissionKey) {
      const isDone = (result: OfflineSyncResult) => result.outcomes.some(outcome => outcome.submissionKey === submissionKey && outcome.status === 'synced');
      return runAfterActive(isDone, async () => {
        if (!checkOnline() || !(await checkSignIn())) return emptyResult();
        const outcome = await syncSingleUnlocked(submissionKey);
        return outcome ? summarizeOutcomes([outcome]) : emptyResult();
      });
    },
  };
}
