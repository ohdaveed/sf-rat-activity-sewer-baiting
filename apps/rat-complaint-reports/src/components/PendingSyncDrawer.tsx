import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  CloudOff,
  Loader2,
  MapPin,
  Paperclip,
  RefreshCw,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { uploadFile } from 'zitejs/upload';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@project/components/ui/alert-dialog';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { formatGpsCoords } from '../lib/device-gps';
import {
  activityAreaRequest,
  countQueueByStatus,
  createIndexedDbQueueStore,
  createOfflineQueueManager,
  KEEP_TAB_OPEN,
  type OfflineActivityAreaPayload,
  type OfflineEntryKind,
  type OfflineNotePayload,
  type OfflineQueueCounts,
  type OfflineQueueItem,
  type OfflineQueueManager,
  type OfflineSyncResult,
  type QueuedPhotoFile,
} from '../lib/offline-queue';
import { createSyncRetry } from '../lib/sync-retry';
import { useOfflineOpen, type OfflineOpen } from '../lib/offline-open';
import { loginHref } from 'zitejs/start';
import { addActivityArea, addComplaintNote, createInspectionReport } from '../lib/reports.functions';

type EnqueueNoteArgs = {
  submissionKey?: string;
  complaintId: string;
  complaintNumber?: string;
  location?: string;
  payload: OfflineNotePayload;
};

type EnqueueActivityAreaArgs = {
  submissionKey?: string;
  /** Empty when the activity isn't about a complaint. */
  complaintId: string;
  complaintNumber?: string;
  files?: QueuedPhotoFile[];
  payload: OfflineActivityAreaPayload;
};

type OfflineSyncContextValue = {
  items: OfflineQueueItem[];
  counts: OfflineQueueCounts;
  isOnline: boolean;
  isSyncing: boolean;
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  /** False when waiting items are only in this tab. */
  savesToDevice: boolean;
  /** Waiting items can't send until this person signs in again. */
  needsSignIn: boolean;
  /** Both return whether the item was stored on the phone, not just in this tab. */
  enqueueNote: (args: EnqueueNoteArgs) => Promise<boolean>;
  enqueueActivityArea: (args: EnqueueActivityAreaArgs) => Promise<boolean>;
  /** Sends now. See sendNow in offline-queue.ts. */
  sendNow: OfflineQueueManager['sendNow'];
  syncNow: () => Promise<OfflineSyncResult>;
  retryItem: (submissionKey: string) => Promise<OfflineSyncResult>;
  removeItem: (submissionKey: string) => Promise<boolean>;
  pendingForComplaint: (complaintId: string) => OfflineQueueItem[];
};

const OfflineSyncContext = createContext<OfflineSyncContextValue | null>(null);

const KIND_LABELS: Record<OfflineEntryKind, string> = {
  complaint_note: 'Field note',
  activity_area: 'Activity',
  baiting_request: 'Field report',
};

const KIND_BADGE_CLASSES: Record<OfflineEntryKind, string> = {
  complaint_note: 'border-transparent bg-muted text-muted-foreground shadow-none',
  activity_area: 'border-transparent bg-primary/10 text-primary shadow-none',
  baiting_request: 'border-transparent bg-secondary text-secondary-foreground shadow-none',
};

function formatQueuedTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

function itemPhotoCount(item: OfflineQueueItem): number {
  const localCount = item.files.length;
  if (item.kind === 'activity_area') return localCount + item.payload.photos.length;
  if (item.kind === 'baiting_request') return localCount + item.payload.photosOrMaps.length;
  return localCount;
}

/** Asks the server directly, without trusting what the phone says about its connection. */
async function askServer(): Promise<'signed in' | 'signed out' | 'no answer'> {
  try {
    const response = await fetch('/log', { method: 'HEAD', cache: 'no-store', redirect: 'manual', headers: { accept: 'application/json' }, signal: AbortSignal.timeout(10_000) });
    return response.status === 401 || response.type === 'opaqueredirect' ? 'signed out' : 'signed in';
  } catch {
    return 'no answer';
  }
}

