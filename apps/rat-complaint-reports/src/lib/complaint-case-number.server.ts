import { ZiteError } from 'zitejs/start';
import { zite } from './db.server';

/** A trimmed 311 Case # already used by another complaint, including archived complaints. */
export async function find311CaseNumberConflict(value: string | null | undefined, exceptComplaintId?: string) {
  const caseNumber = value?.trim() ?? '';
  if (!caseNumber) return undefined;

  const { rows } = await zite.sql({
    query: `
      SELECT id::text AS id
      FROM "Complaints"
      WHERE UPPER(TRIM(COALESCE("_311CaseNumber", ''))) = UPPER($1)
        AND ($2::text IS NULL OR id::text <> $2)
      ORDER BY created_at, id
      LIMIT 1
    `,
    params: [caseNumber, exceptComplaintId ?? null],
  });
  return rows[0]?.id ? String(rows[0].id) : undefined;
}

export function duplicate311CaseNumberMessage(value: string) {
  return `311 Case # ${value.trim()} is already used by another complaint.`;
}

/**
 * Takes a new 311 Case # for a complaint being edited, just before its other changes are saved.
 * Zite can't make a field unique, so the number is written first and checked again. If another complaint took it
 * meanwhile, the earlier number goes back and nothing else is saved. Two edits at the same moment can both be refused,
 * but they can't both keep the number. An unchanged number is left alone, so it never blocks another change.
 */
export async function claim311CaseNumber(complaintId: string, next: string | null | undefined, saved: string | null | undefined) {
  const caseNumber = next?.trim() ?? '';
  if (!caseNumber || caseNumber.toUpperCase() === (saved ?? '').trim().toUpperCase()) return;
  const refuse = () => new ZiteError('CONFLICT', duplicate311CaseNumberMessage(caseNumber));
  if (await find311CaseNumberConflict(caseNumber, complaintId)) throw refuse();
  await zite.complaints.update({ id: complaintId, record: { _311CaseNumber: caseNumber } });
  if (await find311CaseNumberConflict(caseNumber, complaintId)) {
    await zite.complaints.update({ id: complaintId, record: { _311CaseNumber: saved ?? null } });
    throw refuse();
  }
}
