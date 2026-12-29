import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CopyX,
  ExternalLink,
  FileText,
  Loader2,
  Plus,
  RotateCcw,
  ShieldCheck,
  SkipForward,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { useUpload } from 'zitejs/upload';
import { Badge } from '@project/components/ui/badge';
import { Button } from '@project/components/ui/button';
import { DatePicker } from '@project/components/ui/date-picker';
import { Input } from '@project/components/ui/input';
import { Label } from '@project/components/ui/label';
import { Progress } from '@project/components/ui/progress';
import { Textarea } from '@project/components/ui/textarea';
import { checkExistingComplaintIds } from '../lib/batch-intake.functions';
import { generateSubmissionKey } from '../lib/offline-queue';
import type { BadgeTone } from '../lib/status';
import {
  ACCEPTED_BATCH_ACCEPT_ATTR,
  BATCH_COMPLAINT_TYPES,
  BATCH_LOCATION_TYPES,
  BATCH_METHODS_RECEIVED,
  MAX_BATCH_FILES,
  batchStatusLabel,
  classifyParsedPdfItem,
  createQueuedBatchItem,
  draftFieldsFromParsedPdf,
  isValidComplaintId,
  nextToCheck,
  uploadFileName,
  normalizeComplaintIdKey,
  reclassifyBatchQueue,
  restoreSkippedItem,
  summarizeBatchQueue,
  validateBatchFiles,
  type BatchDraftFields,
  type BatchQueueItem,
  type BatchQueueStatus,
  type ExistingComplaintMatch,
} from '../lib/batch-pdf-intake';
import { parseComplaintPdf } from '../lib/complaint-parser.functions';
import { buildCoveredFile, releasePrepared, type PreparedFile } from '../lib/redactComplaintPdf';
import { createComplaint } from '../lib/reports.functions';
import type { TeamMember } from '../lib/reports.types';
import { RedactionCheck, type FileCheck } from './RedactionCheck';

const DUPLICATE_CHECK_CHUNK_SIZE = 100;

type QueueFilter = 'all' | 'ready' | 'needs_review' | 'duplicate' | 'error' | 'done';

type BulkProgressState = {
  running: boolean;
  completed: number;
  total: number;
  created: number;
  duplicates: number;
  failed: number;
};

function todaySfIso(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());
}