function createBrowserQueueManager(isOnlineRef: { current: boolean }): OfflineQueueManager {
  return createOfflineQueueManager({
    store: createIndexedDbQueueStore(),
    isOnline: () => isOnlineRef.current,
    // With no answer, sending finds out what's wrong.
    isSignedIn: async () => (await askServer()) !== 'signed out',
    handlers: {
      uploadPhoto: async (blob, filename) => {
        const result = await uploadFile({ data: blob, filename });
        return { url: result.fileUrl, filename };
      },
      submitNote: async input => {
        await addComplaintNote({
          data: {
            complaintId: input.complaintId,
            note: input.note,
            noteDate: input.noteDate,
            submissionKey: input.submissionKey,
          },
        });
      },
      submitActivityArea: async input => {
        await addActivityArea({ data: activityAreaRequest(input) });
      },
      submitBaitingRequest: async input => {
        const outcome = await createInspectionReport({
          data: {
            complaintId: input.complaintId,
            submissionKey: input.submissionKey,
            dateObserved: input.dateObserved,
            location: input.location,
            crossStreet: input.crossStreet,
            zipCode: input.zipCode,
            latitude: input.latitude,
            longitude: input.longitude,
            noActivityObserved: input.noActivityObserved,
            pestsObserved: input.pestsObserved,
            signsObserved: input.signsObserved,
            signLevels: input.signLevels,
            otherActivity: input.otherActivity,
            activityLevel: input.activityLevel,
            treeWellsWithActivity: input.treeWellsWithActivity,
            catchBasinsWithActivity: input.catchBasinsWithActivity,
            foodAndGarbageSources: input.foodAndGarbageSources,
            harborageSitesObserved: input.harborageSitesObserved,
            additionalInformation: input.additionalInformation,
            photosOrMaps: input.photosOrMaps,
            sendToPestec: input.sendToPestec,
          },
        });
        return { sent: outcome.sent, deliveryReason: outcome.deliveryReason };
      },
    },
  });
}

