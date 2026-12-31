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

/** True when an edit gives the complaint a new number. An unchanged one is never checked, so it can't block another change. */
export const is311CaseNumberChange = (next: string | null | undefined, saved: string | null | undefined) => {
  const caseNumber = next?.trim().toUpperCase() ?? '';
  return Boolean(caseNumber) && caseNumber !== (saved ?? '').trim().toUpperCase();
};

/**
 * Checks a changed 311 Case # again right after the edit is saved, because Zite can't make a field unique and two edits
 * at the same moment can both pass the first check. If another complaint has the number, this one gets its earlier
 * number back, or a blank if that one was taken meanwhile. Returns false when the new number had to go.
 */
export async function keep311CaseNumber(complaintId: string, caseNumber: string, saved: string | null | undefined) {
  let taken: string | undefined;
  try {
    taken = await find311CaseNumberConflict(caseNumber, complaintId);
  } catch (error) {
    // The edit is already saved and passed the first check, so a failed lookup must not report it as failed.
    console.warn('Could not check the 311 Case # again after saving.', error);
    return true;
  }
  if (!taken) return true;
  const earlierIsFree = !(await find311CaseNumberConflict(saved, complaintId));
  await zite.complaints.update({ id: complaintId, record: { _311CaseNumber: earlierIsFree ? saved ?? null : null } });
  return false;
}
