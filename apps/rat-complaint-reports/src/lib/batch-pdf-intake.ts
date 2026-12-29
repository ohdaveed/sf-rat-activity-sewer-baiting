import {
  cleanAddressValue,
  cleanImportedText,
  extractSfZip,
  normalizeMethodReceived,
  parseFlexibleDate,
  splitDatedComplaintNotes,
} from './complaints-csv';
import type { AttachmentRef, TeamMember } from './reports.types';

export const MAX_BATCH_FILES = 50;
export const MAX_BATCH_FILE_BYTES = 20 * 1024 * 1024; // 20 MB per file

export const ACCEPTED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const ACCEPTED_BATCH_ACCEPT_ATTR = 'application/pdf,.pdf,image/jpeg,.jpg,.jpeg,image/png,.png,image/webp,.webp';

export const BATCH_LOCATION_TYPES = [
  'Residential',
  'Business',
  'Park',
  'City Owned Property',
  'Street / Sidewalk',
  'Other',
] as const;
export type BatchLocationType = (typeof BATCH_LOCATION_TYPES)[number];

export const BATCH_COMPLAINT_TYPES = ['Rats', 'Mice', 'Other pest'] as const;
export type BatchComplaintType = (typeof BATCH_COMPLAINT_TYPES)[number];

export const BATCH_METHODS_RECEIVED = ['311', 'Phone', 'Email', 'Walk-in', 'Referral'] as const;
export type BatchMethodReceived = (typeof BATCH_METHODS_RECEIVED)[number];

export type BatchQueueStatus =
  | 'queued'
  | 'reviewing'
  | 'ready'
  | 'duplicate'
  | 'needs_review'
  | 'error'
  | 'created'
  | 'skipped';

export type RequiredBatchField =
  | 'Complaint ID'
  | 'Address'
  | 'Assigned Inspector'
  | 'Complaint Details';

export type BatchFileKind = 'pdf' | 'image';

export type ParsedPdfDatedNote = {
  /** Tells notes apart on the page, so removing one takes its own date box away. Never saved. */
  key?: string;
  noteDate: string;
  note: string;
};

export type BatchDraftFields = {
  complaintId: string;
  caseNumber: string;
  locationId: string;
  dateReceived: string;
  dateClosed: string;
  locationType: '' | BatchLocationType;
  complaintType: '' | BatchComplaintType;
  methodReceived: '' | BatchMethodReceived;
  address: string;
  crossStreet: string;
  unitNumber: string;
  blockLot: string;
  zipCode: string;
  censusTract: string;
  latitude?: number;
  longitude?: number;
  facilityName: string;
  facilityWebsite: string;
  facilityOwnership: string;
  facilityContactName: string;
  facilityContactPhone: string;
  facilityContactEmail: string;
  complaintDetails: string;
  assignedInspectorId: string;
  /** Raw inspector text extracted from the form, kept for review guidance when unmatched. */
  parsedInspectorName: string;
};

/**
 * Structured non-PII complaint fields returned by the PDF/scan parser.
 * Complainant identity and contact details are intentionally excluded.
 */
export type ParsedPdfPayload = {
  complaintId?: string | null;
  caseNumber?: string | null;
  locationId?: string | null;
  dateReceived?: string | null;
  dateClosed?: string | null;
  locationType?: string | null;
  complaintType?: string | null;
  methodReceived?: string | null;
  address?: string | null;
  crossStreet?: string | null;
  unitNumber?: string | null;
  blockLot?: string | null;
  zipCode?: string | null;
  facilityName?: string | null;
  facilityOwnership?: string | null;
  facilityContactName?: string | null;
  facilityContactPhone?: string | null;
  facilityContactEmail?: string | null;
  assignedInspector?: string | null;
  complaintDetails?: string | null;
  complaintNotes?: string | null;
};

export type ExistingComplaintMatch = {
  recordId: string;
  complaintId: string;
};