export function OfflineSyncProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [isOnline, setIsOnline] = useState<boolean>(() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
  const [items, setItems] = useState<OfflineQueueItem[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [savesToDevice, setSavesToDevice] = useState(true);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const isOnlineRef = useRef(isOnline);
  isOnlineRef.current = isOnline;

  const managerRef = useRef<OfflineQueueManager | null>(null);
  if (!managerRef.current) {
    managerRef.current = createBrowserQueueManager(isOnlineRef);
  }

  const handleSyncResult = useCallback(
    async (result: OfflineSyncResult, source: 'auto' | 'manual') => {
      // Activity without a complaint has no complaint id, so go by what synced.
      if (result.syncedCount > 0) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['complaints'] }),
          queryClient.invalidateQueries({ queryKey: ['activityMap'] }),
          queryClient.invalidateQueries({ queryKey: ['review'] }),
          queryClient.invalidateQueries({ queryKey: ['locations'] }),
          ...result.affectedComplaintIds.map(complaintId =>
            queryClient.invalidateQueries({ queryKey: ['complaints', 'detail', complaintId] }),
          ),
        ]);
      }

      if (result.syncedCount > 0) {
        const noun = result.syncedCount === 1 ? 'offline item' : 'offline items';
        toast.success(`Synced ${result.syncedCount} ${noun}.`, { id: 'offline-sync-complete' });
      }
      if (source === 'manual' && result.busyInAnotherTab) {
        toast.info('Another open tab is sending these. If they stay here, close that tab and try again.', { id: 'offline-sync-deferred' });
      }
      if (result.failedCount > 0) {
        const noun = result.failedCount === 1 ? 'item' : 'items';
        toast.error(`${result.failedCount} ${noun} didn’t sync. Open Pending Sync to try again.`, { id: 'offline-sync-failed' });
      } else if (source === 'manual' && result.syncedCount === 0 && result.deferredCount > 0) {
        toast.info('Still waiting for signal. Items will sync automatically when connected.', { id: 'offline-sync-deferred' });
      }
    },
    [queryClient],
  );

  const runAutoSync = useCallback(async () => {
    const manager = managerRef.current;
    if (!manager || !isOnlineRef.current) return;
    const result = await manager.syncAll({ includeFailed: false });
    if (result.outcomes.length > 0) {
      await handleSyncResult(result, 'auto');
    }
  }, [handleSyncResult]);

  useEffect(() => {
    const manager = managerRef.current;
    if (!manager) return;

    const retry = createSyncRetry(async () => {
      // The "online" event may never come, and a phone can say it's offline when it isn't.
      if (navigator.onLine === false && (await askServer()) === 'no answer') return;
      isOnlineRef.current = true;
      setIsOnline(true);
      await runAutoSync();
    });
    const unsubscribe = manager.subscribe(snapshot => {
      setItems(snapshot.items);
      setIsSyncing(snapshot.syncing);
      setSavesToDevice(snapshot.savesToDevice);
      setNeedsSignIn(snapshot.needsSignIn);
      retry.update({ pending: snapshot.items.filter(item => item.status !== 'failed').length, syncing: snapshot.syncing });
    });

    const initialOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
    isOnlineRef.current = initialOnline;
    setIsOnline(initialOnline);

    void manager.load().then(loadedItems => {
      if (isOnlineRef.current && loadedItems.some(item => item.status !== 'failed')) {
        void runAutoSync();
      }
    });

    const handleOnline = () => {
      isOnlineRef.current = true;
      setIsOnline(true);
      retry.reset();
      void runAutoSync();
    };

    const handleOffline = () => {
      isOnlineRef.current = false;
      setIsOnline(false);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine !== false) {
        isOnlineRef.current = true;
        setIsOnline(true);
        if (manager.getSnapshot().items.some(item => item.status !== 'failed')) {
          void runAutoSync();
        }
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      unsubscribe();
      retry.stop();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [runAutoSync]);

  // The browser asks before closing the tab while it holds the only copy.
  const onlyInThisTab = !savesToDevice && items.length > 0;
  useEffect(() => {
    if (!onlyInThisTab) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [onlyInThisTab]);
  useEffect(() => {
    if (onlyInThisTab) toast.warning(KEEP_TAB_OPEN, { id: 'offline-keep-tab-open', duration: Infinity });
    else toast.dismiss('offline-keep-tab-open');
  }, [onlyInThisTab, items.length]);

  const enqueueNote = useCallback(async (args: EnqueueNoteArgs) => {
    const manager = managerRef.current!;
    await manager.enqueue({ kind: 'complaint_note', ...args });
    return manager.getSnapshot().savesToDevice;
  }, []);

  const enqueueActivityArea = useCallback(async (args: EnqueueActivityAreaArgs) => {
    const manager = managerRef.current!;
    await manager.enqueue({ kind: 'activity_area', ...args });
    return manager.getSnapshot().savesToDevice;
  }, []);

  const sendNow = useCallback<OfflineQueueManager['sendNow']>((...args) => managerRef.current!.sendNow(...args), []);

  const syncNow = useCallback(async () => {
    const manager = managerRef.current!;
    const result = await manager.syncAll({ includeFailed: true });
    await handleSyncResult(result, 'manual');
    return result;
  }, [handleSyncResult]);

  const retryItem = useCallback(
    async (submissionKey: string) => {
      const manager = managerRef.current!;
      const result = await manager.syncItem(submissionKey);
      await handleSyncResult(result, 'manual');
      return result;
    },
    [handleSyncResult],
  );

  const removeItem = useCallback(async (submissionKey: string) => {
    const manager = managerRef.current!;
    const removed = await manager.remove(submissionKey);
    if (removed) toast.info('Removed item from Pending Sync.');
    return removed;
  }, []);

  const pendingForComplaint = useCallback(
    (complaintId: string) => items.filter(item => item.complaintId === complaintId),
    [items],
  );

  const counts = useMemo(() => countQueueByStatus(items), [items]);

  const value = useMemo<OfflineSyncContextValue>(
    () => ({
      items,
      counts,
      isOnline,
      isSyncing,
      savesToDevice,
      needsSignIn,
      drawerOpen,
      setDrawerOpen,
      enqueueNote,
      enqueueActivityArea,
      sendNow,
      syncNow,
      retryItem,
      removeItem,
      pendingForComplaint,
    }),
    [
      items,
      counts,
      isOnline,
      isSyncing,
      savesToDevice,
      needsSignIn,
      drawerOpen,
      enqueueNote,
      enqueueActivityArea,
      sendNow,
      syncNow,
      retryItem,
      removeItem,
      pendingForComplaint,
    ],
  );

  return (
    <OfflineSyncContext.Provider value={value}>
      {children}
      <PendingSyncDrawer />
    </OfflineSyncContext.Provider>
  );
}

export function useOfflineSync(): OfflineSyncContextValue {
  const ctx = useContext(OfflineSyncContext);
  if (!ctx) {
    throw new Error('useOfflineSync must be used inside OfflineSyncProvider.');
  }
  return ctx;
}

/** Header button visible on both desktop and mobile whenever offline or items are waiting to sync. */
export function PendingSyncHeaderButton() {
  const { counts, isOnline, isSyncing, setDrawerOpen } = useOfflineSync();

  if (isOnline && counts.total === 0) return null;

  const hasFailures = counts.failed > 0;
  const pillClasses = hasFailures
    ? 'bg-destructive text-destructive-foreground hover:bg-destructive/90'
    : !isOnline
      ? 'bg-accent text-accent-foreground hover:bg-accent/90'
      : isSyncing
        ? 'bg-brand-soft text-secondary-foreground hover:bg-brand-soft/90'
        : 'bg-accent text-accent-foreground hover:bg-accent/90';

  const label = !isOnline
    ? counts.total > 0
      ? `Offline (${counts.total})`
      : 'Offline'
    : isSyncing
      ? `Syncing (${counts.total})`
      : hasFailures
        ? `Sync issue (${counts.total})`
        : `Pending Sync (${counts.total})`;

  const ariaLabel = !isOnline
    ? `Offline mode. ${counts.total} items waiting to sync. Open Pending Sync drawer.`
    : `${counts.total} items in Pending Sync${hasFailures ? `, ${counts.failed} didn’t sync` : ''}. Open Pending Sync drawer.`;

  return (
    <button
      type="button"
      onClick={() => setDrawerOpen(true)}
      aria-label={ariaLabel}
      className={`inline-flex min-h-11 items-center gap-2 rounded px-3 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-brand sm:text-sm ${pillClasses}`}
    >
      {!isOnline ? (
        <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
      ) : isSyncing ? (
        <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
      ) : hasFailures ? (
        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
      ) : (
        <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
      )}
      <span className="whitespace-nowrap">{label}</span>
    </button>
  );
}

/** Persistent status banner directly below the app header when offline or when items are waiting/failed. */
export function OfflineStatusBanner() {
  const { counts, isOnline, isSyncing, savesToDevice, needsSignIn, setDrawerOpen, syncNow } = useOfflineSync();

  if (isOnline && counts.total === 0) return null;

  const hasFailures = counts.failed > 0;
  const surfaceClass = !isOnline
    ? 'border-b border-border bg-warning text-warning-foreground'
    : hasFailures
      ? 'border-b border-border bg-destructive-soft text-destructive'
      : 'border-b border-border bg-secondary text-secondary-foreground';

  const itemNoun = counts.total === 1 ? 'item' : 'items';
  const failedNoun = counts.failed === 1 ? 'item' : 'items';

  const message = !isOnline
    ? counts.total > 0
      ? `Offline mode. ${counts.total} ${itemNoun} ${savesToDevice ? 'saved on this device and waiting for signal' : 'waiting for signal, only in this tab. Keep it open'}.`
      : `Offline mode. New field notes and activity will ${savesToDevice ? 'save on this device' : 'wait in this tab, so keep it open'} until signal returns.`
    : isSyncing
      ? `Syncing ${counts.total} offline ${itemNoun} now.`
      : needsSignIn
      ? `Sign in again to send ${counts.total} waiting ${itemNoun}. ${savesToDevice ? 'Nothing is lost.' : 'They are only in this tab.'}`
      : hasFailures
        ? `${counts.failed} offline ${failedNoun} didn’t sync. Open Pending Sync to try again or remove.`
        : `${counts.total} offline ${itemNoun} ready to sync now.`;

  return (
    <div role="status" aria-live="polite" className={surfaceClass}>
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-8">
        <p className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium">
          {!isOnline ? (
            <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : isSyncing ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
          ) : hasFailures ? (
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span className="min-w-0">{message}</span>
        </p>
        <div className="flex shrink-0 items-center gap-2">
          {isOnline && counts.total > 0 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSyncing}
              onClick={() => { if (needsSignIn) window.location.assign(loginHref(window.location.href)); else void syncNow(); }}
              className="min-h-11 border-current/25 bg-card text-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <RefreshCw className={`mr-2 h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
              {needsSignIn ? 'Sign in' : hasFailures ? 'Try all again' : 'Sync now'}
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setDrawerOpen(true)}
            className="min-h-11 border-current/25 bg-card text-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            Open Pending Sync
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Accessible slide-over drawer listing queued offline notes, activity areas, and baiting requests. */
const OFFLINE_OPEN_TEXT: Record<OfflineOpen, string> = {
  checking: '',
  ready: 'Ready: the Log activity page opens on this device with no signal, for 14 days after your last visit with signal.',
  'not ready': 'Not ready to open with no signal yet. Stay connected with this page open for a minute.',
  framed: 'To open the app with no signal, use its own address instead of the Zite page.',
};

export function PendingSyncDrawer() {
  const { items, counts, isOnline, isSyncing, savesToDevice, drawerOpen, setDrawerOpen, syncNow, retryItem, removeItem } = useOfflineSync();
  const offlineOpen = useOfflineOpen(drawerOpen);

  return (
    <DialogPrimitive.Root open={drawerOpen} onOpenChange={setDrawerOpen}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-foreground/50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          aria-describedby="pending-sync-description"
          className="fixed inset-y-0 right-0 z-50 flex h-full w-full max-w-md flex-col border-l bg-background shadow-md outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right"
        >
          <div className="flex items-start justify-between gap-3 border-b bg-card px-5 py-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <DialogPrimitive.Title className="font-heading text-xl font-semibold text-foreground">
                  Pending Sync
                </DialogPrimitive.Title>
                <Badge
                  className={
                    isOnline
                      ? 'border-transparent bg-success-soft text-success shadow-none'
                      : 'border-transparent bg-warning text-warning-foreground shadow-none'
                  }
                >
                  {isOnline ? (
                    <Wifi className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <WifiOff className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {isOnline ? 'Online' : 'Offline'}
                </Badge>
              </div>
              <DialogPrimitive.Description id="pending-sync-description" className="mt-1 text-sm text-muted-foreground">
                {savesToDevice ? 'Field entries saved on this device sync automatically when signal returns.' : "This phone can't store entries. Keep this tab open until they're sent, or they will be lost."} Nothing is emailed to Pestec until a supervisor sends a baiting request.
              </DialogPrimitive.Description>
              {OFFLINE_OPEN_TEXT[offlineOpen] && <p className="mt-1 text-sm text-muted-foreground">{OFFLINE_OPEN_TEXT[offlineOpen]}</p>}
            </div>
            <DialogPrimitive.Close asChild>
              <button
                type="button"
                aria-label="Close Pending Sync"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded border border-transparent text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </DialogPrimitive.Close>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/40 px-5 py-3">
            <p aria-live="polite" className="text-sm font-medium text-foreground">
              {counts.total === 0
                ? 'All entries are synced.'
                : `${counts.total} pending${counts.failed > 0 ? `, ${counts.failed} didn’t sync` : ''}`}
            </p>
            <Button
              type="button"
              disabled={!isOnline || isSyncing || counts.total === 0}
              onClick={() => void syncNow()}
              className="min-h-11 px-4 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              {isSyncing ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
              )}
              {isSyncing ? 'Syncing...' : 'Sync now'}
            </Button>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-4">
            {items.length === 0 ? (
              <div className="rounded border border-dashed bg-card px-5 py-10 text-center">
                {isOnline ? (
                  <CheckCircle2 className="mx-auto h-7 w-7 text-success" aria-hidden="true" />
                ) : (
                  <CloudOff className="mx-auto h-7 w-7 text-warning-foreground" aria-hidden="true" />
                )}
                <p className="mt-3 text-base font-semibold text-foreground">
                  {isOnline ? 'Nothing waiting to sync' : 'Ready for offline field work'}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {isOnline
                    ? 'When signal drops, new notes, activity, and baiting requests appear here until they finish syncing.'
                    : savesToDevice
                      ? 'Any field note or activity you submit while offline is kept safely on this device and sent once signal returns.'
                      : 'Any field note or activity you submit while offline waits in this tab and is sent once signal returns.'}
                </p>
              </div>
            ) : (
              <ul className="space-y-3" aria-label="Items waiting to sync">
                {items.map(item => (
                  <QueueItemCard
                    key={item.submissionKey}
                    item={item}
                    isOnline={isOnline}
                    isGlobalSyncing={isSyncing}
                    onRetry={() => void retryItem(item.submissionKey)}
                    onRemove={() => void removeItem(item.submissionKey)}
                  />
                ))}
              </ul>
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function QueueItemCard({
  item,
  isOnline,
  isGlobalSyncing,
  onRetry,
  onRemove,
}: {
  item: OfflineQueueItem;
  isOnline: boolean;
  isGlobalSyncing: boolean;
  onRetry: () => void;
  onRemove: () => void;
}) {
  const photos = itemPhotoCount(item);
  const gps = formatGpsCoords(item.latitude, item.longitude);
  const timestamp = formatQueuedTimestamp(item.createdAt);
  const isItemSyncing = item.status === 'syncing';
  const statusBadge = isItemSyncing
    ? { label: 'Syncing', className: 'border-transparent bg-secondary text-secondary-foreground shadow-none' }
    : item.status === 'failed'
      ? { label: 'Didn’t sync', className: 'border-transparent bg-destructive-soft text-destructive shadow-none' }
      : { label: 'Waiting for signal', className: 'border-transparent bg-accent text-accent-foreground shadow-none' };

  return (
    <li className="rounded border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Badge className={KIND_BADGE_CLASSES[item.kind]}>{KIND_LABELS[item.kind]}</Badge>
        <Badge className={statusBadge.className}>
          {isItemSyncing ? (
            <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : item.status === 'failed' ? (
            <AlertCircle className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Clock className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
          )}
          {statusBadge.label}
        </Badge>
      </div>

      {item.complaintNumber && (
        <p className="mt-2 font-mono text-xs font-medium text-primary">Complaint {item.complaintNumber}</p>
      )}
      <p className="mt-1 break-words text-sm font-semibold text-foreground">{item.summary}</p>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {timestamp && <span>Saved {timestamp}</span>}
        {photos > 0 && (
          <span className="inline-flex items-center gap-1">
            <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
            {photos} {photos === 1 ? 'photo' : 'photos'}
          </span>
        )}
        {gps && (
          <span className="inline-flex items-center gap-1 font-mono">
            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
            {gps}
          </span>
        )}
      </div>

      {item.status === 'failed' && item.lastError && (
        <div role="alert" className="mt-3 rounded bg-destructive-soft px-3 py-2 text-xs text-destructive">
          <p className="font-medium">{item.lastError}</p>
          {item.attemptCount > 0 && (
            <p className="mt-0.5 text-destructive/85">
              Attempted {item.attemptCount} {item.attemptCount === 1 ? 'time' : 'times'}
            </p>
          )}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={!isOnline || isGlobalSyncing || isItemSyncing}
          onClick={onRetry}
          className="min-h-11 flex-1 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <RefreshCw className={`mr-2 h-4 w-4 ${isItemSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
          Try again
        </Button>

        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button
              type="button"
              variant="outline"
              disabled={isItemSyncing}
              className="min-h-11 px-3 text-sm font-medium text-destructive hover:bg-destructive-soft hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <Trash2 className="mr-1.5 h-4 w-4" aria-hidden="true" />
              Remove
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Remove this item?</AlertDialogTitle>
              <AlertDialogDescription>
                This unsynced {KIND_LABELS[item.kind].toLowerCase()} and any offline photos attached to it will be deleted from this device and will not be sent to the server.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="min-h-11">Keep item</AlertDialogCancel>
              <AlertDialogAction
                onClick={onRemove}
                className="min-h-11 bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                Remove item
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </li>
  );
}
