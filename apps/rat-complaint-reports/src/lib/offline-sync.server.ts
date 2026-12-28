import { z } from 'zod';
import { zite, type SewerBaitingRequestsRecordType } from './db.server';

/** Shared validation for client-generated idempotency keys on offline-capable mutations. */
export const submissionKeySchema = z.string().trim().min(8).max(120);

export type IdempotentTable = 'ComplaintNotes' | 'ActivityAreas' | 'SewerBaitingRequests';

const LOOKUP_SQL: Record<IdempotentTable, string> = {
  ComplaintNotes: 'SELECT id::text AS id FROM "ComplaintNotes" WHERE "submissionKey" = $1 LIMIT 1',
  ActivityAreas: 'SELECT id::text AS id FROM "ActivityAreas" WHERE "submissionKey" = $1 LIMIT 1',
  SewerBaitingRequests: 'SELECT id::text AS id FROM "SewerBaitingRequests" WHERE "submissionKey" = $1 LIMIT 1',
};

/**
 * Checks whether a record with the given submissionKey already exists before creating a new one.
 * Uses parameterized SQL against an allowlisted table map.
 */
export async function findExistingRecordIdBySubmissionKey(
  table: IdempotentTable,
  submissionKey: string | undefined,
): Promise<string | null> {
  const key = submissionKey?.trim();
  if (!key) return null;
  const { rows } = await zite.sql({
    query: LOOKUP_SQL[table],
    params: [key],
  });
  const id = rows[0]?.id;
  return id ? String(id) : null;
}

/**
 * Generic idempotent submission guard.
 * When submissionKey matches an existing record, returns it cleanly without invoking create() or side effects.
 */
export async function runIdempotentSubmission<TResult>(options: {
  submissionKey?: string;
  findExisting: (submissionKey: string) => Promise<TResult | null>;
  createNew: () => Promise<TResult>;
}): Promise<{ result: TResult; deduplicated: boolean }> {
  const key = options.submissionKey?.trim();
  if (key) {
    const existing = await options.findExisting(key);
    if (existing !== null) {
      return { result: existing, deduplicated: true };
    }
  }
  const created = await options.createNew();
  return { result: created, deduplicated: false };
}

export type InspectionDeliveryReason =
  | 'sent'
  | 'test_inbox'
  | 'no_activity'
  | 'no_recipient'
  | 'already_sent'
  | 'send_failed'
  | 'missing_report'
  | 'skipped'
  | 'already_saved';

export type InspectionSubmissionOutcome = {
  requestId: string;
  activityAreaId: string;
  sent: boolean;
  deliveryReason: InspectionDeliveryReason;
  deduplicated: boolean;
};

/**
 * Computes a safe, no-re-send response when a SewerBaitingRequest with the same submissionKey already exists.
 * Guarantees Pestec email is never triggered a second time for an already-synced submissionKey.
 */
export function existingInspectionOutcome(
  request: Pick<SewerBaitingRequestsRecordType, 'id' | 'activityArea' | 'status' | 'demoSentAt' | 'pestsObserved' | 'observedRodentActivity'>,
  fallbackAreaId = '',
): InspectionSubmissionOutcome {
  const linkedAreaId = [request.activityArea ?? []].flat()[0] ?? fallbackAreaId;
  const hasActivity = Boolean(request.pestsObserved?.length || request.observedRodentActivity?.length);

  let deliveryReason: InspectionDeliveryReason = 'already_saved';
  if (request.status === 'Sent to Pestec') {
    deliveryReason = 'already_sent';
  } else if (request.demoSentAt) {
    deliveryReason = 'test_inbox';
  } else if (!hasActivity) {
    deliveryReason = 'no_activity';
  }

  return {
    requestId: request.id,
    activityAreaId: linkedAreaId,
    sent: false,
    deliveryReason,
    deduplicated: true,
  };
}