export type BatchQueueItem = {
  id: string;
  fileName: string;
  fileKind: BatchFileKind;
  fileSizeBytes: number;
  status: BatchQueueStatus;
  extractedFieldCount: number;
  missingRequired: RequiredBatchField[];
  matchedInspectorId: string | null;
  duplicateComplaintId: string | null;
  duplicateRecordId: string | null;
  duplicateSource: 'app' | 'batch' | null;
  draftFields: BatchDraftFields;
  parsedDatedNotes: ParsedPdfDatedNote[];
  previewDataUrl: string | null;
  redactedBlobUrl: string | null;
  redactedAttachment: AttachmentRef | null;
  errorMessage: string | null;
  createdRecordId: string | null;
  createdComplaintId: string | null;
  notesCreatedCount: number;
};

export type BatchQueueSummary = {
  total: number;
  queued: number;
  reviewing: number;
  ready: number;
  duplicate: number;
  needsReview: number;
  error: number;
  created: number;
  skipped: number;
  remaining: number;
  readyIds: string[];
};

const COMPLAINT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9-]{0,39}$/;

export function normalizeComplaintIdKey(value: string): string {
  return value.trim().toUpperCase();
}

export function isValidComplaintId(value: string): boolean {
  return COMPLAINT_ID_RE.test(value.trim());
}

export function detectBatchFileKind(file: { name: string; type: string }): BatchFileKind | null {
  const mime = file.type.trim().toLowerCase();
  const lowerName = file.name.trim().toLowerCase();
  if (mime === 'application/pdf' || lowerName.endsWith('.pdf')) return 'pdf';
  if (
    (ACCEPTED_IMAGE_MIME_TYPES as readonly string[]).includes(mime)
    || /\.(?:jpe?g|png|webp)$/.test(lowerName)
  ) {
    return 'image';
  }
  return null;
}

export function validateBatchFiles<T extends { name: string; type: string; size: number }>(
  files: readonly T[],
  currentQueueLength: number,
): {
  accepted: Array<{ file: T; kind: BatchFileKind }>;
  rejected: Array<{ fileName: string; reason: string }>;
} {
  const accepted: Array<{ file: T; kind: BatchFileKind }> = [];
  const rejected: Array<{ fileName: string; reason: string }> = [];
  const remainingSlots = Math.max(0, MAX_BATCH_FILES - Math.max(0, currentQueueLength));

  for (const file of files) {
    const kind = detectBatchFileKind(file);
    if (!kind) {
      rejected.push({
        fileName: file.name,
        reason: 'Unsupported file type. Choose PDF, JPG, PNG, or WebP files.',
      });
      continue;
    }
    if (file.size > MAX_BATCH_FILE_BYTES) {
      rejected.push({
        fileName: file.name,
        reason: 'File exceeds the 20 MB per-file limit.',
      });
      continue;
    }
    if (accepted.length >= remainingSlots) {
      rejected.push({
        fileName: file.name,
        reason: `A batch can hold ${MAX_BATCH_FILES} files.`,
      });
      continue;
    }
    accepted.push({ file, kind });
  }

  return { accepted, rejected };
}

export function createEmptyDraftFields(): BatchDraftFields {
  return {
    complaintId: '',
    caseNumber: '',
    locationId: '',
    dateReceived: '',
    dateClosed: '',
    locationType: '',
    // Blank until the PDF or a person says: a guess here would file a mouse complaint as rats.
    complaintType: '',
    methodReceived: '',
    address: '',
    crossStreet: '',
    unitNumber: '',
    blockLot: '',
    zipCode: '',
    censusTract: '',
    facilityName: '',
    facilityWebsite: '',
    facilityOwnership: '',
    facilityContactName: '',
    facilityContactPhone: '',
    facilityContactEmail: '',
    complaintDetails: '',
    assignedInspectorId: '',
    parsedInspectorName: '',
  };
}