function generatedComplaintId(): string {
  return `HHVC-${todaySfIso().replaceAll('-', '')}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
}

const dateFromIso = (value: string) => value ? new Date(`${value}T12:00:00`) : undefined;
const isoFromDate = (value?: Date) => value
  ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
  : '';

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// A pill only where the file needs someone: it failed, looks like a duplicate, or has to be checked.
function statusTone(status: BatchQueueStatus): BadgeTone {
  switch (status) {
    case 'error':
      return 'danger';
    case 'duplicate':
    case 'needs_review':
      return 'caution';
    case 'ready':
    case 'reviewing':
      return 'plain';
    case 'created':
    case 'queued':
    case 'skipped':
    default:
      return 'quiet';
  }
}

function pickNextActionableId(items: readonly BatchQueueItem[], afterId?: string): string | null {
  const actionable = (item: BatchQueueItem) =>
    item.status === 'ready'
    || item.status === 'needs_review'
    || item.status === 'error'
    || item.status === 'duplicate'
    || item.status === 'queued';

  if (afterId) {
    const startIdx = items.findIndex(item => item.id === afterId);
    if (startIdx >= 0) {
      const after = items.slice(startIdx + 1).find(actionable);
      if (after) return after.id;
    }
  }
  return items.find(actionable)?.id ?? items[0]?.id ?? null;
}

export function BatchPdfIntakeQueue({
  staff,
  currentUser,
  initialFiles,
  onInitialFilesConsumed,
  onComplaintsCreated,
  onUnfinished,
  onBack,
}: {
  staff: TeamMember[];
  currentUser: { id: string; name?: string | null; email: string };
  initialFiles?: File[] | null;
  onInitialFilesConsumed?: () => void;
  onComplaintsCreated?: (count: number) => void;
  /** Told whenever that changes, so leaving by the menu can ask first. Pass a stable function. */
  onUnfinished?: (unfinished: boolean) => void;
  /** `unfinished` is true while any file is still neither created nor skipped. */
  onBack: (unfinished: boolean) => void;
}) {
  const { upload } = useUpload();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const [items, setItems] = useState<BatchQueueItem[]>([]);
  const itemsRef = useRef<BatchQueueItem[]>([]);
  /** Files not uploaded yet. The uncovered pages live only here, in this tab. */
  const checksRef = useRef(new Map<string, FileCheck>());
  const [activeId, setActiveId] = useState<string | null>(null);
  const [existingInApp, setExistingInApp] = useState<Record<string, ExistingComplaintMatch>>({});
  const existingInAppRef = useRef<Record<string, ExistingComplaintMatch>>({});
  const [filter, setFilter] = useState<QueueFilter>('all');
  const [processingCount, setProcessingCount] = useState(0);
  const [checkingDuplicates, setCheckingDuplicates] = useState(false);
  const [savingItemId, setSavingItemId] = useState<string | null>(null);
  const [bulkProgress, setBulkProgress] = useState<BulkProgressState | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showOptionalFields, setShowOptionalFields] = useState(false);
  const consumedInitialRef = useRef<File[] | null>(null);

  const updateItems = (updater: (current: BatchQueueItem[]) => BatchQueueItem[]) => {
    setItems(current => {
      const next = updater(current);
      itemsRef.current = next;
      return next;
    });
  };

  const mergeExistingInApp = (matches: Record<string, ExistingComplaintMatch>) => {
    if (!Object.keys(matches).length) return;
    const merged = { ...existingInAppRef.current, ...matches };
    existingInAppRef.current = merged;
    setExistingInApp(merged);
    updateItems(current => reclassifyBatchQueue(current, merged));
  };

  // Revoke any local object URLs on unmount to avoid leaking memory for large batches.
  useEffect(() => {
    const checks = checksRef.current;
    return () => {
      for (const check of checks.values()) { check.closed = true; releasePrepared(check.prepared); }
      for (const item of itemsRef.current) {
        if (item.redactedBlobUrl) URL.revokeObjectURL(item.redactedBlobUrl);
      }
    };
  }, []);

  // Files not saved yet live only in this tab, so the browser asks before a reload or close loses them.
  const unfinished = items.some(item => item.status !== 'created' && item.status !== 'skipped');
  useEffect(() => {
    if (!unfinished) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unfinished]);

  useEffect(() => {
    onUnfinished?.(unfinished);
    return () => onUnfinished?.(false);
  }, [unfinished, onUnfinished]);

  const runDuplicateLookup = async (rawIds: string[]): Promise<Record<string, ExistingComplaintMatch>> => {
    const unique = Array.from(new Set(rawIds.map(id => id.trim()).filter(Boolean)));
    if (!unique.length) return {};
    setCheckingDuplicates(true);
    const combined: Record<string, ExistingComplaintMatch> = {};
    try {
      for (let i = 0; i < unique.length; i += DUPLICATE_CHECK_CHUNK_SIZE) {
        const chunk = unique.slice(i, i + DUPLICATE_CHECK_CHUNK_SIZE);
        const { existing } = await checkExistingComplaintIds({ data: { complaintIds: chunk } });
        Object.assign(combined, existing);
      }
      if (Object.keys(combined).length > 0) {
        mergeExistingInApp(combined);
      }
      return combined;
    } catch (error) {
      console.warn('Could not check existing Complaint IDs for batch intake.', error);
      return {};
    } finally {
      setCheckingDuplicates(false);
    }
  };

  /** Uploads a file staff have checked, then reads it. `prepared` is what they saw on screen. */
  const uploadChecked = async (itemId: string, prepared: PreparedFile) => {
    const check = checksRef.current.get(itemId);
    if (!check) return;
    const uploadName = uploadFileName(check.kind);
    // Off the check screen first, so nobody can edit, skip or send it again while it uploads.
    updateItems(current => current.map(item => (item.id === itemId ? { ...item, status: 'reviewing', errorMessage: null } : item)));
    const next = nextToCheck(itemsRef.current, itemId);
    if (next) setActiveId(next);
    setProcessingCount(count => count + 1);
    try { await uploadAndRead(itemId, prepared, uploadName); } finally { setProcessingCount(count => Math.max(0, count - 1)); }
  };

  const uploadAndRead = async (itemId: string, prepared: PreparedFile, uploadName: string) => {
    let previewDataUrl: string;
    let redactedBlobUrl: string;
    let redactedAttachment: { url: string; filename: string };
    try {
      const covered = await buildCoveredFile(prepared);
      const saved = await upload(covered.blob, uploadName);
      previewDataUrl = covered.previewDataUrl;
      redactedBlobUrl = URL.createObjectURL(covered.blob);
      redactedAttachment = { url: saved.url, filename: uploadName };
    } catch (error) {
      // Back to its check, boxes and all, so staff can try again.
      const message = error instanceof Error ? error.message : 'The file could not be uploaded. Try again.';
      updateItems(current => current.map(item => (item.id === itemId ? { ...item, status: 'queued', errorMessage: message } : item)));
      return;
    }
    checksRef.current.delete(itemId);
    releasePrepared(prepared);
    await readUploaded(itemId, redactedAttachment, previewDataUrl, redactedBlobUrl);
  };

  const failCheck = (itemId: string, message: string) => {
    checksRef.current.delete(itemId);
    updateItems(current => current.map(item => (item.id === itemId ? { ...item, status: 'error', errorMessage: message } : item)));
  };

  const readUploaded = async (itemId: string, redactedAttachment: { url: string; filename: string }, previewDataUrl: string, redactedBlobUrl: string) => {
    try {
      const parsed = await parseComplaintPdf({ data: { url: redactedAttachment.url } });
      const { draftFields, matchedInspectorId, extractedFieldCount, parsedDatedNotes } = draftFieldsFromParsedPdf(
        parsed,
        staff,
        todaySfIso(),
      );

      let latestExisting = existingInAppRef.current;
      const normalizedId = normalizeComplaintIdKey(draftFields.complaintId);
      if (normalizedId && !latestExisting[normalizedId]) {
        const hits = await runDuplicateLookup([draftFields.complaintId]);
        latestExisting = { ...existingInAppRef.current, ...hits };
      }

      updateItems(current => {
        const updated = current.map(item => {
          if (item.id !== itemId) return item;
          return {
            ...item,
            status: 'needs_review' as BatchQueueStatus,
            extractedFieldCount,
            matchedInspectorId,
            draftFields,
            parsedDatedNotes: parsedDatedNotes.map(entry => ({ ...entry, key: generateSubmissionKey() })),
            previewDataUrl,
            redactedBlobUrl,
            redactedAttachment,
            errorMessage: null,
          };
        });
        return reclassifyBatchQueue(updated, latestExisting);
      });
    } catch (error) {
      const message = error instanceof Error
        ? error.message
        : 'Could not read fields automatically. Review the redacted preview and enter the 4 required fields manually.';
      updateItems(current =>
        current.map(item =>
          item.id === itemId
            ? {
                ...item,
                status: 'error',
                previewDataUrl,
                redactedBlobUrl,
                redactedAttachment,
                errorMessage: message,
              }
            : item,
        ),
      );
    }
  };

  const enqueueFiles = (incomingFiles: File[]) => {
    if (!incomingFiles.length) return;
    const { accepted, rejected } = validateBatchFiles(incomingFiles, itemsRef.current.length);

    if (rejected.length > 0) {
      const firstReason = rejected[0]?.reason ?? 'Some files could not be added.';
      toast.error(
        rejected.length === 1
          ? `${rejected[0]?.fileName}: ${firstReason}`
          : `${rejected.length} files skipped. ${firstReason}`,
      );
    }
    if (!accepted.length) return;

    const queuedEntries = accepted.map(({ file, kind }) => ({
      file,
      kind,
      item: createQueuedBatchItem({
        id: crypto.randomUUID(),
        fileName: file.name,
        fileKind: kind,
        fileSizeBytes: file.size,
      }),
    }));

    for (const { item, file, kind } of queuedEntries) checksRef.current.set(item.id, { file, kind, prepared: null, seen: new Set() });
    updateItems(current => [...current, ...queuedEntries.map(entry => entry.item)]);
    setActiveId(current => current ?? queuedEntries[0]?.item.id ?? null);
  };

  useEffect(() => {
    if (initialFiles && initialFiles.length > 0 && consumedInitialRef.current !== initialFiles) {
      consumedInitialRef.current = initialFiles;
      enqueueFiles(initialFiles);
      onInitialFilesConsumed?.();
    }
  }, [initialFiles]); // eslint-disable-line react-hooks/exhaustive-deps

  const summary = useMemo(() => summarizeBatchQueue(items), [items]);
  const activeItem = useMemo(
    () => items.find(item => item.id === activeId) ?? items[0] ?? null,
    [items, activeId],
  );

  const visibleItems = useMemo(() => {
    if (filter === 'all') return items;
    if (filter === 'done') return items.filter(item => item.status === 'created' || item.status === 'skipped');
    return items.filter(item => item.status === filter);
  }, [items, filter]);

  const inspectorOptions = useMemo(() => {
    const hasCurrentUser = staff.some(member => member.id === currentUser.id);
    if (hasCurrentUser) return staff;
    return [
      { id: currentUser.id, name: currentUser.name || currentUser.email, email: currentUser.email },
      ...staff,
    ];
  }, [staff, currentUser]);

  const updateDraftField = <K extends keyof BatchDraftFields>(
    itemId: string,
    key: K,
    value: BatchDraftFields[K],
  ) => {
    updateItems(current => {
      const updated = current.map(item => {
        if (item.id !== itemId) return item;
        const nextDraft = { ...item.draftFields, [key]: value };
        // Editing a parse-failed item transitions it back into active review classification.
        const nextStatus = item.status === 'error' ? 'needs_review' : item.status;
        return {
          ...item,
          status: nextStatus,
          draftFields: nextDraft,
          ...(key === 'assignedInspectorId' ? { matchedInspectorId: String(value) || null } : {}),
        };
      });
      return reclassifyBatchQueue(updated, existingInAppRef.current);
    });
  };

  const updateDatedNote = (itemId: string, noteIndex: number, patch: { noteDate?: string; note?: string }) => {
    updateItems(current =>
      current.map(item => {
        if (item.id !== itemId) return item;
        const nextNotes = item.parsedDatedNotes.map((entry, idx) =>
          idx === noteIndex ? { ...entry, ...patch } : entry,
        );
        return { ...item, parsedDatedNotes: nextNotes };
      }),
    );
  };

  const addDatedNote = (itemId: string) => {
    updateItems(current =>
      current.map(item => {
        if (item.id !== itemId) return item;
        const defaultDate = item.draftFields.dateReceived || todaySfIso();
        return {
          ...item,
          parsedDatedNotes: [...item.parsedDatedNotes, { key: generateSubmissionKey(), noteDate: defaultDate, note: '' }],
        };
      }),
    );
  };

  const removeDatedNote = (itemId: string, noteIndex: number) => {
    updateItems(current =>
      current.map(item => {
        if (item.id !== itemId) return item;
        return {
          ...item,
          parsedDatedNotes: item.parsedDatedNotes.filter((_, idx) => idx !== noteIndex),
        };
      }),
    );
  };

  const setItemSkipped = (itemId: string, skipped: boolean) => {
    updateItems(current => {
      const updated = current.map(item => {
        if (item.id !== itemId) return item;
        if (item.status === 'created') return item;
        return skipped ? { ...item, status: 'skipped' as const } : restoreSkippedItem(item, checksRef.current.has(item.id));
      });
      return reclassifyBatchQueue(updated, existingInAppRef.current);
    });

    if (skipped) {
      const nextId = pickNextActionableId(
        itemsRef.current.map(item => (item.id === itemId ? { ...item, status: 'skipped' } : item)),
        itemId,
      );
      if (nextId && nextId !== itemId) setActiveId(nextId);
    }
  };

  const skipAllDuplicates = () => {
    const duplicateCount = itemsRef.current.filter(item => item.status === 'duplicate').length;
    if (!duplicateCount) return;
    updateItems(current =>
      reclassifyBatchQueue(
        current.map(item => (item.status === 'duplicate' ? { ...item, status: 'skipped' } : item)),
        existingInAppRef.current,
      ),
    );
    toast.success(`Skipped ${duplicateCount} duplicate file${duplicateCount === 1 ? '' : 's'}.`);
  };

  const saveOneComplaint = async (item: BatchQueueItem): Promise<{ ok: boolean; duplicate?: boolean }> => {
    const draft = item.draftFields;
    const validNotes = item.parsedDatedNotes
      .map(entry => ({ noteDate: entry.noteDate.trim(), note: entry.note.trim() }))
      .filter(entry => entry.note.length > 0);

    try {
      const created = await createComplaint({
        data: {
          complaintId: draft.complaintId.trim(),
          caseNumber: draft.caseNumber.trim() || undefined,
          locationId: draft.locationId.trim() || undefined,
          dateReceived: draft.dateReceived.trim() || undefined,
          dateClosed: draft.dateClosed.trim() || undefined,
          locationType: draft.locationType || undefined,
          complaintType: draft.complaintType || undefined,
          methodReceived: draft.methodReceived || undefined,
          address: draft.address.trim(),
          crossStreet: draft.crossStreet.trim() || undefined,
          unitNumber: draft.unitNumber.trim() || undefined,
          blockLot: draft.blockLot.trim() || undefined,
          zipCode: draft.zipCode.trim() || undefined,
          censusTract: draft.censusTract.trim() || undefined,
          latitude: draft.latitude,
          longitude: draft.longitude,
          facilityName: draft.facilityName.trim() || undefined,
          facilityWebsite: draft.facilityWebsite.trim() || undefined,
          facilityOwnership: draft.facilityOwnership.trim() || undefined,
          facilityContactName: draft.facilityContactName.trim() || undefined,
          facilityContactPhone: draft.facilityContactPhone.trim() || undefined,
          facilityContactEmail: draft.facilityContactEmail.trim() || undefined,
          complaintDetails: draft.complaintDetails.trim(),
          assignedInspectorId: draft.assignedInspectorId.trim() || undefined,
          sourceDocuments: item.redactedAttachment ? [item.redactedAttachment] : [],
          initialNotes: validNotes.length > 0 ? validNotes : undefined,
        },
      });

      const createdKey = normalizeComplaintIdKey(created.complaintId);
      const nextExisting: Record<string, ExistingComplaintMatch> = {
        ...existingInAppRef.current,
        ...(createdKey ? { [createdKey]: { recordId: created.id, complaintId: created.complaintId } } : {}),
      };
      existingInAppRef.current = nextExisting;
      setExistingInApp(nextExisting);

      updateItems(current =>
        reclassifyBatchQueue(
          current.map(entry =>
            entry.id === item.id
              ? {
                  ...entry,
                  status: 'created',
                  createdRecordId: created.id,
                  createdComplaintId: created.complaintId,
                  notesCreatedCount: validNotes.length,
                  errorMessage: null,
                }
              : entry,
          ),
          nextExisting,
        ),
      );
      return { ok: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not create this complaint.';
      if (/already used/i.test(message)) {
        await runDuplicateLookup([draft.complaintId]);
        return { ok: false, duplicate: true };
      }
      updateItems(current =>
        current.map(entry => (entry.id === item.id ? { ...entry, errorMessage: message } : entry)),
      );
      return { ok: false };
    }
  };

  /**
   * The date boxes keep text they can't read, so the date behind them is not the one on screen. Checked before saving,
   * and before anything that takes a box off the page, because its text and message would go with it.
   */
  const stoppedByBadDate = (within = '[data-batch-date]') => {
    const box = document.querySelector<HTMLInputElement>(`${within} input:invalid`);
    if (!box) return false;
    toast.error(box.validationMessage);
    box.focus();
    return true;
  };

  const handleCreateSingle = async (item: BatchQueueItem) => {
    if (stoppedByBadDate()) return;
    const check = classifyParsedPdfItem({
      draftFields: item.draftFields,
      parseFailed: false,
      existingInApp: existingInAppRef.current,
    });
    if (check.status !== 'ready') {
      toast.error(
        check.status === 'duplicate'
          ? `Complaint ID ${item.draftFields.complaintId} is already in the app.`
          : `Complete required fields first: ${check.missingRequired.join(', ')}.`,
      );
      return;
    }

    setSavingItemId(item.id);
    try {
      const result = await saveOneComplaint(item);
      if (result.ok) {
        onComplaintsCreated?.(1);
        toast.success(`Complaint ${item.draftFields.complaintId.trim()} created.`);
        const nextId = pickNextActionableId(itemsRef.current, item.id);
        if (nextId && nextId !== item.id) setActiveId(nextId);
      } else if (result.duplicate) {
        toast.error(`Complaint ID ${item.draftFields.complaintId.trim()} is already in the app.`);
      } else {
        toast.error('Could not create complaint. Check the item details and try again.');
      }
    } finally {
      setSavingItemId(null);
    }
  };

  const handleCreateAllReady = async () => {
    if (stoppedByBadDate()) return;
    const initialReady = itemsRef.current.filter(item => item.status === 'ready');
    if (!initialReady.length) return;

    // Refresh server duplicate check right before bulk creation.
    await runDuplicateLookup(initialReady.map(item => item.draftFields.complaintId));
    const readyToCreate = itemsRef.current.filter(item => item.status === 'ready');
    if (!readyToCreate.length) {
      toast.info('All ready items matched existing complaints in the app.');
      return;
    }

    setBulkProgress({
      running: true,
      completed: 0,
      total: readyToCreate.length,
      created: 0,
      duplicates: 0,
      failed: 0,
    });

    let created = 0;
    let duplicates = 0;
    let failed = 0;

    for (let i = 0; i < readyToCreate.length; i += 1) {
      const latestItem = itemsRef.current.find(entry => entry.id === readyToCreate[i]?.id);
      if (!latestItem || latestItem.status !== 'ready') {
        setBulkProgress(prev => (prev ? { ...prev, completed: i + 1 } : prev));
        continue;
      }
      const res = await saveOneComplaint(latestItem);
      if (res.ok) created += 1;
      else if (res.duplicate) duplicates += 1;
      else failed += 1;

      setBulkProgress({
        running: true,
        completed: i + 1,
        total: readyToCreate.length,
        created,
        duplicates,
        failed,
      });
    }

    setBulkProgress(prev => (prev ? { ...prev, running: false } : null));
    if (created > 0) onComplaintsCreated?.(created);

    const parts: string[] = [];
    if (created > 0) parts.push(`${created} created`);
    if (duplicates > 0) parts.push(`${duplicates} already in app`);
    if (failed > 0) parts.push(`${failed} failed`);
    if (created > 0) {
      toast.success(`Batch complete: ${parts.join(', ')}.`);
    } else {
      toast.warning(`Batch finished: ${parts.join(', ') || 'no complaints created'}.`);
    }

    const nextId = pickNextActionableId(itemsRef.current);
    // Don't pull staff out of a file they are checking.
    if (nextId) setActiveId(current => (itemsRef.current.some(item => item.id === current && item.status === 'queued') ? current : nextId));
  };

  const handleCheckActiveIdBlur = () => {
    if (!activeItem) return;
    const trimmed = activeItem.draftFields.complaintId.trim();
    if (!trimmed || !isValidComplaintId(trimmed)) return;
    const key = normalizeComplaintIdKey(trimmed);
    if (existingInAppRef.current[key]) return;
    void runDuplicateLookup([trimmed]);
  };

  const isBusy = Boolean(bulkProgress?.running);
  const canAddMore = items.length < MAX_BATCH_FILES;
  const selectClass = 'h-11 w-full rounded-md border border-input bg-background px-3 text-base sm:text-sm';

  return (
    <div className="space-y-6">
      {/* Upload dropzone + privacy notice */}
      <section className="rounded-lg border bg-card p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl space-y-1.5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <h2 className="text-lg font-semibold text-foreground">Batch PDF and camera scan intake</h2>
            </div>
            <p className="text-sm text-muted-foreground">
              Upload up to {MAX_BATCH_FILES} EH Complaint Form PDFs or phone camera photos (20 MB each). The app
              covers the complainant’s details on your device, and you check every page before it uploads. For paper
              photos, cover those details before you take the picture.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-11"
              disabled={!canAddMore || isBusy}
              onClick={() => cameraInputRef.current?.click()}
            >
              <Camera className="mr-2 h-4 w-4" aria-hidden="true" />
              Take photo
            </Button>
            <Button
              type="button"
              className="h-11"
              disabled={!canAddMore || isBusy}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="mr-2 h-4 w-4" aria-hidden="true" />
              {items.length > 0 ? 'Add more files' : 'Choose PDFs or photos'}
            </Button>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          accept={ACCEPTED_BATCH_ACCEPT_ATTR}
          multiple
          disabled={!canAddMore || isBusy}
          onChange={event => {
            const list = event.target.files ? Array.from(event.target.files) : [];
            event.currentTarget.value = '';
            enqueueFiles(list);
          }}
        />
        <input
          ref={cameraInputRef}
          type="file"
          className="hidden"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          disabled={!canAddMore || isBusy}
          onChange={event => {
            const list = event.target.files ? Array.from(event.target.files) : [];
            event.currentTarget.value = '';
            enqueueFiles(list);
          }}
        />

        <div
          onDragOver={event => {
            event.preventDefault();
            if (canAddMore && !isBusy) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={event => {
            event.preventDefault();
            setIsDragging(false);
            if (!canAddMore || isBusy) return;
            const dropped = Array.from(event.dataTransfer.files ?? []);
            enqueueFiles(dropped);
          }}
          className={`mt-4 flex flex-col items-center justify-center gap-2 rounded-md border border-dashed px-4 py-6 text-center transition-colors ${
            isDragging ? 'border-primary bg-secondary' : 'border-input bg-background'
          }`}
        >
          <Upload className="h-5 w-5 text-primary" aria-hidden="true" />
          <p className="text-sm font-medium text-foreground">
            {canAddMore
              ? 'Drop complaint PDFs or form photos here, or use the buttons above'
              : `Batch limit reached (${MAX_BATCH_FILES} files)`}
          </p>
          <p className="text-xs text-muted-foreground">
            PDF, JPG, PNG, or WebP · Up to 20 MB each · {items.length} of {MAX_BATCH_FILES} added
          </p>
        </div>

        {(processingCount > 0 || checkingDuplicates) && (
          <p aria-live="polite" className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />
            {processingCount > 0
              ? `Uploading and reading ${processingCount} file${processingCount === 1 ? '' : 's'}. Keep this tab open.`
              : 'Checking Complaint IDs against existing records...'}
          </p>
        )}
      </section>

      {/* Live queue summary bar + bulk action */}
      {items.length > 0 && (
        <section className="rounded-lg border bg-card p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <p aria-live="polite" className="text-base font-semibold text-foreground">
                {summary.created} created · {summary.skipped} skipped · {summary.ready} ready
              </p>
              <p className="text-xs text-muted-foreground">
                {summary.total} file{summary.total === 1 ? '' : 's'} total
                {summary.needsReview > 0 ? ` · ${summary.needsReview} needs review` : ''}
                {summary.duplicate > 0 ? ` · ${summary.duplicate} duplicate` : ''}
                {summary.error > 0 ? ` · ${summary.error} couldn't read` : ''}
                {summary.queued > 0 ? ` · ${summary.queued} to check before upload` : ''}
                {summary.reviewing > 0 ? ` · ${summary.reviewing} uploading` : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {summary.duplicate > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-11"
                  disabled={isBusy}
                  onClick={skipAllDuplicates}
                >
                  <CopyX className="mr-2 h-4 w-4" aria-hidden="true" />
                  Skip {summary.duplicate} duplicate{summary.duplicate === 1 ? '' : 's'}
                </Button>
              )}
              <Button
                type="button"
                className="h-11"
                disabled={summary.ready === 0 || isBusy || processingCount > 0 || savingItemId !== null}
                onClick={() => void handleCreateAllReady()}
              >
                {bulkProgress?.running ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                    Creating {bulkProgress.completed} of {bulkProgress.total}...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="mr-2 h-4 w-4" aria-hidden="true" />
                    Create all ready ({summary.ready})
                  </>
                )}
              </Button>
            </div>
          </div>

          {bulkProgress && (
            <div className="mt-4 space-y-2 border-t pt-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  {bulkProgress.running
                    ? `Creating ready complaints (${bulkProgress.completed} of ${bulkProgress.total})...`
                    : `Bulk creation finished: ${bulkProgress.created} created${bulkProgress.duplicates ? `, ${bulkProgress.duplicates} duplicate` : ''}${bulkProgress.failed ? `, ${bulkProgress.failed} failed` : ''}`}
                </span>
                <span>{Math.round((bulkProgress.completed / Math.max(1, bulkProgress.total)) * 100)}%</span>
              </div>
              <Progress value={(bulkProgress.completed / Math.max(1, bulkProgress.total)) * 100} />
            </div>
          )}
        </section>
      )}

      {/* Workspace: Queue list + side-by-side preview & editable review panel */}
      {items.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[350px_minmax(0,1fr)]">
          {/* Queue sidebar */}
          <aside className="flex flex-col rounded-lg border bg-card shadow-sm">
            <div className="border-b p-3 sm:p-4">
              <h3 className="text-base font-semibold text-foreground">Files in this batch</h3>
              <div className="mt-2.5 flex flex-wrap gap-1.5" role="group" aria-label="Filter files in this batch">
                {(
                  [
                    { key: 'all', label: `All (${summary.total})` },
                    { key: 'ready', label: `Ready (${summary.ready})` },
                    { key: 'needs_review', label: `Review (${summary.needsReview})` },
                    { key: 'duplicate', label: `Dup (${summary.duplicate})` },
                    { key: 'error', label: `Error (${summary.error})` },
                    { key: 'done', label: `Done (${summary.created + summary.skipped})` },
                  ] as const
                ).map(tab => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setFilter(tab.key)}
                    className={`min-h-9 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                      filter === tab.key
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <ul className="max-h-[680px] divide-y overflow-y-auto">
              {visibleItems.length === 0 ? (
                <li className="p-4 text-sm text-muted-foreground">No files match this filter.</li>
              ) : (
                visibleItems.map(item => {
                  const isActive = activeItem?.id === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        aria-current={isActive ? 'true' : undefined}
                        onClick={() => { if (isActive || !stoppedByBadDate()) setActiveId(item.id); }}
                        className={`flex min-h-16 w-full flex-col gap-1.5 px-3.5 py-3 text-left transition-colors ${
                          isActive ? 'bg-secondary' : 'bg-card hover:bg-muted/50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="flex min-w-0 items-center gap-2">
                            {item.fileKind === 'image' ? (
                              <Camera className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                            ) : (
                              <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                            )}
                            <span className="truncate text-sm font-medium text-foreground">{item.fileName}</span>
                          </span>
                          <Badge tone={statusTone(item.status)} className="shrink-0">
                            {item.status === 'reviewing' && (
                              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                            )}
                            {batchStatusLabel(item)}
                          </Badge>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                          <span className="truncate font-mono">
                            {item.draftFields.complaintId || 'No ID parsed'}
                          </span>
                          <span className="truncate">
                            {item.draftFields.address || formatBytes(item.fileSizeBytes)}
                          </span>
                        </div>
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </aside>

          {/* Active item side-by-side review panel */}
          {activeItem && (
            <section className="space-y-5 rounded-lg border bg-card p-4 shadow-sm sm:p-6">
              {/* Item header */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-lg font-semibold text-foreground">{activeItem.fileName}</h3>
                    <Badge tone={statusTone(activeItem.status)}>{batchStatusLabel(activeItem)}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {activeItem.fileKind === 'pdf' ? 'PDF form' : 'Camera scan'} · {formatBytes(activeItem.fileSizeBytes)}
                    {activeItem.parsedDatedNotes.length > 0
                      ? ` · ${activeItem.parsedDatedNotes.length} dated note${activeItem.parsedDatedNotes.length === 1 ? '' : 's'} parsed`
                      : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {activeItem.status === 'skipped' ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11"
                      onClick={() => setItemSkipped(activeItem.id, false)}
                    >
                      <RotateCcw className="mr-2 h-4 w-4" aria-hidden="true" />
                      Restore to review
                    </Button>
                  ) : activeItem.status !== 'created' && activeItem.status !== 'reviewing' ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11"
                      disabled={savingItemId === activeItem.id || isBusy}
                      onClick={() => setItemSkipped(activeItem.id, true)}
                    >
                      <SkipForward className="mr-2 h-4 w-4" aria-hidden="true" />
                      Skip file
                    </Button>
                  ) : null}
                </div>
              </div>

              {/* Contextual status banners */}
              {activeItem.status === 'created' && activeItem.createdRecordId && (
                <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-success-soft p-3.5 text-sm text-success">
                  <p className="flex items-center gap-2 font-medium">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Complaint {activeItem.createdComplaintId} created
                    {activeItem.notesCreatedCount > 0
                      ? ` with ${activeItem.notesCreatedCount} dated note${activeItem.notesCreatedCount === 1 ? '' : 's'}`
                      : ''}
                    .
                  </p>
                  <Link
                    to="/complaints/$id"
                    params={{ id: activeItem.createdRecordId }}
                    className="inline-flex min-h-11 items-center gap-1 font-medium text-link underline underline-offset-2 sm:min-h-0"
                  >
                    Open complaint
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              )}

              {activeItem.status === 'duplicate' && (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-secondary p-3.5 text-sm text-secondary-foreground">
                  <p className="flex items-start gap-2 font-medium">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {activeItem.duplicateSource === 'batch'
                        ? `Complaint ID ${activeItem.duplicateComplaintId} already appears earlier in this batch. Skip this duplicate or update the ID.`
                        : `Complaint ID ${activeItem.duplicateComplaintId} is already in the app. Skip this file or enter a different Complaint ID.`}
                    </span>
                  </p>
                  {activeItem.duplicateRecordId && (
                    <Link
                      to="/complaints/$id"
                      params={{ id: activeItem.duplicateRecordId }}
                      className="inline-flex min-h-11 items-center gap-1 font-medium text-link underline underline-offset-2 sm:min-h-0"
                    >
                      View existing
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  )}
                </div>
              )}

              {activeItem.status === 'error' && (
                <div role="alert" className="rounded-md bg-destructive-soft p-3.5 text-sm text-destructive">
                  <p className="flex items-start gap-2 font-medium">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{activeItem.errorMessage || 'Could not read this file automatically.'}</span>
                  </p>
                  {activeItem.redactedAttachment && (
                    <p className="mt-1 pl-6 text-xs">
                      The redacted document is attached below. Enter the 4 required fields to create this complaint, or skip this file.
                    </p>
                  )}
                </div>
              )}

              {activeItem.status === 'needs_review' && activeItem.missingRequired.length > 0 && (
                <div role="status" className="rounded-md bg-warning p-3.5 text-sm text-warning-foreground">
                  <p className="flex items-start gap-2 font-medium">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Missing required fields: {activeItem.missingRequired.join(', ')}.</span>
                  </p>
                  {activeItem.draftFields.parsedInspectorName && !activeItem.draftFields.assignedInspectorId && (
                    <p className="mt-1 pl-6 text-xs">
                      Form listed inspector &ldquo;{activeItem.draftFields.parsedInspectorName}&rdquo;, which did not match a signed-up account. Pick the inspector below.
                    </p>
                  )}
                </div>
              )}

              {activeItem.errorMessage && activeItem.status !== 'error' && (
                <div role="alert" className="rounded-md bg-destructive-soft p-3 text-sm text-destructive">
                  {activeItem.errorMessage}
                </div>
              )}

              {/* Side-by-side preview + editable form */}
              {activeItem.status === 'queued' && checksRef.current.has(activeItem.id) ? (
                <RedactionCheck
                  key={activeItem.id}
                  check={checksRef.current.get(activeItem.id)!}
                  fileName={activeItem.fileName}
                  onApprove={prepared => uploadChecked(activeItem.id, prepared)}
                  onFailed={message => failCheck(activeItem.id, message)}
                />
              ) : activeItem.status === 'reviewing' ? (
                <div className="flex min-h-64 flex-col items-center justify-center gap-3 rounded-md border bg-muted/40 p-8 text-center">
                  <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden="true" />
                  <p className="text-sm font-medium text-foreground">Uploading and reading the form...</p>
                </div>
              ) : (
                <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
                  {/* Left: Redacted preview */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                        <ShieldCheck className="h-4 w-4 text-success" aria-hidden="true" />
                        Redacted page preview
                      </span>
                      {(activeItem.redactedBlobUrl || activeItem.redactedAttachment?.url) && (
                        <a
                          href={activeItem.redactedBlobUrl || activeItem.redactedAttachment?.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-sm font-medium text-link underline underline-offset-2"
                        >
                          Open full document
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      )}
                    </div>

                    {activeItem.previewDataUrl ? (
                      <div className="overflow-hidden rounded-md border bg-muted/30">
                        <img
                          src={activeItem.previewDataUrl}
                          alt={`Redacted preview of ${activeItem.fileName}`}
                          className="max-h-[680px] w-full object-contain"
                        />
                      </div>
                    ) : (
                      <div className="flex min-h-64 flex-col items-center justify-center gap-2 rounded-md border bg-muted/30 p-6 text-center text-sm text-muted-foreground">
                        <FileText className="h-6 w-6" aria-hidden="true" />
                        <p className="font-medium text-foreground">No preview available</p>
                        <p className="max-w-xs text-xs">
                          This file couldn’t be opened on your device, so it was not uploaded.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Right: Editable extracted fields */}
                  <div className="space-y-5">
                    <fieldset
                      disabled={activeItem.status === 'created' || activeItem.status === 'skipped' || savingItemId === activeItem.id || isBusy}
                      className="space-y-4"
                    >
                      <div className="space-y-3">
                        <h4 className="text-sm font-semibold text-foreground">Required fields</h4>

                        {/* Complaint ID */}
                        <div className="space-y-1.5">
                          <Label htmlFor="batch-complaint-id">Complaint ID *</Label>
                          <div className="flex flex-col gap-2 sm:flex-row">
                            <Input
                              id="batch-complaint-id"
                              value={activeItem.draftFields.complaintId}
                              onChange={event => updateDraftField(activeItem.id, 'complaintId', event.target.value)}
                              onBlur={handleCheckActiveIdBlur}
                              placeholder="e.g. 420151 or 9-112569"
                              autoComplete="off"
                              spellCheck={false}
                              className="h-11 flex-1 font-mono text-base sm:text-sm"
                            />
                            <Button
                              type="button"
                              variant="outline"
                              className="h-11 shrink-0"
                              onClick={() => updateDraftField(activeItem.id, 'complaintId', generatedComplaintId())}
                            >
                              Generate ID
                            </Button>
                          </div>
                          {activeItem.missingRequired.includes('Complaint ID') && (
                            <p className="text-xs text-destructive">
                              Enter a valid Complaint ID (letters, numbers, and hyphens only).
                            </p>
                          )}
                        </div>

                        {/* Address */}
                        <div className="space-y-1.5">
                          <Label htmlFor="batch-address">Address or intersection *</Label>
                          <Input
                            id="batch-address"
                            value={activeItem.draftFields.address}
                            onChange={event => updateDraftField(activeItem.id, 'address', event.target.value)}
                            placeholder="Street address or cross streets"
                            className="h-11 text-base sm:text-sm"
                          />
                          {activeItem.missingRequired.includes('Address') && (
                            <p className="text-xs text-destructive">Enter the complaint address or intersection.</p>
                          )}
                        </div>

                        {/* Assigned Inspector */}
                        <div className="space-y-1.5">
                          <Label htmlFor="batch-inspector">Assigned inspector *</Label>
                          <select
                            id="batch-inspector"
                            value={activeItem.draftFields.assignedInspectorId}
                            onChange={event => updateDraftField(activeItem.id, 'assignedInspectorId', event.target.value)}
                            className={selectClass}
                          >
                            <option value="">Select assigned inspector</option>
                            {inspectorOptions.map(member => (
                              <option key={member.id} value={member.id}>
                                {member.name || member.email}
                                {member.id === currentUser.id ? ' (Me)' : ''}
                              </option>
                            ))}
                          </select>
                          {activeItem.draftFields.parsedInspectorName && !activeItem.draftFields.assignedInspectorId && (
                            <p className="text-xs text-warning-foreground">
                              Parsed from form: &ldquo;{activeItem.draftFields.parsedInspectorName}&rdquo; (no matching account).
                            </p>
                          )}
                          {activeItem.missingRequired.includes('Assigned Inspector') && (
                            <p className="text-xs text-destructive">Choose an inspector before creating.</p>
                          )}
                        </div>

                        {/* Complaint Details */}
                        <div className="space-y-1.5">
                          <Label htmlFor="batch-details">Complaint details *</Label>
                          <Textarea
                            id="batch-details"
                            rows={4}
                            value={activeItem.draftFields.complaintDetails}
                            onChange={event => updateDraftField(activeItem.id, 'complaintDetails', event.target.value)}
                            placeholder="Complaint description without complainant name or contact info"
                            className="text-base sm:text-sm"
                          />
                          {activeItem.missingRequired.includes('Complaint Details') && (
                            <p className="text-xs text-destructive">Enter the complaint details.</p>
                          )}
                        </div>
                      </div>

                      {/* Optional fields toggle */}
                      <div className="rounded-md border bg-background p-3.5">
                        <button
                          type="button"
                          onClick={() => { if (!showOptionalFields || !stoppedByBadDate('[data-optional-fields] [data-batch-date]')) setShowOptionalFields(open => !open); }}
                          className="flex min-h-9 w-full items-center justify-between text-left text-sm font-semibold text-foreground"
                        >
                          <span>Optional form fields (311 #, dates, location, facility)</span>
                          {showOptionalFields ? (
                            <ChevronUp className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                          )}
                        </button>

                        {showOptionalFields && (
                          <div data-optional-fields className="mt-4 grid gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                              <Label htmlFor="batch-case-number">311 Case #</Label>
                              <Input
                                id="batch-case-number"
                                value={activeItem.draftFields.caseNumber}
                                onChange={event => updateDraftField(activeItem.id, 'caseNumber', event.target.value)}
                                className="h-11 text-base sm:text-sm"
                              />
                            </div>
                            <div className="space-y-1.5">
                              <Label htmlFor="batch-location-id">Location ID</Label>
                              <Input
                                id="batch-location-id"
                                value={activeItem.draftFields.locationId}
                                onChange={event => updateDraftField(activeItem.id, 'locationId', event.target.value)}
                                className="h-11 text-base sm:text-sm"
                              />
                            </div>
                            <div role="group" data-batch-date aria-labelledby="batch-date-received" className="space-y-1.5">
                              <Label id="batch-date-received">Date received</Label>
                              <DatePicker
                                key={activeItem.id}
                                value={dateFromIso(activeItem.draftFields.dateReceived)}
                                onChange={date => updateDraftField(activeItem.id, 'dateReceived', isoFromDate(date))}
                                className="h-11 text-base sm:text-sm"
                              />
                            </div>
                            <div role="group" data-batch-date aria-labelledby="batch-date-closed" className="space-y-1.5">
                              <Label id="batch-date-closed">Date closed (sets Closed)</Label>
                              <DatePicker
                                key={activeItem.id}
                                value={dateFromIso(activeItem.draftFields.dateClosed)}
                                onChange={date => updateDraftField(activeItem.id, 'dateClosed', isoFromDate(date))}
                                className="h-11 text-base sm:text-sm"
                              />
                            </div>
                            <div className="space-y-1.5">
                              <Label htmlFor="batch-location-type">Location type</Label>
                              <select
                                id="batch-location-type"
                                value={activeItem.draftFields.locationType}
                                onChange={event =>
                                  updateDraftField(
                                    activeItem.id,
                                    'locationType',
                                    event.target.value as BatchDraftFields['locationType'],
                                  )
                                }
                                className={selectClass}
                              >
                                <option value="">Leave blank</option>
                                {BATCH_LOCATION_TYPES.map(choice => (
                                  <option key={choice} value={choice}>{choice}</option>
                                ))}
                              </select>
                            </div>
                            <div className="space-y-1.5">
                              <Label htmlFor="batch-complaint-type">Complaint type</Label>
                              <select
                                id="batch-complaint-type"
                                value={activeItem.draftFields.complaintType}
                                onChange={event =>
                                  updateDraftField(
                                    activeItem.id,
                                    'complaintType',
                                    event.target.value as BatchDraftFields['complaintType'],
                                  )
                                }
                                className={selectClass}
                              >
                                <option value="">Leave blank</option>
                                {BATCH_COMPLAINT_TYPES.map(choice => (
                                  <option key={choice} value={choice}>{choice}</option>
                                ))}
                              </select>
                            </div>
                            <div className="space-y-1.5">
                              <Label htmlFor="batch-method">Method received</Label>
                              <select
                                id="batch-method"
                                value={activeItem.draftFields.methodReceived}
                                onChange={event =>
                                  updateDraftField(
                                    activeItem.id,
                                    'methodReceived',
                                    event.target.value as BatchDraftFields['methodReceived'],
                                  )
                                }
                                className={selectClass}
                              >
                                <option value="">Leave blank</option>
                                {BATCH_METHODS_RECEIVED.map(choice => (
                                  <option key={choice} value={choice}>{choice}</option>
                                ))}
                              </select>
                            </div>
                            <div className="space-y-1.5">
                              <Label htmlFor="batch-zip">ZIP code</Label>
                              <Input
                                id="batch-zip"
                                value={activeItem.draftFields.zipCode}
                                onChange={event => updateDraftField(activeItem.id, 'zipCode', event.target.value)}
                                placeholder="94103"
                                className="h-11 text-base sm:text-sm"
                              />
                            </div>
                            <div className="space-y-1.5">
                              <Label htmlFor="batch-cross-street">Cross street</Label>
                              <Input
                                id="batch-cross-street"
                                value={activeItem.draftFields.crossStreet}
                                onChange={event => updateDraftField(activeItem.id, 'crossStreet', event.target.value)}
                                className="h-11 text-base sm:text-sm"
                              />
                            </div>
                            <div className="space-y-1.5">
                              <Label htmlFor="batch-unit">Unit #</Label>
                              <Input
                                id="batch-unit"
                                value={activeItem.draftFields.unitNumber}
                                onChange={event => updateDraftField(activeItem.id, 'unitNumber', event.target.value)}
                                className="h-11 text-base sm:text-sm"
                              />
                            </div>
                            <div className="space-y-1.5">
                              <Label htmlFor="batch-block-lot">Block / lot</Label>
                              <Input
                                id="batch-block-lot"
                                value={activeItem.draftFields.blockLot}
                                onChange={event => updateDraftField(activeItem.id, 'blockLot', event.target.value)}
                                className="h-11 text-base sm:text-sm"
                              />
                            </div>
                            <div className="space-y-1.5">
                              <Label htmlFor="batch-facility-name">Facility / business name</Label>
                              <Input
                                id="batch-facility-name"
                                value={activeItem.draftFields.facilityName}
                                onChange={event => updateDraftField(activeItem.id, 'facilityName', event.target.value)}
                                className="h-11 text-base sm:text-sm"
                              />
                            </div>
                            <div className="space-y-1.5">
                              <Label htmlFor="batch-facility-owner">Facility ownership</Label>
                              <Input
                                id="batch-facility-owner"
                                value={activeItem.draftFields.facilityOwnership}
                                onChange={event => updateDraftField(activeItem.id, 'facilityOwnership', event.target.value)}
                                className="h-11 text-base sm:text-sm"
                              />
                            </div>
                            <div className="space-y-1.5">
                              <Label htmlFor="batch-facility-contact">Facility contact</Label>
                              <Input
                                id="batch-facility-contact"
                                value={activeItem.draftFields.facilityContactName}
                                onChange={event => updateDraftField(activeItem.id, 'facilityContactName', event.target.value)}
                                className="h-11 text-base sm:text-sm"
                              />
                            </div>
                            <div className="space-y-1.5">
                              <Label htmlFor="batch-facility-phone">Contact phone</Label>
                              <Input
                                id="batch-facility-phone"
                                type="tel"
                                value={activeItem.draftFields.facilityContactPhone}
                                onChange={event => updateDraftField(activeItem.id, 'facilityContactPhone', event.target.value)}
                                className="h-11 text-base sm:text-sm"
                              />
                            </div>
                            <div className="space-y-1.5">
                              <Label htmlFor="batch-facility-email">Contact email</Label>
                              <Input
                                id="batch-facility-email"
                                type="email"
                                value={activeItem.draftFields.facilityContactEmail}
                                onChange={event => updateDraftField(activeItem.id, 'facilityContactEmail', event.target.value)}
                                className="h-11 text-base sm:text-sm"
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Parsed Dated Notes */}
                      <div className="space-y-3 rounded-md border bg-background p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <h4 className="text-sm font-semibold text-foreground">
                              Dated Complaint Notes ({activeItem.parsedDatedNotes.length})
                            </h4>
                            <p className="text-xs text-muted-foreground">
                              Each entry saves as its own dated note on the complaint.
                            </p>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-9"
                            onClick={() => addDatedNote(activeItem.id)}
                          >
                            <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                            Add note
                          </Button>
                        </div>

                        {activeItem.parsedDatedNotes.length > 0 && (
                          <div className="space-y-3">
                            {activeItem.parsedDatedNotes.map((entry, idx) => (
                              <div key={entry.key ?? `${activeItem.id}-note-${idx}`} className="space-y-2 rounded-md border bg-card p-3">
                                <div className="flex items-center justify-between gap-2">
                                  <div role="group" data-batch-date aria-label={`Note ${idx + 1} date`} className="w-44">
                                    <DatePicker
                                      value={dateFromIso(entry.noteDate)}
                                      onChange={date => updateDatedNote(activeItem.id, idx, { noteDate: isoFromDate(date) })}
                                      className="h-10 text-sm"
                                    />
                                  </div>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-9 text-destructive hover:text-destructive"
                                    onClick={() => removeDatedNote(activeItem.id, idx)}
                                    aria-label={`Remove note ${idx + 1}`}
                                  >
                                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                                  </Button>
                                </div>
                                <Textarea
                                  rows={2}
                                  aria-label={`Note ${idx + 1} text`}
                                  value={entry.note}
                                  onChange={event => updateDatedNote(activeItem.id, idx, { note: event.target.value })}
                                  placeholder="Visit or follow-up note"
                                  className="text-sm"
                                />
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </fieldset>

                    {/* Item action bar */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
                      <Button type="button" variant="outline" className="h-11" onClick={() => onBack(unfinished)}>
                        Done / Back to complaints
                      </Button>
                      <div className="flex flex-wrap items-center gap-2">
                        {activeItem.status !== 'created' && activeItem.status !== 'skipped' && (
                          <Button
                            type="button"
                            className="h-11 min-w-40"
                            disabled={
                              activeItem.status !== 'ready'
                              || savingItemId === activeItem.id
                              || isBusy
                            }
                            onClick={() => void handleCreateSingle(activeItem)}
                          >
                            {savingItemId === activeItem.id ? (
                              <>
                                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                                Creating...
                              </>
                            ) : (
                              'Create complaint'
                            )}
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
