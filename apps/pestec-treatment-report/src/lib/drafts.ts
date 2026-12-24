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
export function phoneStorage(): Store {
  try { return window.localStorage; } catch { return { getItem: () => null, setItem: () => {}, removeItem: () => {} }; }
}

const NAME_KEY = 'pestec-technician';

/** The name on the last report sent from this phone, so the next one starts with it. It never leaves the phone. */
export function technicianName(store: Store) {
  return {
    get() { const saved = read<unknown>(store, NAME_KEY); return typeof saved === 'string' ? saved.trim().slice(0, 120) : ''; },
    save(name: string) { if (name.trim()) write(store, NAME_KEY, name.trim()); },
  };
}

export function draftStore(store: Store, requestId: string, version: number) {
  const newKey = `pestec-draft:${requestId}:${version}`;
  const editsKey = `${newKey}:edits`;
  const edits = (): Edits => {
    const saved = read<Partial<Edits>>(store, editsKey);
    return { open: saved?.open ?? null, drafts: saved?.drafts ?? {} };
  };
  return {
    report() { const draft = read<Draft>(store, newKey); return usable(draft) ? draft : undefined; },
    saveReport: (draft: Draft) => write(store, newKey, draft),
    clearReport() { try { store.removeItem(newKey); } catch { /* ignore */ } },
    edit(visitId: string) { const draft = edits().drafts[visitId]; return usable(draft) ? draft : undefined; },
    /** The visit being corrected when the page was last used. */
    openEdit: () => edits().open,
    saveEdit: (visitId: string, draft: Draft) => write(store, editsKey, { open: visitId, drafts: { ...edits().drafts, [visitId]: draft } }),
    closeEdit() { const current = edits(); if (current.open) write(store, editsKey, { ...current, open: null }); },
    clearEdit(visitId: string) {
      const { [visitId]: _gone, ...drafts } = edits().drafts;
      write(store, editsKey, { open: null, drafts });
    },
  };
}