function normalizePersonText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^(?:assigned\s+inspector|assigned\s+to|inspector)\s*[:#-]\s*/i, '')
    .replace(/\b(?:rehs|sr\.?|senior|jr\.?|inspector)\b/gi, ' ')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Matches an inspector name or email parsed from a complaint PDF/scan against signed-up staff.
 * Supports exact email, "First Last", "Last, First", common titles (e.g. REHS), and email prefixes.
 */
export function matchInspectorFromPdf(
  rawInspector: string | null | undefined,
  staff: readonly TeamMember[],
): TeamMember | null {
  const trimmed = (rawInspector ?? '').trim();
  if (!trimmed || trimmed === '-' || /^n\/a$/i.test(trimmed)) return null;

  const strippedLabel = trimmed.replace(/^(?:assigned\s+inspector|assigned\s+to|inspector)\s*[:#-]\s*/i, '').trim();
  if (!strippedLabel) return null;

  const lower = strippedLabel.toLowerCase();

  // 1. Exact email match (or email inside parentheses/angle brackets).
  const emailMatch = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.exec(lower);
  if (emailMatch) {
    const byEmail = staff.find(member => member.email.trim().toLowerCase() === emailMatch[0]);
    if (byEmail) return byEmail;
  }

  // 2. Normalized full name ("First Last") or "Last, First".
  let candidateName = strippedLabel;
  if (strippedLabel.includes(',')) {
    const parts = strippedLabel.split(',').map(part => part.trim()).filter(Boolean);
    if (parts.length === 2 && parts[0] && parts[1]) {
      candidateName = `${parts[1]} ${parts[0]}`;
    }
  }
  const normalizedTarget = normalizePersonText(candidateName);
  if (!normalizedTarget) return null;

  const byName = staff.find(member => normalizePersonText(member.name) === normalizedTarget);
  if (byName) return byName;

  // 3. Email local-part fallback (e.g. "maya.chen" matches "Maya Chen").
  const byEmailLocal = staff.find(member => {
    const localPart = member.email.split('@')[0]?.replace(/[._-]+/g, ' ').toLowerCase().trim();
    return Boolean(localPart && localPart === normalizedTarget);
  });
  return byEmailLocal ?? null;
}

/**
 * Splits a raw notes block extracted from a complaint PDF/scan into separate dated note entries.
 */
export function splitPdfDatedNotes(
  rawNotes: string | null | undefined,
  fallbackDate: string,
): ParsedPdfDatedNote[] {
  const cleaned = cleanImportedText(rawNotes ?? '');
  if (!cleaned) return [];
  return splitDatedComplaintNotes(cleaned, fallbackDate)
    .map(entry => ({
      noteDate: entry.noteDate.trim(),
      note: entry.note.trim(),
    }))
    .filter(entry => entry.note.length > 0);
}

function cleanScalar(value: string | null | undefined): string {
  const trimmed = (value ?? '').trim();
  if (!trimmed || trimmed === '-' || /^n\/a$/i.test(trimmed)) return '';
  return trimmed;
}

function cleanParsedComplaintId(value: string | null | undefined): string {
  const raw = cleanScalar(value).replace(/^#/, '').trim();
  return raw;
}

function normalizeParsedLocationType(value: string | null | undefined): '' | BatchLocationType {
  const trimmed = cleanScalar(value);
  if (!trimmed) return '';
  const exact = BATCH_LOCATION_TYPES.find(opt => opt.toLowerCase() === trimmed.toLowerCase());
  if (exact) return exact;
  const lower = trimmed.toLowerCase();
  if (/street|sidewalk|right[- ]of[- ]way|alley|sewer|curb/.test(lower)) return 'Street / Sidewalk';
  if (/city[- ]owned|school|recreation|athletic|municipal/.test(lower)) return 'City Owned Property';
  if (/park|playground|plaza/.test(lower)) return 'Park';
  if (/residential|home|apartment|housing|dwelling|condo|sro|hotel/.test(lower)) return 'Residential';
  if (/business|commercial|restaurant|food|retail|store|market|office/.test(lower)) return 'Business';
  return 'Other';
}

function normalizeParsedComplaintType(value: string | null | undefined): '' | BatchComplaintType {
  const trimmed = cleanScalar(value);
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  if (/\brat\b|\brats\b|\brodent\b|\brodents\b/.test(lower)) return 'Rats';
  if (/\bmouse\b|\bmice\b/.test(lower)) return 'Mice';
  return 'Other pest';
}

export function countExtractedFields(
  parsed: ParsedPdfPayload | null | undefined,
  parsedNotesCount = 0,
): number {
  if (!parsed) return 0;
  const scalarKeys: Array<keyof Omit<ParsedPdfPayload, 'complaintNotes'>> = [
    'complaintId',
    'caseNumber',
    'locationId',
    'dateReceived',
    'dateClosed',
    'locationType',
    'complaintType',
    'methodReceived',
    'address',
    'crossStreet',
    'unitNumber',
    'blockLot',
    'zipCode',
    'facilityName',
    'facilityOwnership',
    'facilityContactName',
    'facilityContactPhone',
    'facilityContactEmail',
    'assignedInspector',
    'complaintDetails',
  ];
  let count = 0;
  for (const key of scalarKeys) {
    if (cleanScalar(parsed[key])) count += 1;
  }
  if (parsedNotesCount > 0) count += 1;
  return count;
}

export function draftFieldsFromParsedPdf(
  parsed: ParsedPdfPayload | null | undefined,
  staff: readonly TeamMember[],
  todayIso: string,
): {
  draftFields: BatchDraftFields;
  matchedInspectorId: string | null;
  extractedFieldCount: number;
  parsedDatedNotes: ParsedPdfDatedNote[];
} {
  const draft = createEmptyDraftFields();
  if (!parsed) {
    return {
      draftFields: draft,
      matchedInspectorId: null,
      extractedFieldCount: 0,
      parsedDatedNotes: [],
    };
  }

  draft.complaintId = cleanParsedComplaintId(parsed.complaintId);
  draft.caseNumber = cleanScalar(parsed.caseNumber);
  draft.locationId = cleanScalar(parsed.locationId);
  draft.dateReceived = parseFlexibleDate(cleanScalar(parsed.dateReceived)) ?? '';
  draft.dateClosed = parseFlexibleDate(cleanScalar(parsed.dateClosed)) ?? '';
  draft.locationType = normalizeParsedLocationType(parsed.locationType);
  draft.complaintType = normalizeParsedComplaintType(parsed.complaintType);
  draft.methodReceived = normalizeMethodReceived(cleanScalar(parsed.methodReceived));
  draft.address = cleanAddressValue(cleanScalar(parsed.address));
  draft.crossStreet = cleanAddressValue(cleanScalar(parsed.crossStreet));
  draft.unitNumber = cleanScalar(parsed.unitNumber);
  draft.blockLot = cleanScalar(parsed.blockLot);
  draft.zipCode = extractSfZip(cleanScalar(parsed.zipCode), draft.address);
  draft.facilityName = cleanScalar(parsed.facilityName);
  draft.facilityOwnership = cleanScalar(parsed.facilityOwnership);
  draft.facilityContactName = cleanScalar(parsed.facilityContactName);
  draft.facilityContactPhone = cleanScalar(parsed.facilityContactPhone);
  draft.facilityContactEmail = cleanScalar(parsed.facilityContactEmail);
  draft.complaintDetails = cleanImportedText(parsed.complaintDetails ?? '');
  draft.parsedInspectorName = cleanScalar(parsed.assignedInspector);

  const matchedInspector = matchInspectorFromPdf(draft.parsedInspectorName, staff);
  const matchedInspectorId = matchedInspector?.id ?? null;
  if (matchedInspectorId) {
    draft.assignedInspectorId = matchedInspectorId;
  }

  const parsedDatedNotes = splitPdfDatedNotes(parsed.complaintNotes, draft.dateReceived || todayIso);
  const extractedFieldCount = countExtractedFields(parsed, parsedDatedNotes.length);

  return {
    draftFields: draft,
    matchedInspectorId,
    extractedFieldCount,
    parsedDatedNotes,
  };
}

function lookupExistingMatch(
  existingInApp: ReadonlyMap<string, ExistingComplaintMatch> | Record<string, ExistingComplaintMatch> | undefined,
  normalizedId: string,
): ExistingComplaintMatch | null {
  if (!existingInApp || !normalizedId) return null;
  if (existingInApp instanceof Map) {
    return existingInApp.get(normalizedId) ?? null;
  }
  const mapRecord = existingInApp as Record<string, ExistingComplaintMatch | undefined>;
  return mapRecord[normalizedId] ?? null;
}

export function findMissingRequiredFields(draftFields: BatchDraftFields): RequiredBatchField[] {
  const missing: RequiredBatchField[] = [];
  if (!draftFields.complaintId.trim() || !isValidComplaintId(draftFields.complaintId)) {
    missing.push('Complaint ID');
  }
  if (!draftFields.address.trim()) {
    missing.push('Address');
  }
  if (!draftFields.assignedInspectorId.trim()) {
    missing.push('Assigned Inspector');
  }
  if (!draftFields.complaintDetails.trim()) {
    missing.push('Complaint Details');
  }
  return missing;
}

export function classifyParsedPdfItem(params: {
  draftFields: BatchDraftFields;
  parseFailed?: boolean;
  existingInApp?: ReadonlyMap<string, ExistingComplaintMatch> | Record<string, ExistingComplaintMatch>;
  earlierBatchComplaintIds?: ReadonlySet<string>;
}): {
  status: 'ready' | 'duplicate' | 'needs_review' | 'error';
  missingRequired: RequiredBatchField[];
  duplicateComplaintId: string | null;
  duplicateRecordId: string | null;
  duplicateSource: 'app' | 'batch' | null;
} {
  const missingRequired = findMissingRequiredFields(params.draftFields);

  if (params.parseFailed) {
    return {
      status: 'error',
      missingRequired,
      duplicateComplaintId: null,
      duplicateRecordId: null,
      duplicateSource: null,
    };
  }

  const normalizedId = normalizeComplaintIdKey(params.draftFields.complaintId);
  if (normalizedId) {
    const appDuplicate = lookupExistingMatch(params.existingInApp, normalizedId);
    if (appDuplicate) {
      return {
        status: 'duplicate',
        missingRequired,
        duplicateComplaintId: appDuplicate.complaintId,
        duplicateRecordId: appDuplicate.recordId,
        duplicateSource: 'app',
      };
    }
    if (params.earlierBatchComplaintIds?.has(normalizedId)) {
      return {
        status: 'duplicate',
        missingRequired,
        duplicateComplaintId: params.draftFields.complaintId.trim(),
        duplicateRecordId: null,
        duplicateSource: 'batch',
      };
    }
  }

  if (missingRequired.length > 0) {
    return {
      status: 'needs_review',
      missingRequired,
      duplicateComplaintId: null,
      duplicateRecordId: null,
      duplicateSource: null,
    };
  }

  return {
    status: 'ready',
    missingRequired: [],
    duplicateComplaintId: null,
    duplicateRecordId: null,
    duplicateSource: null,
  };
}

/**
 * Re-evaluates every active reviewable queue item in order so edits, skips,
 * newly created items, and fresh server duplicate lookups stay consistent.
 */
export function reclassifyBatchQueue(
  items: readonly BatchQueueItem[],
  existingInApp: ReadonlyMap<string, ExistingComplaintMatch> | Record<string, ExistingComplaintMatch>,
): BatchQueueItem[] {
  const seenBatchIds = new Set<string>();

  return items.map(item => {
    if (item.status === 'queued' || item.status === 'reviewing' || item.status === 'skipped') {
      return item;
    }

    if (item.status === 'created') {
      const createdKey = normalizeComplaintIdKey(item.createdComplaintId || item.draftFields.complaintId);
      if (createdKey) seenBatchIds.add(createdKey);
      return item;
    }

    if (item.status === 'error') {
      return {
        ...item,
        missingRequired: findMissingRequiredFields(item.draftFields),
      };
    }

    const classified = classifyParsedPdfItem({
      draftFields: item.draftFields,
      parseFailed: false,
      existingInApp,
      earlierBatchComplaintIds: seenBatchIds,
    });

    const normalizedId = normalizeComplaintIdKey(item.draftFields.complaintId);
    if (normalizedId && classified.status !== 'duplicate') {
      seenBatchIds.add(normalizedId);
    }

    return {
      ...item,
      status: classified.status,
      missingRequired: classified.missingRequired,
      duplicateComplaintId: classified.duplicateComplaintId,
      duplicateRecordId: classified.duplicateRecordId,
      duplicateSource: classified.duplicateSource,
    };
  });
}

/** File names can hold the complainant's name, so uploads get a plain one. */
export const uploadFileName = (kind: BatchFileKind) => `complaint-${crypto.randomUUID()}.${kind === 'pdf' ? 'pdf' : 'jpg'}`;

/** The next file staff still have to check, after this one if there is one. */
export function nextToCheck(items: readonly BatchQueueItem[], afterId: string): string | null {
  const from = items.findIndex(item => item.id === afterId) + 1;
  return [...items.slice(from), ...items.slice(0, from)].find(item => item.status === 'queued' && item.id !== afterId)?.id ?? null;
}

/** A file skipped before its check still has to be checked, so restoring it never leads around the check. */
export const restoreSkippedItem = (item: BatchQueueItem, unchecked: boolean): BatchQueueItem => ({ ...item, status: unchecked ? 'queued' : 'needs_review' });

export function summarizeBatchQueue(items: readonly BatchQueueItem[]): BatchQueueSummary {
  const summary: BatchQueueSummary = {
    total: items.length,
    queued: 0,
    reviewing: 0,
    ready: 0,
    duplicate: 0,
    needsReview: 0,
    error: 0,
    created: 0,
    skipped: 0,
    remaining: 0,
    readyIds: [],
  };

  for (const item of items) {
    switch (item.status) {
      case 'queued':
        summary.queued += 1;
        break;
      case 'reviewing':
        summary.reviewing += 1;
        break;
      case 'ready':
        summary.ready += 1;
        summary.readyIds.push(item.id);
        break;
      case 'duplicate':
        summary.duplicate += 1;
        break;
      case 'needs_review':
        summary.needsReview += 1;
        break;
      case 'error':
        summary.error += 1;
        break;
      case 'created':
        summary.created += 1;
        break;
      case 'skipped':
        summary.skipped += 1;
        break;
    }
  }

  summary.remaining = summary.total - summary.created - summary.skipped;
  return summary;
}

export function batchStatusLabel(item: Pick<BatchQueueItem, 'status' | 'extractedFieldCount' | 'duplicateSource'>): string {
  switch (item.status) {
    case 'queued':
      return 'Check before upload';
    case 'reviewing':
      return 'Reviewing';
    case 'ready':
      return item.extractedFieldCount > 0
        ? `Ready - ${item.extractedFieldCount} field${item.extractedFieldCount === 1 ? '' : 's'}`
        : 'Ready';
    case 'duplicate':
      return item.duplicateSource === 'batch' ? 'Duplicate in batch' : 'Already in app';
    case 'needs_review':
      return 'Needs review';
    case 'error':
      return "Couldn't read";
    case 'created':
      return 'Created';
    case 'skipped':
      return 'Skipped';
  }
}

export function createQueuedBatchItem(params: {
  id: string;
  fileName: string;
  fileKind: BatchFileKind;
  fileSizeBytes: number;
}): BatchQueueItem {
  return {
    id: params.id,
    fileName: params.fileName,
    fileKind: params.fileKind,
    fileSizeBytes: params.fileSizeBytes,
    status: 'queued',
    extractedFieldCount: 0,
    missingRequired: ['Complaint ID', 'Address', 'Assigned Inspector', 'Complaint Details'],
    matchedInspectorId: null,
    duplicateComplaintId: null,
    duplicateRecordId: null,
    duplicateSource: null,
    draftFields: createEmptyDraftFields(),
    parsedDatedNotes: [],
    previewDataUrl: null,
    redactedBlobUrl: null,
    redactedAttachment: null,
    errorMessage: null,
    createdRecordId: null,
    createdComplaintId: null,
    notesCreatedCount: 0,
  };
}
