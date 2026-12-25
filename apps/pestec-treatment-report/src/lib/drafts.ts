import type { FormState } from './form-state';

// Unsent answers kept on the phone. A new report and each correction have their own draft, so
// opening one never replaces another.

export type Draft = {
  state: FormState;
  submissionKey: string;
  /** Places DPH had asked for when this draft's cards were made. */
  seen?: string[];
  /** For a correction: when the visit was last changed before it started, to notice a later change. */
  from?: string;
  /** Photos not uploaded yet. The photos themselves can't be kept, so the page says to add them again. */
  waitingPhotos?: number;
};
/** When the draft's link stops, after which nobody can send it. */
type Until = { until?: number; name?: string };
type Edits = { open: string | null; drafts: Record<string, Draft> };
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const usable = (draft: Draft | undefined): draft is Draft => Boolean(draft?.state?.visit && Array.isArray(draft.state.locations) && draft.state.locations.length);

function read<T>(store: Store, key: string): T | undefined {
  // A broken draft, or a browser that blocks storage, reads as no draft.
  try { return (JSON.parse(store.getItem(key) ?? 'null') as T) ?? undefined; } catch { return undefined; }
}
/** False when the phone is full or blocks storage, so the page can say the answers aren't kept. */
function write(store: Store, key: string, value: unknown) {
  try { store.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

/** The browser's storage, or one that keeps nothing when the browser blocks it. */
export function phoneStorage(): Store & Pick<Storage, 'key' | 'length'> {
  try { return window.localStorage; } catch { return { getItem: () => null, setItem: () => {}, removeItem: () => {}, key: () => null, length: 0 }; }
}

const NAME_KEY = 'pestec-technician';

/** The name on the last report sent from this phone, so the next one starts with it. It never leaves the phone. */
export function technicianName(store: Store) {
  return {
    get() {
      const saved = read<unknown>(store, NAME_KEY);
      // Saved as plain text before it had an end date.
      const name = saved && typeof saved === 'object' && 'name' in saved ? saved.name : saved;
      return typeof name === 'string' ? name.trim().slice(0, 120) : '';
    },
    /** `until` is when the link it was sent with stops, in milliseconds. */
    save(name: string, until?: number) { if (name.trim()) write(store, NAME_KEY, { name: name.trim(), until }); },
  };
}

const DRAFT_PREFIX = 'pestec-draft:';
/** As long as a new link works. Drafts saved before they had an end date get this. */
const LINK_MS = 120 * 86_400_000;

/** Drops drafts, and the technician's name, once their link has stopped, so a contractor's answers don't stay on a shared phone for good. */
export function clearOldDrafts(store: Store & Pick<Storage, 'key' | 'length'>, now = Date.now()) {
  try {
    const keys = Array.from({ length: store.length }, (_, index) => store.key(index)).filter((key): key is string => Boolean(key?.startsWith(DRAFT_PREFIX) || key === NAME_KEY));
    for (const key of keys) {
      const stored = read<Until | string>(store, key);
      const saved: Until | undefined = typeof stored === 'string' ? { name: stored } : stored;
      if (!saved || typeof saved !== 'object' || (saved.until && saved.until < now)) store.removeItem(key);
      else if (!saved.until) write(store, key, { ...saved, until: now + LINK_MS });
    }
  } catch { /* A browser that blocks storage has no drafts. */ }
}

/** `until` is when the link stops, in milliseconds. */
export function draftStore(store: Store, requestId: string, version: number, until?: number) {
  const newKey = `${DRAFT_PREFIX}${requestId}:${version}`;
  const editsKey = `${newKey}:edits`;
  const edits = (): Edits => {
    const saved = read<Partial<Edits>>(store, editsKey);
    return { open: saved?.open ?? null, drafts: saved?.drafts ?? {} };
  };
  return {
    report() { const draft = read<Draft>(store, newKey); return usable(draft) ? draft : undefined; },
    saveReport: (draft: Draft) => write(store, newKey, { ...draft, until }),
    clearReport() { try { store.removeItem(newKey); } catch { /* ignore */ } },
    edit(visitId: string) { const draft = edits().drafts[visitId]; return usable(draft) ? draft : undefined; },
    /** The visit being corrected when the page was last used. */
    openEdit: () => edits().open,
    saveEdit: (visitId: string, draft: Draft) => write(store, editsKey, { open: visitId, drafts: { ...edits().drafts, [visitId]: draft }, until }),
    closeEdit() { const current = edits(); if (current.open) write(store, editsKey, { ...current, open: null, until }); },
    clearEdit(visitId: string) {
      const { [visitId]: _gone, ...drafts } = edits().drafts;
      write(store, editsKey, { open: null, drafts, until });
    },
  };
}
